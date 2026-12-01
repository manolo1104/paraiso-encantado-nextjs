import { google } from 'googleapis';
import { BOOKING_ROOMS } from './booking';
import { bitSuite, CALENDARIO_DIAS, MASCARA_TODAS } from './calendario';
import { sumarDias } from './precios';

const SHEET_NAME = process.env.GOOGLE_SHEET_TAB || 'Reservas';
const AVAILABILITY_SHEET = 'Disponibilidad';
const TEMP_BLOCKS_SHEET = 'BloqueosTemporal';
// Minutos que dura el apartado temporal. Debe coincidir con lo que ve el
// huésped en el cronómetro de /reservar (se envía al cliente en la respuesta).
export const HOLD_MINUTES = 10;
// Apartado de las cotizaciones de WhatsApp (sesiones `wa-<folio>`): Camila le
// promete al cliente 3 horas para mandar su comprobante. Solo lo pueden pedir
// las rutas autenticadas con AGENT_API_TOKEN; el motor web sigue en 10 min.
export const WA_HOLD_MINUTES = 180;

/**
 * Candado en-proceso para SERIALIZAR toda escritura que reescribe la matriz
 * `Disponibilidad` (sync OTA cada 15 min + reservas web `blockDates` + bloqueos
 * manuales del admin). El servidor corre en Railway con UNA sola réplica
 * (numReplicas=1), así que una cadena de promesas basta para que nunca haya dos
 * operaciones leyendo/escribiendo la hoja a la vez.
 *
 * Sin esto, cada función hacía leer→clear(TODA la hoja)→reescribir; si dos corridas
 * se traslapaban (había DOS disparadores del sync: scheduler interno + GitHub Actions),
 * una leía la hoja durante la ventana vacía del `clear` de la otra y la reescribía a
 * medias → se borraban BLOQUEADO/RESERVADO y solo sobrevivía lo último (OTA Expedia).
 */
let availabilityWriteChain: Promise<unknown> = Promise.resolve();
export function withAvailabilityLock<T>(fn: () => Promise<T>): Promise<T> {
  const run = availabilityWriteChain.then(fn, fn) // corre pase lo que pase con la anterior
    .finally(marcarDisponibilidadCambiada);
  availabilityWriteChain = run.then(() => {}, () => {}); // la cadena nunca se rompe por un error
  return run as Promise<T>;
}

/**
 * Versión de lo que sabe el calendario público (/api/calendario). Sube con cada
 * escritura de la matriz (todas pasan por el candado de arriba) y con cada
 * reserva nueva, así la caché del calendario se tira sola en vez de esperar
 * sus 3 minutos cuando el hotel bloquea una noche o alguien reserva.
 */
let versionDisponibilidad = 0;
function marcarDisponibilidadCambiada(): void {
  versionDisponibilidad++;
}
export function versionDeDisponibilidad(): number {
  return versionDisponibilidad;
}

/**
 * Mismo candado, para la hoja `BloqueosTemporal`: renovar y liberar apartados
 * también reescriben la hoja entera. Dos visitantes moviendo su carrito a la vez
 * se borraban el apartado uno al otro (la lectura de uno ocurría antes de la
 * escritura del otro) → dos personas podían pagar la misma suite.
 */
let tempBlockWriteChain: Promise<unknown> = Promise.resolve();
function withTempBlockLock<T>(fn: () => Promise<T>): Promise<T> {
  const run = tempBlockWriteChain.then(fn, fn);
  tempBlockWriteChain = run.then(() => {}, () => {});
  return run as Promise<T>;
}

const ROOM_NAMES = [
  'Suite Flor de Liz 1', 'Suite Flor de Liz 2', 'Suite LindaVista', 'Jungla',
  'Suite Lajas', 'Lirios 1', 'Lirios 2', 'Orquídeas 2', 'Orquídeas Doble',
  'Orquídeas 3', 'Bromelias', 'Helechos 1', 'Helechos 2',
];

const ROOM_NAME_ALIASES: Record<string, string> = {
  'Suite Jungla': 'Jungla',
  // Variantes "Lis" vs "Liz" — data/suites.ts usa "Lis", sheets usa "Liz"
  'Suite Flor de Lis 1': 'Suite Flor de Liz 1',
  'Suite Flor de Lis 2': 'Suite Flor de Liz 2',
  'Flor de Lis 1': 'Suite Flor de Liz 1',
  'Flor de Lis 2': 'Suite Flor de Liz 2',
  'Flor de Liz 1': 'Suite Flor de Liz 1',
  'Flor de Liz 2': 'Suite Flor de Liz 2',
  // Orquídeas sin acento
  'Orquideas 2': 'Orquídeas 2',
  'Orquideas 3': 'Orquídeas 3',
  'Orquideas Doble': 'Orquídeas Doble',
};

function normalizeRoomName(name: string): string {
  const trimmed = String(name).trim();
  return ROOM_NAME_ALIASES[trimmed] || trimmed;
}

// ── Singleton ─────────────────────────────────────────────
let sheetsClient: ReturnType<typeof google.sheets> | null = null;

const SHEETS_TIMEOUT_MS = 10_000;

/**
 * Envuelve cualquier llamada a la Sheets API con:
 * - AbortController abortado al vencer el timeout de 10 s
 * - Promise.race que garantiza que el await no cuelga más de 10 s
 * - Reset del singleton al detectar 401/403/invalid_grant → fuerza re-auth
 */
export async function sheetsCall<T>(fn: () => Promise<T>): Promise<T> {
  const controller = new AbortController();
  let timerId!: ReturnType<typeof setTimeout>;

  const timeoutP = new Promise<never>((_, reject) => {
    timerId = setTimeout(() => {
      controller.abort();
      reject(Object.assign(new Error('Google Sheets timeout (10 s)'), { code: 'ETIMEOUT' }));
    }, SHEETS_TIMEOUT_MS);
  });

  try {
    return await Promise.race([fn(), timeoutP]);
  } catch (e: any) {
    const status = e?.status ?? e?.code;
    const msg = String(e?.message ?? '');
    if (
      status === 401 || status === 403 ||
      /invalid_grant|UNAUTHENTICATED|token.*expir/i.test(msg)
    ) {
      sheetsClient = null;
      console.warn('🔄 Sheets auth error → singleton reset, reautenticando en próxima llamada');
    }
    throw e;
  } finally {
    clearTimeout(timerId);
  }
}

/**
 * Escapa los saltos de línea que estén DENTRO de una cadena del JSON.
 *
 * El JSON de la cuenta de servicio trae la llave privada con `\n` escapados. Si
 * alguien copia el archivo tal cual a una variable de entorno, los saltos quedan
 * reales y `JSON.parse` truena con "Bad control character" → `getSheetsClient()`
 * devuelve null y **todo Sheets deja de funcionar sin un solo error visible**:
 * disponibilidad vacía, panel en blanco, precios en base. Ya pasó en el servicio
 * del bot. Se recorre carácter por carácter para no tocar los saltos que separan
 * campos en un JSON con formato.
 */
function escaparSaltosEnCadenas(raw: string): string {
  let out = '';
  let dentro = false;
  let escapado = false;
  for (const c of raw) {
    if (escapado) { out += c; escapado = false; continue; }
    if (c === '\\') { out += c; escapado = dentro; continue; }
    if (c === '"') { dentro = !dentro; out += c; continue; }
    if (dentro && (c === '\n' || c === '\r')) { out += c === '\n' ? '\\n' : '\\r'; continue; }
    out += c;
  }
  return out;
}

function loadCredentials() {
  const raw = process.env.GOOGLE_SHEETS_CREDENTIALS;
  if (raw) {
    try { return JSON.parse(raw); } catch {}
    try { return JSON.parse(escaparSaltosEnCadenas(raw)); } catch {}
    try { return JSON.parse(raw.replace(/\\n/g, '\n')); } catch {}
  }
  return null;
}

export async function getSheetsClient() {
  if (sheetsClient) return sheetsClient;
  const credentials = loadCredentials();
  if (!credentials || !process.env.GOOGLE_SHEET_ID) return null;
  try {
    const auth = new google.auth.GoogleAuth({
      credentials,
      scopes: ['https://www.googleapis.com/auth/spreadsheets'],
    });
    const authClient = await auth.getClient();
    sheetsClient = google.sheets({ version: 'v4', auth: authClient as any });
    return sheetsClient;
  } catch (e: any) {
    console.error('❌ Google Sheets init error:', e.message);
    return null;
  }
}

function getDateRange(checkin: string, checkout: string): string[] {
  if (!checkin || !checkout) return [];
  const start = new Date(checkin + 'T00:00:00');
  const end   = new Date(checkout + 'T00:00:00');
  if (isNaN(start.getTime()) || isNaN(end.getTime())) return [];
  const dates: string[] = [];
  for (let d = new Date(start); d < end; d.setDate(d.getDate() + 1)) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    dates.push(`${y}-${m}-${day}`);
  }
  return dates;
}

/** Fecha de hoy en hora de México como 'YYYY-MM-DD' (evita corrimientos por el UTC del servidor). */
function mexicoTodayStr(): string {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'America/Mexico_City' });
}

/** Formatea un Date como 'YYYY-MM-DD' usando sus componentes locales. */
function ymd(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

// ── Reservas ──────────────────────────────────────────────────

/**
 * Google Sheets interpreta como FÓRMULA cualquier celda que empiece con = + - @.
 * Un teléfono escrito "+52 444…" se guardaba como `#ERROR!` y el hotel perdía el
 * contacto del huésped. El apóstrofo inicial fuerza texto y no se ve en la celda.
 */
function asText(v: unknown): string {
  const s = String(v ?? '');
  return /^[=+\-@]/.test(s) ? `'${s}` : s;
}

/** Devuelve true si la fila se guardó (los llamadores viejos ignoran el valor). */
export async function addBookingToSheet(bookingData: any): Promise<boolean> {
  const client = await getSheetsClient();
  if (!client || !process.env.GOOGLE_SHEET_ID) return false;
  const sid = process.env.GOOGLE_SHEET_ID;
  try {
    const { confirmation_number, customer_name, customer_phone, email, total,
            payment_intent_id, booking_details, rooms, how_did_you_hear, created_at,
            anticipo, promo_code, promo_discount, delta_precio_dinamico } = bookingData;

    const roomsStr = (rooms || []).map((r: any) => `${r.name} (${r.guestCount} personas)`).join(', ') || 'Estándar';
    const ts = new Date(created_at || new Date()).toLocaleString('es-MX', { timeZone: 'America/Mexico_City' });

    // Columna O = anticipo (lo realmente cobrado ahora). 0 si no se especifica.
    // Columna P = código de descuento aplicado; Q = monto descontado (MXN).
    // Columna R = cuántos pesos cambió el precio dinámico esta reserva frente
    // al precio de lista (solo habitaciones). Positivo cobró más, negativo
    // menos, 0 las reservas sin precio dinámico. Sin esta columna no hay forma
    // de saber si el sistema gana o pierde dinero.
    const row = [
      ts, confirmation_number, asText(customer_name), asText(customer_phone || 'N/A'), asText(email),
      `$${Number(total).toLocaleString('es-MX')} MXN`,
      booking_details?.checkin || 'N/A', booking_details?.checkout || 'N/A',
      booking_details?.nights || 'N/A', booking_details?.guests || 'N/A',
      roomsStr, asText(booking_details?.notes || ''), payment_intent_id || 'N/A',
      how_did_you_hear || '', Number(anticipo) || 0,
      promo_code || '', Number(promo_discount) || 0,
      Number(delta_precio_dinamico) || 0,
    ];

    await sheetsCall(() =>
      client.spreadsheets.values.append({
        spreadsheetId: sid,
        range: `${SHEET_NAME}!A:R`,
        valueInputOption: 'USER_ENTERED',
        requestBody: { values: [row] },
      })
    );
    console.log('✅ Reserva guardada en Google Sheets');
    marcarDisponibilidadCambiada();
    return true;
  } catch (e: any) {
    console.error('❌ addBookingToSheet error:', e.message);
    return false;
  }
}

/**
 * Reserva ya guardada con ese folio (columna B), con su payment_intent (M).
 * Lanza si no se pudo leer: quien cobra no debe tomar «no se pudo leer» por «no existe».
 */
export async function findBookingByFolio(folio: string): Promise<{ folio: string; paymentIntentId: string } | null> {
  if (!folio) return null;
  const client = await getSheetsClient();
  if (!client || !process.env.GOOGLE_SHEET_ID) throw new Error('Sheets no configurado');
  const sid = process.env.GOOGLE_SHEET_ID;
  const res = await sheetsCall(() =>
    client.spreadsheets.values.get({ spreadsheetId: sid, range: `${SHEET_NAME}!A:M` })
  );
  const data = res.data.values || [];
  for (let i = 1; i < data.length; i++) {
    if (String(data[i]?.[1] ?? '').trim() === folio) {
      return { folio, paymentIntentId: String(data[i]?.[12] ?? '').trim() };
    }
  }
  return null;
}

/**
 * Idempotencia: devuelve el folio existente si ya hay una reserva con este
 * payment_intent_id (o null si no existe). Evita reservas duplicadas cuando el
 * webhook y la confirmación del cliente corren ambos. Columna B=folio, M=PI.
 */
export async function findConfirmationByPaymentIntent(paymentIntentId: string): Promise<string | null> {
  if (!paymentIntentId) return null;
  const client = await getSheetsClient();
  if (!client || !process.env.GOOGLE_SHEET_ID) return null;
  const sid = process.env.GOOGLE_SHEET_ID;
  try {
    const res = await sheetsCall(() =>
      client.spreadsheets.values.get({ spreadsheetId: sid, range: `${SHEET_NAME}!A:O` })
    );
    const data = res.data.values || [];
    for (let i = 1; i < data.length; i++) {
      if (String(data[i]?.[12] ?? '').trim() === paymentIntentId) {
        return String(data[i]?.[1] ?? '') || 'PE-EXIST';
      }
    }
    return null;
  } catch (e: any) {
    console.error('❌ findConfirmationByPaymentIntent error:', e.message);
    return null;
  }
}

// ── Disponibilidad ────────────────────────────────────────────

export async function getFullyBookedDates(monthsAhead = 6): Promise<string[]> {
  const client = await getSheetsClient();
  if (!client || !process.env.GOOGLE_SHEET_ID) return [];
  const sid = process.env.GOOGLE_SHEET_ID;
  try {
    const res = await sheetsCall(() =>
      client.spreadsheets.values.get({
        spreadsheetId: sid,
        range: `${AVAILABILITY_SHEET}!A:Z`,
      })
    );
    const data = res.data.values || [];
    if (data.length < 2) return [];

    const headers = data[0];
    const activeRooms = ROOM_NAMES.filter(n => n !== 'Habitación de Prueba');
    const roomCols = activeRooms.map(n => headers.findIndex((h: string) => h === n)).filter(i => i !== -1);
    if (roomCols.length === 0) return [];

    const today = mexicoTodayStr();                    // 'YYYY-MM-DD' en hora de México
    const cutoffDate = new Date(today + 'T00:00:00');
    cutoffDate.setMonth(cutoffDate.getMonth() + monthsAhead);
    const cutoff = ymd(cutoffDate);
    const fullyBooked: string[] = [];

    for (let i = 1; i < data.length; i++) {
      const row = data[i];
      if (!row?.[0]) continue;
      // Las fechas se guardan como 'YYYY-MM-DD'; comparamos como texto (sin convertir a UTC).
      const raw = String(row[0]).trim();
      let dateStr = raw.slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
        const d = new Date(raw);
        if (isNaN(d.getTime())) continue;
        dateStr = ymd(d);
      }
      if (dateStr < today || dateStr > cutoff) continue;

      const allUnavailable = roomCols.every(col => {
        const val = (row[col] || '').toUpperCase().trim();
        return val === 'RESERVADO' || val === 'BLOQUEADO' || val === 'MANTENIMIENTO' || val.startsWith('OTA');
      });
      if (allUnavailable) fullyBooked.push(dateStr);
    }
    return fullyBooked;
  } catch (e: any) {
    console.error('❌ getFullyBookedDates error:', e.message);
    return [];
  }
}

/** Lo mismo que cuenta como ocupado en checkAvailability y getFullyBookedDates. */
function celdaOcupada(valor: unknown): boolean {
  const v = String(valor ?? '').toUpperCase().trim();
  return v === 'RESERVADO' || v === 'BLOQUEADO' || v === 'MANTENIMIENTO' || v.startsWith('OTA');
}

/**
 * Disponibilidad de las próximas `dias` noches para el calendario público:
 * una máscara por noche con un bit por suite (ver lib/calendario.ts), 1 = libre.
 *
 * Lee `Disponibilidad` y `Reservas` en paralelo (dos lecturas, sin importar
 * cuántas noches): la segunda es la misma red de seguridad que usa
 * checkAvailability para reservas que todavía no llegaron a la matriz. Los
 * apartados de 10 min (`BloqueosTemporal`) NO cuentan: duran menos que la caché
 * y harían ver ocupada su propia suite a quien la tiene apartada; la búsqueda
 * del motor los sigue respetando.
 *
 * Sin hoja configurada (local) todo sale libre. Si la matriz no se puede leer,
 * LANZA: quien llama decide (servir la copia anterior o «sin verificar»), nunca
 * se inventa un «Lleno».
 */
export async function leerCalendario(dias = CALENDARIO_DIAS): Promise<{ desde: string; libres: number[] }> {
  const desde = mexicoTodayStr();
  const fechas = Array.from({ length: dias }, (_, i) => sumarDias(desde, i));
  const libres = fechas.map(() => MASCARA_TODAS);
  if (!process.env.GOOGLE_SHEET_ID) return { desde, libres };

  const client = await getSheetsClient();
  if (!client) throw new Error('leerCalendario: Sheets configurado pero cliente nulo');
  const sid = process.env.GOOGLE_SHEET_ID;
  const indice = new Map(fechas.map((f, i) => [f, i]));

  const [matriz, reservas] = await Promise.allSettled([
    sheetsCall(() => client.spreadsheets.values.get({ spreadsheetId: sid, range: `${AVAILABILITY_SHEET}!A:Z` })),
    sheetsCall(() => client.spreadsheets.values.get({ spreadsheetId: sid, range: `${SHEET_NAME}!A:N` })),
  ]);
  if (matriz.status === 'rejected') throw matriz.reason;

  const data = matriz.value.data.values || [];
  const headers = (data[0] || []).map((h: unknown) => String(h ?? '').trim());
  const columnas = BOOKING_ROOMS
    .map((r) => ({ bit: bitSuite(r.id), col: headers.indexOf(r.name) }))
    .filter((c) => c.col !== -1);

  for (let i = 1; i < data.length; i++) {
    const row = data[i];
    if (!row?.[0]) continue;
    const raw = String(row[0]).trim();
    let fecha = raw.slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) {
      const d = new Date(raw);
      if (isNaN(d.getTime())) continue;
      fecha = ymd(d);
    }
    const k = indice.get(fecha);
    if (k === undefined) continue;
    for (const { bit, col } of columnas) {
      if (celdaOcupada(row[col])) libres[k] &= ~bit;
    }
  }

  if (reservas.status === 'fulfilled') {
    const filas = reservas.value.data.values || [];
    for (let i = 1; i < filas.length; i++) {
      const row = filas[i];
      if (!row || row.length < 11) continue;
      const bCheckin = String(row[6] ?? '').trim();
      const bCheckout = String(row[7] ?? '').trim();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(bCheckin) || !/^\d{4}-\d{2}-\d{2}$/.test(bCheckout)) continue;
      const estado = String(row[12] ?? '').toUpperCase();
      if (estado === 'CANCELADA' || estado === 'CANCELADO') continue;
      if (bCheckout <= desde) continue;
      const suites = suitesDeReserva(row[10]);
      if (suites.length === 0) continue;
      const bits = BOOKING_ROOMS
        .filter((r) => reservaIncluyeSuite(suites, r.name))
        .reduce((m, r) => m | bitSuite(r.id), 0);
      if (!bits) continue;
      for (let f = bCheckin > desde ? bCheckin : desde, guard = 0; f < bCheckout && guard < 400; f = sumarDias(f, 1), guard++) {
        const k = indice.get(f);
        if (k !== undefined) libres[k] &= ~bits;
      }
    }
  } else {
    console.warn('⚠️ leerCalendario: no se pudo leer Reservas, solo matriz:', reservas.reason?.message);
  }

  return { desde, libres };
}

export type UnavailableReason = 'reservado' | 'bloqueado' | 'mantenimiento' | 'ota' | 'apartado';

function statusToReason(status: string): UnavailableReason {
  if (status.startsWith('OTA')) return 'ota';
  if (status === 'MANTENIMIENTO') return 'mantenimiento';
  if (status === 'BLOQUEADO') return 'bloqueado';
  return 'reservado';
}

export async function checkAvailability(
  checkin: string, checkout: string,
  rooms: (string | { name: string })[],
  sessionId: string | null = null,
  excludeConfirmacion?: string,
): Promise<{
  available: boolean;
  unavailableRooms: string[];
  /** Primera noche en conflicto por suite — para poder decirle al huésped
   *  "no disponible la noche del 15" en vez de un genérico "no disponible". */
  unavailableDetail?: { room: string; date: string; reason: UnavailableReason }[];
  degraded?: boolean;
}> {
  const client = await getSheetsClient();
  // Fail-OPEN solo si Google NO está configurado (entorno local sin hoja).
  // Si SÍ está configurado pero el cliente falló (credenciales rotas/cuota),
  // fail-CLOSED: mejor pedir reintento que vender un cuarto ocupado.
  // `degraded: true` = el resultado viene de un error, NO de disponibilidad real;
  // permite a la UI distinguir "hotel lleno" de "no pudimos verificar".
  if (!process.env.GOOGLE_SHEET_ID) return { available: true, unavailableRooms: [] };
  if (!client) {
    console.error('❌ checkAvailability: Sheets configurado pero cliente nulo — fail-closed');
    return { available: false, unavailableRooms: rooms.map(r => typeof r === 'string' ? r : r.name), degraded: true };
  }
  const sid = process.env.GOOGLE_SHEET_ID;

  try {
    const dateRange = getDateRange(checkin, checkout);
    if (dateRange.length === 0) return { available: false, unavailableRooms: [] };

    const normalizedRooms = rooms.map(r =>
      typeof r === 'string' ? { name: normalizeRoomName(r) } : { ...r, name: normalizeRoomName(r.name) }
    );
    const activeRooms = normalizedRooms.filter(r => ROOM_NAMES.includes(r.name));

    const res = await sheetsCall(() =>
      client.spreadsheets.values.get({
        spreadsheetId: sid,
        range: `${AVAILABILITY_SHEET}!A:Z`,
      })
    );
    const data = res.data.values || [];
    if (data.length === 0) return { available: true, unavailableRooms: [] };

    const headers = data[0];
    const unavailableRooms: string[] = [];
    const detail: { room: string; date: string; reason: UnavailableReason }[] = [];
    const markUnavailable = (room: string, date: string, reason: UnavailableReason) => {
      if (!unavailableRooms.includes(room)) unavailableRooms.push(room);
      if (!detail.find(d => d.room === room)) detail.push({ room, date, reason });
    };

    for (const room of activeRooms) {
      const colIdx = headers.findIndex((h: string) => h === room.name);
      if (colIdx === -1) continue;

      for (const date of dateRange) {
        const rowIdx = data.findIndex((row: string[], i: number) => {
          if (i === 0 || !row[0]) return false;
          const s = row[0].trim();
          if (s === date || s.startsWith(date)) return true;
          try { return new Date(s + 'T00:00:00').toISOString().split('T')[0] === date; } catch { return false; }
        });
        if (rowIdx > 0) {
          const status = (data[rowIdx][colIdx] || '').toUpperCase().trim();
          if (status === 'RESERVADO' || status === 'BLOQUEADO' || status === 'MANTENIMIENTO' || status.startsWith('OTA')) {
            markUnavailable(room.name, date, statusToReason(status));
            break;
          }
        }
      }
    }

    const tempBlocked = await checkTemporaryBlocks(dateRange, normalizedRooms, sessionId);
    for (const b of tempBlocked) markUnavailable(b.room, b.date, 'apartado');

    // Cross-check contra hoja Reservas (fuente de verdad real)
    // Captura reservas del admin y reservas web aunque Disponibilidad esté desincronizado
    const reservasConflicts = await checkReservasForConflicts(checkin, checkout, normalizedRooms, excludeConfirmacion);
    for (const c of reservasConflicts) markUnavailable(c.room, c.date, 'reservado');

    return { available: unavailableRooms.length === 0, unavailableRooms, unavailableDetail: detail };
  } catch (e: any) {
    console.error('❌ checkAvailability error:', e.message);
    // FAIL-CLOSED: ante error/timeout de Sheets NO afirmamos disponibilidad.
    // Sobrevender (doble reserva) es peor que pedir reintentar. Marcamos todas
    // las habitaciones solicitadas como no disponibles.
    const requested = rooms.map(r => typeof r === 'string' ? r : r.name);
    return { available: false, unavailableRooms: requested, degraded: true };
  }
}

/**
 * Cross-check directo contra la hoja Reservas.
 * Detecta conflictos aunque la hoja Disponibilidad no esté sincronizada.
 * Columnas: A=timestamp, B=confirmacion, C=cliente, D=tel, E=email,
 *           F=total, G=checkin, H=checkout, I=noches, J=huespedes, K=habitaciones
 */
/**
 * Suites de la columna K de Reservas: "Jungla (2 personas), Bromelias (2 personas)"
 * → ["jungla", "bromelias"]. Sin segmentos vacíos: con una coma de más
 * ("Jungla (2 personas), ") quedaba un "" y `nombre.includes("")` es verdadero,
 * así que esa reserva marcaba ocupadas LAS 13 suites.
 */
function suitesDeReserva(celda: unknown): string[] {
  return String(celda ?? '')
    .toLowerCase()
    .split(',')
    .map((r) => r.replace(/\s*\([^)]*\)/g, '').trim())
    .filter(Boolean);
}

/** Coincidencia exacta o contenida (p. ej. "jungla" ⊂ "suite jungla"). */
function reservaIncluyeSuite(suites: string[], nombreSuite: string): boolean {
  const n = nombreSuite.toLowerCase();
  return suites.some((r) => r === n || r.includes(n) || n.includes(r));
}

async function checkReservasForConflicts(
  checkin: string,
  checkout: string,
  rooms: { name: string }[],
  excludeConfirmacion?: string,
): Promise<{ room: string; date: string }[]> {
  const client = await getSheetsClient();
  if (!client || !process.env.GOOGLE_SHEET_ID) return [];
  const sid = process.env.GOOGLE_SHEET_ID;

  try {
    const res = await sheetsCall(() =>
      client.spreadsheets.values.get({
        spreadsheetId: sid,
        range: `${SHEET_NAME}!A:N`,
      })
    );
    const data = res.data.values || [];
    if (data.length < 2) return [];

    const conflicting: { room: string; date: string }[] = [];

    for (let i = 1; i < data.length; i++) {
      const row = data[i];
      if (!row || row.length < 11) continue;

      // Excluir la propia reserva (al editar sus fechas no debe chocar consigo misma)
      if (excludeConfirmacion && String(row[1] ?? '').trim() === excludeConfirmacion) continue;

      const bCheckin  = String(row[6]  ?? '').trim();
      const bCheckout = String(row[7]  ?? '').trim();

      // Saltar filas sin fechas o canceladas
      if (!bCheckin || !bCheckout || bCheckin === 'n/a' || bCheckout === 'n/a') continue;
      const bState = String(row[12] ?? '').toUpperCase();
      if (bState === 'CANCELADA' || bState === 'CANCELADO') continue;

      // Solape: [bCheckin, bCheckout) ∩ [checkin, checkout) ≠ ∅
      if (bCheckin >= checkout || bCheckout <= checkin) continue;

      // Comprobar si alguna suite solicitada está en esta reserva
      const roomsInBooking = suitesDeReserva(row[10]);

      for (const room of rooms) {
        if (reservaIncluyeSuite(roomsInBooking, room.name) && !conflicting.find(c => c.room === room.name)) {
          // Primera noche en conflicto: la más tardía entre los dos check-ins
          conflicting.push({ room: room.name, date: bCheckin > checkin ? bCheckin : checkin });
        }
      }
    }

    return conflicting;
  } catch (e: any) {
    console.error('❌ checkReservasForConflicts error:', e.message);
    return [];
  }
}

// La hoja BloqueosTemporal NO siempre tuvo encabezado: durante meses la primera
// fila fue un apartado real. Asumirla como encabezado hacía que ese apartado
// (a) nunca bloqueara a nadie —riesgo de sobreventa— y (b) nunca se purgara.
// Por eso una fila es "de datos" si su columna A es una fecha YYYY-MM-DD, no por
// su posición.
const TEMP_BLOCKS_HEADER = ['Fecha', 'Habitación', 'Expira', 'Sesión'];

function isTempBlockRow(row: unknown): row is string[] {
  return Array.isArray(row) && /^\d{4}-\d{2}-\d{2}/.test(String(row[0] ?? '').trim());
}

/**
 * Reescribe la hoja de apartados con `rows` (más el encabezado) SIN dejarla
 * vacía en ningún instante: primero sobrescribe desde A1 y sólo después limpia
 * la cola sobrante. Con clear() antes del update había una ventana de 1-3 s en
 * la que cualquier consulta de disponibilidad no veía ningún apartado.
 */
async function rewriteTempBlocks(
  client: any, sid: string, rows: string[][], prevRowCount: number,
) {
  const values = [TEMP_BLOCKS_HEADER, ...rows];
  await sheetsCall(() =>
    client.spreadsheets.values.update({
      spreadsheetId: sid,
      range: `${TEMP_BLOCKS_SHEET}!A1`,
      valueInputOption: 'USER_ENTERED',
      requestBody: { values },
    })
  );
  if (prevRowCount > values.length) {
    await sheetsCall(() =>
      client.spreadsheets.values.clear({
        spreadsheetId: sid,
        range: `${TEMP_BLOCKS_SHEET}!A${values.length + 1}:D${prevRowCount}`,
      })
    );
  }
}

async function checkTemporaryBlocks(
  dates: string[], rooms: { name: string }[], excludeSessionId: string | null,
): Promise<{ room: string; date: string }[]> {
  const client = await getSheetsClient();
  if (!client || !process.env.GOOGLE_SHEET_ID) return [];
  const sid = process.env.GOOGLE_SHEET_ID;
  try {
    const res = await sheetsCall(() =>
      client.spreadsheets.values.get({
        spreadsheetId: sid,
        range: `${TEMP_BLOCKS_SHEET}!A:D`,
      })
    );
    const data = res.data.values || [];
    const now = new Date();
    const blocked: { room: string; date: string }[] = [];

    for (const row of data) {
      if (!isTempBlockRow(row)) continue;              // encabezado o fila basura
      const [date, roomName, expiration, sessionId] = row;
      if (excludeSessionId && sessionId === excludeSessionId) continue;
      const exp = new Date(expiration);
      if (isNaN(exp.getTime()) || exp <= now) continue; // apartado vencido
      if (!dates.includes(date)) continue;
      if (rooms.find(r => r.name === roomName) && !blocked.find(b => b.room === roomName)) {
        blocked.push({ room: roomName, date });
      }
    }
    return blocked;
  } catch { return []; }
}

/** Un tramo de un apartado: unas habitaciones para unas noches [checkin, checkout). */
export type HoldSegment = {
  checkin: string;
  checkout: string;
  rooms: (string | { name: string })[];
};

/** Habitación y noche que ya tiene apartada OTRA sesión (apartado vigente). */
export type HoldConflict = { room: string; date: string };

export type TemporaryHoldResult = {
  /** Expiración ISO de las filas nuevas, o null si no se escribió apartado. */
  expiresAt: string | null;
  /** Solo con failOnConflict: choques que impidieron escribir. */
  conflicts?: HoldConflict[];
};

/**
 * Lógica pura del apartado (sin Google): a partir de las filas actuales de la
 * hoja calcula qué filas quedan y cuáles se agregan.
 * - Purga como siempre: encabezado/basura, filas viejas de ESTA sesión y filas
 *   expiradas de cualquier sesión (cada fila con SU expiración, así un apartado
 *   de 3 h de WhatsApp no lo borra una renovación de 10 min del motor web).
 * - Con failOnConflict: si una fila vigente de OTRA sesión tiene la misma
 *   habitación y noche que alguno de los tramos, devuelve los choques y
 *   `rows: null` (no hay que escribir nada).
 */
function planTemporaryHold(
  data: unknown[], sessionId: string, segments: HoldSegment[],
  holdMinutes: number, now: Date, failOnConflict: boolean,
): { rows: string[][] | null; expiresAt: string | null; conflicts: HoldConflict[] } {
  const kept = data.filter((row): row is string[] => {
    if (!isTempBlockRow(row)) return false;   // encabezado o basura: se reescribe
    if (row[3] === sessionId) return false;   // filas viejas de esta sesión
    const exp = new Date(row[2] || '');
    return !isNaN(exp.getTime()) && exp > now; // purga expiradas
  });

  // Noche+habitación de todos los tramos, sin repetir (dos tramos que se
  // enciman no duplican filas).
  const wanted: HoldConflict[] = [];
  const seen = new Set<string>();
  for (const seg of segments) {
    const normalizedRooms = (seg.rooms || [])
      .map(r => normalizeRoomName(typeof r === 'string' ? r : r?.name ?? ''))
      .filter(name => ROOM_NAMES.includes(name));
    for (const date of getDateRange(seg.checkin, seg.checkout)) {
      for (const room of normalizedRooms) {
        const key = `${date}|${room}`;
        if (seen.has(key)) continue;
        seen.add(key);
        wanted.push({ room, date });
      }
    }
  }

  if (failOnConflict && wanted.length > 0) {
    const taken = new Set(kept.map(row => `${String(row[0]).trim().slice(0, 10)}|${row[1]}`));
    const conflicts = wanted.filter(w => taken.has(`${w.date}|${w.room}`));
    if (conflicts.length > 0) return { rows: null, expiresAt: null, conflicts };
  }

  const expiration = new Date(now.getTime() + holdMinutes * 60 * 1000).toISOString();
  const rows = [...kept, ...wanted.map(w => [w.date, w.room, expiration, sessionId])];
  return { rows, expiresAt: wanted.length > 0 ? expiration : null, conflicts: [] };
}

/**
 * Escribe (reemplaza) el apartado de una sesión dentro del candado de la hoja.
 * Todos los tramos se escriben en UNA sola reescritura: antes, en una estancia
 * con cambio de suite cada llamada borraba el apartado del tramo anterior.
 * Con segments vacío (o sin habitaciones) solo libera.
 */
async function writeTemporaryHold(
  sessionId: string, segments: HoldSegment[], holdMinutes: number,
  opts: { failOnConflict?: boolean } = {},
): Promise<TemporaryHoldResult> {
  const client = await getSheetsClient();
  if (!client || !process.env.GOOGLE_SHEET_ID) return { expiresAt: null };
  const sid = process.env.GOOGLE_SHEET_ID;
  return withTempBlockLock(async () => {
  try {
    const res = await sheetsCall(() =>
      client.spreadsheets.values.get({
        spreadsheetId: sid,
        range: `${TEMP_BLOCKS_SHEET}!A:D`,
      })
    );
    const data = res.data.values || [];
    const plan = planTemporaryHold(
      data, sessionId, segments, holdMinutes, new Date(), Boolean(opts.failOnConflict),
    );
    if (!plan.rows) {
      console.warn(`⚠️ Apartado NO creado (${sessionId}): ${plan.conflicts.length} noche(s) ya apartadas por otra sesión`);
      return { expiresAt: null, conflicts: plan.conflicts };
    }

    await rewriteTempBlocks(client, sid, plan.rows, data.length);
    return { expiresAt: plan.expiresAt, conflicts: [] };
  } catch (e: any) {
    console.error('❌ writeTemporaryHold error:', e.message);
    return { expiresAt: null };
  }
  });
}

/**
 * Crea el apartado de una sesión (10 min por omisión). Reutiliza la escritura de
 * renewTemporaryBlock para que (a) siempre exista encabezado, (b) no se dupliquen
 * filas si la sesión ya tenía apartado y (c) se purguen de paso los vencidos.
 * opts (solo rutas autenticadas del bot):
 * - holdMinutes: duración (WA_HOLD_MINUTES para cotizaciones de WhatsApp).
 * - segments: varios tramos en una sola escritura; si vienen, se ignoran
 *   checkin/checkout/rooms sueltos.
 * - failOnConflict: si otra sesión ya tiene apartada alguna noche, no escribe
 *   nada y devuelve `conflicts`.
 * Devuelve `{ expiresAt }` (null si no se creó) y, si hubo choques, `conflicts`.
 */
export async function createTemporaryBlock(
  checkin: string, checkout: string,
  rooms: (string | { name: string })[], sessionId: string,
  opts: { holdMinutes?: number; segments?: HoldSegment[]; failOnConflict?: boolean } = {},
): Promise<TemporaryHoldResult> {
  const segments = opts.segments && opts.segments.length > 0
    ? opts.segments
    : [{ checkin, checkout, rooms }];
  return writeTemporaryHold(sessionId, segments, opts.holdMinutes ?? HOLD_MINUTES, {
    failOnConflict: opts.failOnConflict,
  });
}

/**
 * Renueva el apartado de una sesión: purga sus filas anteriores (y de paso
 * TODAS las filas ya expiradas de cualquier sesión) y escribe filas frescas
 * con expiración a HOLD_MINUTES (10 min). Con rooms vacío solo libera. Devuelve la
 * expiración ISO de las filas nuevas, o null si no se creó apartado.
 */
export async function renewTemporaryBlock(
  checkin: string, checkout: string,
  rooms: (string | { name: string })[], sessionId: string,
): Promise<string | null> {
  const { expiresAt } = await writeTemporaryHold(
    sessionId, [{ checkin, checkout, rooms }], HOLD_MINUTES,
  );
  return expiresAt;
}

export async function removeTemporaryBlock(sessionId: string) {
  const client = await getSheetsClient();
  if (!client || !process.env.GOOGLE_SHEET_ID) return;
  const sid = process.env.GOOGLE_SHEET_ID;
  return withTempBlockLock(async () => {
  try {
    const res = await sheetsCall(() =>
      client.spreadsheets.values.get({
        spreadsheetId: sid,
        range: `${TEMP_BLOCKS_SHEET}!A:D`,
      })
    );
    const data = res.data.values || [];
    const now = new Date();
    const kept = data.filter(row => {
      if (!isTempBlockRow(row)) return false;
      if (row[3] === sessionId) return false;
      const exp = new Date(row[2] || '');
      return !isNaN(exp.getTime()) && exp > now; // de paso, purga vencidos
    });

    await rewriteTempBlocks(client, sid, kept, data.length);
    console.log(`✅ Bloqueo temporal removido: sesión ${sessionId}`);
  } catch (e: any) {
    console.error('❌ removeTemporaryBlock error:', e.message);
  }
  });
}

export async function addLead(email: string) {
  const client = await getSheetsClient();
  if (!client || !process.env.GOOGLE_SHEET_ID) return;
  const sid = process.env.GOOGLE_SHEET_ID;
  try {
    const ts = new Date().toLocaleString('es-MX', { timeZone: 'America/Mexico_City' });
    await sheetsCall(() =>
      client.spreadsheets.values.append({
        spreadsheetId: sid,
        range: 'Leads!A:B',
        valueInputOption: 'USER_ENTERED',
        requestBody: { values: [[ts, email]] },
      })
    );
    console.log(`✅ Lead guardado: ${email.slice(0, 4)}***`);
  } catch (e: any) {
    console.error('❌ addLead error:', e.message);
  }
}

export async function blockDates(
  checkin: string, checkout: string,
  rooms: (string | { name: string })[],
) {
  const client = await getSheetsClient();
  if (!client || !process.env.GOOGLE_SHEET_ID) return;
  const sid = process.env.GOOGLE_SHEET_ID;
  return withAvailabilityLock(async () => {
   try {
    const normalizedRooms = rooms
      .map(r => typeof r === 'string' ? { name: normalizeRoomName(r) } : { name: normalizeRoomName(r.name) })
      .filter(r => ROOM_NAMES.includes(r.name));

    const dateRange = getDateRange(checkin, checkout);
    const res = await sheetsCall(() =>
      client.spreadsheets.values.get({
        spreadsheetId: sid,
        range: `${AVAILABILITY_SHEET}!A:Z`,
      })
    );

    let data: string[][] = res.data.values || [];
    const prevRowCount = data.length; // filas que había ANTES de crecer (para limpiar sobrantes)
    const headers = data[0] || ['Fecha', ...ROOM_NAMES];
    if (data.length === 0) data = [headers];

    for (const date of dateRange) {
      let rowIdx = data.findIndex(row => row[0] === date);
      if (rowIdx === -1) {
        data.push([date, ...Array(ROOM_NAMES.length).fill('')]);
        rowIdx = data.length - 1;
      }
      for (const room of normalizedRooms) {
        const colIdx = headers.findIndex((h: string) => h === room.name);
        if (colIdx > 0) {
          // No pisar estados especiales (mantenimiento) puestos manualmente.
          const current = String(data[rowIdx][colIdx] || '').toUpperCase().trim();
          if (current !== 'MANTENIMIENTO') data[rowIdx][colIdx] = 'RESERVADO';
        }
      }
    }

    const sorted = [headers, ...data.slice(1).sort((a, b) =>
      new Date(a[0] || '1970-01-01').getTime() - new Date(b[0] || '1970-01-01').getTime()
    )];

    // Escribir SIN ventana vacía: sobrescribimos en sitio (update) y solo limpiamos las
    // filas sobrantes si la hoja quedó más corta (aquí nunca encoge, pero es defensivo).
    // Ya no usamos clear(A:Z) antes del update — esa ventana vacía era lo que otra
    // corrida podía leer y reescribir a medias.
    await sheetsCall(() =>
      client.spreadsheets.values.update({
        spreadsheetId: sid,
        range: `${AVAILABILITY_SHEET}!A1`,
        valueInputOption: 'USER_ENTERED',
        requestBody: { values: sorted },
      })
    );
    if (prevRowCount > sorted.length) {
      await sheetsCall(() =>
        client.spreadsheets.values.clear({
          spreadsheetId: sid,
          range: `${AVAILABILITY_SHEET}!A${sorted.length + 1}:Z${prevRowCount}`,
        })
      );
    }
    console.log(`✅ Fechas bloqueadas: ${dateRange.length} noches`);
   } catch (e: any) {
    console.error('❌ blockDates error:', e.message);
   }
  });
}

/**
 * Agrega (una sola vez) una regla de formato condicional a la hoja Disponibilidad:
 * cualquier celda cuyo texto empiece con "OTA" se pinta de morado (#7C3AED), igual
 * que el calendario del admin. Idempotente: si la regla ya existe, no hace nada.
 */
async function ensureOTAConditionalFormat(
  client: NonNullable<Awaited<ReturnType<typeof getSheetsClient>>>,
  sid: string,
): Promise<void> {
  const meta = await sheetsCall(() =>
    client.spreadsheets.get({
      spreadsheetId: sid,
      fields: 'sheets(properties(sheetId,title),conditionalFormats)',
    })
  );
  const sheet = (meta.data.sheets || []).find(
    (s: any) => s.properties?.title === AVAILABILITY_SHEET
  );
  if (!sheet?.properties) return;
  const sheetId = sheet.properties.sheetId;

  const alreadyExists = (sheet.conditionalFormats || []).some((cf: any) => {
    const cond = cf.booleanRule?.condition;
    return cond?.type === 'TEXT_STARTS_WITH' &&
      String(cond.values?.[0]?.userEnteredValue || '').toUpperCase() === 'OTA';
  });
  if (alreadyExists) return;

  await sheetsCall(() =>
    client.spreadsheets.batchUpdate({
      spreadsheetId: sid,
      requestBody: {
        requests: [{
          addConditionalFormatRule: {
            index: 0,
            rule: {
              // Columnas B en adelante (todas las habitaciones), todas las filas.
              ranges: [{ sheetId, startColumnIndex: 1 }],
              booleanRule: {
                condition: { type: 'TEXT_STARTS_WITH', values: [{ userEnteredValue: 'OTA' }] },
                format: {
                  backgroundColor: { red: 124 / 255, green: 58 / 255, blue: 237 / 255 }, // #7C3AED
                  textFormat: { foregroundColor: { red: 1, green: 1, blue: 1 }, bold: true },
                },
              },
            },
          },
        }],
      },
    })
  );
  console.log('🎨 Regla de formato condicional morado para OTA agregada a Disponibilidad.');
}
