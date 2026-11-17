/**
 * checkin-reglas.ts — check-in previo a la llegada y regalo de cumpleaños.
 *
 * Lógica pura (ni hoja, ni Resend, ni `crypto`): la importan el formulario del
 * navegador, las rutas y las pruebas. Las escrituras viven en `lib/checkin.ts`.
 *
 * Pedido del dueño (13 nov 2026): un correo para hacer el check-in un día antes
 * y, si no lo hizo, otro 3 horas antes de la entrada (15:00 → 12:00). Sirve para
 * saber de dónde viene, su cumpleaños (le mandamos un código del 20%), el motivo
 * del viaje, etc.
 */

/** Versión del aviso de privacidad que aceptó (se guarda con cada check-in). */
export const AVISO_VERSION = '2026-11-16';

/** Hora de entrada del hotel (minutos desde la medianoche, hora de México). */
export const HORA_ENTRADA_MIN = 15 * 60;

// ── Opciones del formulario ────────────────────────────────
// `valor` es lo que se guarda en la hoja: no renombrar uno que ya tenga respuestas.

export const ESTADOS_MX = [
  'Aguascalientes', 'Baja California', 'Baja California Sur', 'Campeche', 'Chiapas',
  'Chihuahua', 'Ciudad de México', 'Coahuila', 'Colima', 'Durango', 'Estado de México',
  'Guanajuato', 'Guerrero', 'Hidalgo', 'Jalisco', 'Michoacán', 'Morelos', 'Nayarit',
  'Nuevo León', 'Oaxaca', 'Puebla', 'Querétaro', 'Quintana Roo', 'San Luis Potosí',
  'Sinaloa', 'Sonora', 'Tabasco', 'Tamaulipas', 'Tlaxcala', 'Veracruz', 'Yucatán', 'Zacatecas',
] as const;
export const OTRO_PAIS = 'Otro país';

export const MOTIVOS = [
  { valor: 'vacaciones', texto: 'Vacaciones' },
  { valor: 'pareja', texto: 'Aniversario o luna de miel' },
  { valor: 'celebracion', texto: 'Cumpleaños o celebración' },
  { valor: 'escapada', texto: 'Escapada de fin de semana' },
  { valor: 'trabajo', texto: 'Viaje de trabajo' },
  { valor: 'otro', texto: 'Otro' },
] as const;

export const CON_QUIEN = [
  { valor: 'pareja', texto: 'En pareja' },
  { valor: 'familia', texto: 'En familia' },
  { valor: 'amigos', texto: 'Con amigos' },
  { valor: 'solo', texto: 'Viajo solo / sola' },
  { valor: 'grupo', texto: 'Con mi empresa o grupo' },
] as const;

export const HORAS_LLEGADA = [
  { valor: 'antes_15', texto: 'Antes de las 3 pm' },
  { valor: '15_17', texto: 'Entre 3 y 5 pm' },
  { valor: '17_19', texto: 'Entre 5 y 7 pm' },
  { valor: '19_21', texto: 'Entre 7 y 9 pm' },
  { valor: 'despues_21', texto: 'Después de las 9 pm' },
  { valor: 'no_se', texto: 'Aún no sé' },
] as const;

// Mismos valores que «¿Cómo nos conociste?» del checkout (app/reservar/checkout/page.tsx,
// `FUENTES`) para que los informes los lean igual. Solo se pregunta si la reserva no lo trae.
export const FUENTES = [
  { valor: 'google_busqueda', texto: 'Google' },
  { valor: 'google_maps', texto: 'Google Maps' },
  { valor: 'chatgpt_ia', texto: 'ChatGPT / IA' },
  { valor: 'facebook', texto: 'Facebook' },
  { valor: 'instagram', texto: 'Instagram' },
  { valor: 'tiktok', texto: 'TikTok' },
  { valor: 'youtube', texto: 'YouTube' },
  { valor: 'recomendacion', texto: 'Me lo recomendaron' },
  { valor: 'booking', texto: 'Booking' },
  { valor: 'otro', texto: 'Otro' },
] as const;

const valores = (l: readonly { valor: string }[]) => new Set(l.map(o => o.valor));
const V_MOTIVO = valores(MOTIVOS);
const V_CON_QUIEN = valores(CON_QUIEN);
const V_HORA = valores(HORAS_LLEGADA);
const V_FUENTE = valores(FUENTES);

export function textoDe(lista: readonly { valor: string; texto: string }[], valor: string): string {
  return lista.find(o => o.valor === valor)?.texto || valor;
}

// ── Respuestas ─────────────────────────────────────────────

export interface RespuestasCheckin {
  estado: string;          // uno de ESTADOS_MX u OTRO_PAIS
  pais: string;            // solo si estado = OTRO_PAIS
  ciudad: string;          // opcional
  fechaNacimiento: string; // YYYY-MM-DD u ''
  motivo: string;
  conQuien: string;
  horaLlegada: string;
  primeraVez: '' | 'si' | 'no';
  comoNosConocio: string;  // '' si la reserva ya lo traía
  peticiones: string;      // opcional
  aceptaAviso: boolean;
  aceptaPromos: boolean;
}

const recorta = (v: unknown, n: number) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

/**
 * La fecha debe existir de verdad (31 feb no) y dar entre 5 y 100 años
 * cumplidos el día de hoy.
 */
export function fechaNacimientoValida(fecha: string, hoy: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(fecha);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return false;
  const [hy, hm, hd] = hoy.split('-').map(Number);
  let edad = hy - y;
  if (hm < mo || (hm === mo && hd < d)) edad--;
  return edad >= 5 && edad <= 100;
}

/**
 * Limpia y valida lo que llega del formulario. Devuelve las respuestas listas
 * para guardar o la lista de lo que falta, en palabras del huésped.
 */
export function validarRespuestas(
  raw: Record<string, unknown>,
  hoy: string,
  pedirFuente: boolean,
): { ok: true; datos: RespuestasCheckin } | { ok: false; faltan: string[] } {
  const estado = recorta(raw.estado, 40);
  const datos: RespuestasCheckin = {
    estado,
    pais: estado === OTRO_PAIS ? recorta(raw.pais, 60) : '',
    ciudad: recorta(raw.ciudad, 80),
    fechaNacimiento: recorta(raw.fechaNacimiento, 10),
    motivo: recorta(raw.motivo, 20),
    conQuien: recorta(raw.conQuien, 20),
    horaLlegada: recorta(raw.horaLlegada, 20),
    primeraVez: raw.primeraVez === 'si' || raw.primeraVez === 'no' ? raw.primeraVez : '',
    comoNosConocio: pedirFuente ? recorta(raw.comoNosConocio, 30) : '',
    peticiones: String(raw.peticiones ?? '').trim().slice(0, 500),
    aceptaAviso: raw.aceptaAviso === true,
    aceptaPromos: raw.aceptaPromos === true,
  };

  const faltan: string[] = [];
  if (!(ESTADOS_MX as readonly string[]).includes(datos.estado) && datos.estado !== OTRO_PAIS) faltan.push('de qué estado nos visitas');
  if (datos.estado === OTRO_PAIS && !datos.pais) faltan.push('de qué país nos visitas');
  if (!V_MOTIVO.has(datos.motivo)) faltan.push('el motivo del viaje');
  if (!V_CON_QUIEN.has(datos.conQuien)) faltan.push('con quién viajas');
  if (!V_HORA.has(datos.horaLlegada)) faltan.push('a qué hora llegas');
  if (!datos.primeraVez) faltan.push('si es tu primera vez en la Huasteca');
  if (pedirFuente && !V_FUENTE.has(datos.comoNosConocio)) faltan.push('cómo nos conociste');
  if (datos.fechaNacimiento && !fechaNacimientoValida(datos.fechaNacimiento, hoy)) faltan.push('una fecha de cumpleaños válida');
  if (!datos.aceptaAviso) faltan.push('aceptar el aviso de privacidad');
  return faltan.length ? { ok: false, faltan } : { ok: true, datos };
}

// ── Cuándo sale cada correo de check-in ────────────────────

export interface MomentoMX {
  fecha: string;   // YYYY-MM-DD, hora de México
  minutos: number; // minutos desde la medianoche, hora de México
}

export function momentoMX(d: Date = new Date()): MomentoMX {
  const p = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Mexico_City',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hour12: false,
  }).formatToParts(d);
  const g = (t: string) => p.find(x => x.type === t)?.value || '';
  // `% 24`: el Node de Railway devuelve "24" a la medianoche (ver lib/email-scheduler.ts).
  const h = (parseInt(g('hour'), 10) || 0) % 24;
  return { fecha: `${g('year')}-${g('month')}-${g('day')}`, minutos: h * 60 + (parseInt(g('minute'), 10) || 0) };
}

export function sumarDias(fecha: string, dias: number): string {
  const d = new Date(`${fecha}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

/** Ventanas, en minutos del día (hora de México). */
export const VENTANAS_CHECKIN = {
  /** Correo 1, el día anterior: de 10:00 a 21:00 (de noche no se manda). */
  diaAntes: { desde: 10 * 60, hasta: 21 * 60 },
  /** Correo 1 para quien reservó tarde: el mismo día, de 8:00 a 12:00. */
  mismoDiaTemprano: { desde: 8 * 60, hasta: 12 * 60 },
  /** Correo 2: 3 h antes de la entrada (12:00) y hasta la entrada (15:00). */
  tresHorasAntes: { desde: HORA_ENTRADA_MIN - 3 * 60, hasta: HORA_ENTRADA_MIN },
} as const;

/** Tiempo mínimo entre el correo 1 y el 2, para no mandar dos seguidos. */
export const SEPARACION_MIN = 60;

export interface EstadoCheckin {
  llegada: string;          // YYYY-MM-DD
  cancelada: boolean;
  tieneCorreo: boolean;
  completado: boolean;
  enviado1En: string | null; // ISO o null
  enviado2: boolean;
}

/** ¿Qué correo de check-in toca ahora? 1, 2 o ninguno. */
export function correoCheckinQueToca(e: EstadoCheckin, ahora: MomentoMX, ahoraMs: number): 1 | 2 | null {
  if (e.cancelada || !e.tieneCorreo || e.completado || !e.llegada) return null;
  const dentro = (v: { desde: number; hasta: number }) => ahora.minutos >= v.desde && ahora.minutos < v.hasta;

  if (ahora.fecha === sumarDias(e.llegada, -1)) {
    return !e.enviado1En && dentro(VENTANAS_CHECKIN.diaAntes) ? 1 : null;
  }
  if (ahora.fecha !== e.llegada) return null;

  if (dentro(VENTANAS_CHECKIN.tresHorasAntes)) {
    if (e.enviado2) return null;
    if (e.enviado1En) {
      const hace = (ahoraMs - Date.parse(e.enviado1En)) / 60000;
      if (!(hace >= SEPARACION_MIN)) return null; // el 1 acaba de salir: espera
    }
    return 2;
  }
  // Reservó tarde (después del día anterior): el 1 sale esta mañana.
  if (!e.enviado1En && dentro(VENTANAS_CHECKIN.mismoDiaTemprano)) return 1;
  return null;
}

// ── Cumpleaños ─────────────────────────────────────────────

/** Días hacia atrás que se sigue felicitando si el envío de ese día falló. */
export const CUMPLE_DIAS_ATRAS = 2;
/** Días para usar el código de cumpleaños (para reservar; la estancia puede ser después). */
export const CUMPLE_VIGENCIA_DIAS = 60;

function esBisiesto(y: number): boolean {
  return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
}

/** El cumpleaños de este año ('YYYY-MM-DD'). El 29 feb se celebra el 28 en años no bisiestos. */
export function cumpleEnAnio(fechaNacimiento: string, anio: number): string | null {
  const m = /^\d{4}-(\d{2})-(\d{2})$/.exec(fechaNacimiento);
  if (!m) return null;
  let [mes, dia] = [m[1], m[2]];
  if (mes === '02' && dia === '29' && !esBisiesto(anio)) dia = '28';
  return `${anio}-${mes}-${dia}`;
}

/**
 * ¿Toca felicitar hoy? Devuelve los días de atraso (0 = hoy es su cumpleaños)
 * o null. Con atraso el correo dice «el 12 de marzo fue tu cumpleaños».
 */
export function diasDesdeCumple(fechaNacimiento: string, hoy: string): number | null {
  for (let atras = 0; atras <= CUMPLE_DIAS_ATRAS; atras++) {
    // Día por día y con SU año: un 31 dic felicitado con atraso el 1 ene sigue contando.
    const dia = sumarDias(hoy, -atras);
    if (cumpleEnAnio(fechaNacimiento, Number(dia.slice(0, 4))) === dia) return atras;
  }
  return null;
}
