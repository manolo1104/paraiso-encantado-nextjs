/**
 * recuperacion-reglas.ts — cuándo toca cada recordatorio de una reserva sin terminar.
 *
 * Lógica pura (sin hoja ni Resend) para poder probarla sola. La usa
 * /api/cron/recuperacion, que corre cada 30 min.
 *
 * Calendario (decisión del dueño, 13 nov 2026): 1 h, 3 h, 24 h y 48 h después de
 * que el huésped dejó sus datos. Antes eran 2 (1 h y 24 h).
 */
import type { NumRecordatorio } from './abandoned';

export const CALENDARIO_RECORDATORIOS: { n: NumRecordatorio; minutos: number }[] = [
  { n: 1, minutos: 60 },
  { n: 2, minutos: 3 * 60 },
  { n: 3, minutos: 24 * 60 },
  { n: 4, minutos: 48 * 60 },
];

/** Más allá de esto ya no se insiste: deja de ser un recordatorio y se vuelve spam. */
export const MAX_EDAD_MIN = 5 * 24 * 60;

export interface FilaRecuperacion {
  email: string;
  checkin: string;    // YYYY-MM-DD
  timestamp: string;  // ISO: cuándo dejó sus datos
  recordatorio1: string;
  recordatorio2: string;
  recordatorio3: string;
  recordatorio4: string;
}

export interface Decision {
  /** El recordatorio que sale ahora. */
  enviar: NumRecordatorio;
  /** Los anteriores que ya no tiene caso mandar (se marcan `saltado`). */
  saltar: NumRecordatorio[];
}

function marca(f: FilaRecuperacion, n: NumRecordatorio): string {
  return [f.recordatorio1, f.recordatorio2, f.recordatorio3, f.recordatorio4][n - 1] || '';
}

/**
 * Las filas de antes del 13 nov 2026 mandaban el recordatorio 2 a las 24 h. Si
 * esa marca cayó 20 h o más después de que dejó sus datos, ese correo ya era el
 * de 24 h (hoy el 3): no se le vuelve a mandar.
 */
function recordatorio2Viejo(f: FilaRecuperacion): boolean {
  if (!f.recordatorio2 || f.recordatorio3) return false;
  const enviado = Date.parse(f.recordatorio2);
  const inicio = Date.parse(f.timestamp);
  if (isNaN(enviado) || isNaN(inicio)) return false;
  return enviado - inicio >= 20 * 60 * 60 * 1000;
}

/**
 * Decide qué recordatorio toca (o ninguno). Reglas duras: nunca a fechas
 * pasadas, nunca dos veces el mismo y nunca uno anterior a otro que ya salió.
 * Si el servidor estuvo caído y ya tocan dos, sale solo el más reciente.
 */
export function decidirRecordatorio(f: FilaRecuperacion, ahoraMs: number, hoyMX: string): Decision | null {
  if (!f.email.includes('@')) return null;
  if (f.checkin && f.checkin < hoyMX) return null; // la estancia ya pasó

  const inicio = Date.parse(f.timestamp);
  if (isNaN(inicio)) return null;
  const edad = (ahoraMs - inicio) / 60000;
  if (edad > MAX_EDAD_MIN) return null;

  // El último que ya se mandó (o se saltó): nada anterior vuelve a salir.
  let ultimo = 0;
  for (const { n } of CALENDARIO_RECORDATORIOS) if (marca(f, n)) ultimo = n;
  if (recordatorio2Viejo(f)) ultimo = Math.max(ultimo, 3);

  const pendientes = CALENDARIO_RECORDATORIOS
    .filter(r => r.n > ultimo && edad >= r.minutos && !marca(f, r.n))
    .map(r => r.n);
  if (pendientes.length === 0) return null;

  const enviar = pendientes[pendientes.length - 1];
  return { enviar, saltar: pendientes.slice(0, -1) };
}
