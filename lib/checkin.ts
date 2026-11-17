/**
 * checkin.ts — hoja, firmas y códigos del check-in previo y del regalo de cumpleaños.
 * Solo servidor. La lógica pura (ventanas, validación, cumpleaños) está en
 * `lib/checkin-reglas.ts`.
 *
 * Pestañas (se crean solas):
 * - `CheckIn`: una fila por folio de reserva. Reenviar el formulario la sobrescribe.
 * - `CodigosCumple`: un código `CUMPLE-XXXXX` por correo y por año.
 * Para probar en local sin tocar las reales: `CHECKIN_TAB` y `CUMPLE_TAB`.
 */
import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import { getSheetsClient, sheetsCall } from '@/lib/sheets';
import { ALFABETO_CUMPLE, esCodigoCumple, normalizarCodigo } from '@/lib/booking';
import { AVISO_VERSION, CUMPLE_VIGENCIA_DIAS, sumarDias, type RespuestasCheckin } from '@/lib/checkin-reglas';
import { mexicoTodayStr } from '@/lib/date-mx';

const SHEET_ID = process.env.GOOGLE_SHEET_ID || '';
const TAB_CHECKIN = process.env.CHECKIN_TAB || 'CheckIn';
const TAB_CUMPLE = process.env.CUMPLE_TAB || 'CodigosCumple';
const SITE = 'https://www.paraisoencantado.com';

// ── Firmas de las ligas ────────────────────────────────────
// La liga lleva el folio y una firma corta: sin el secreto del servidor nadie
// puede armar la liga de otra reserva. Se usa el secreto del panel con un prefijo
// distinto para cada uso, así una firma de check-in no sirve para dar de baja.

function secreto(): string {
  const s = process.env.ADMIN_JWT_SECRET || '';
  if (!s) throw new Error('ADMIN_JWT_SECRET no configurado');
  return s;
}

function firmar(uso: string, valor: string): string {
  return createHmac('sha256', secreto()).update(`${uso}:${valor}`).digest('base64url').slice(0, 16);
}

function firmaValida(uso: string, valor: string, firma: string): boolean {
  const esperada = Buffer.from(firmar(uso, valor));
  const dada = Buffer.from(String(firma || ''));
  return esperada.length === dada.length && timingSafeEqual(esperada, dada);
}

export function ligaCheckin(folio: string): string {
  return `${SITE}/checkin/${encodeURIComponent(`${folio}.${firmar('checkin', folio)}`)}`;
}

/** Lee el token de la liga (`FOLIO.firma`). Devuelve el folio o null si no es válido. */
export function folioDeToken(token: string): string | null {
  let t: string;
  try { t = decodeURIComponent(String(token || '')); } catch { return null; } // «%» mal formado
  const i = t.lastIndexOf('.');
  if (i <= 0) return null;
  const folio = t.slice(0, i);
  if (!/^[A-Za-z0-9-]{4,40}$/.test(folio)) return null;
  return firmaValida('checkin', folio, t.slice(i + 1)) ? folio : null;
}

export function ligaBaja(email: string): string {
  const e = email.trim().toLowerCase();
  return `${SITE}/api/baja?e=${encodeURIComponent(e)}&f=${firmar('baja', e)}`;
}

export function bajaValida(email: string, firma: string): boolean {
  return firmaValida('baja', email.trim().toLowerCase(), firma);
}

// ── Pestañas ───────────────────────────────────────────────

type Cliente = NonNullable<Awaited<ReturnType<typeof getSheetsClient>>>;

const ENC_CHECKIN = [
  'Folio', 'Correo', 'Nombre', 'Llegada', 'CompletadoEn',
  'Estado', 'Pais', 'Ciudad', 'FechaNacimiento', 'Motivo',
  'ConQuien', 'HoraLlegada', 'PrimeraVez', 'ComoNosConocio', 'Peticiones',
  'AceptaAviso', 'AvisoVersion', 'AceptaPromos', 'BajaEn',
];
const ENC_CUMPLE = ['Codigo', 'Correo', 'Nombre', 'Anio', 'CreadoEn', 'VenceEl', 'EnviadoEn', 'UsadoEn', 'UsadoFolio'];

async function asegurarPestana(client: Cliente, titulo: string, encabezado: string[]): Promise<void> {
  try {
    const r = await client.spreadsheets.values.get({ spreadsheetId: SHEET_ID, range: `${titulo}!1:1` });
    if (((r.data.values?.[0] || []) as string[]).length >= encabezado.length) return;
  } catch {
    try {
      await client.spreadsheets.batchUpdate({
        spreadsheetId: SHEET_ID,
        requestBody: { requests: [{ addSheet: { properties: { title: titulo } } }] },
      });
    } catch { /* ya existía (carrera) */ }
  }
  await client.spreadsheets.values.update({
    spreadsheetId: SHEET_ID, range: `${titulo}!A1`, valueInputOption: 'RAW',
    requestBody: { values: [encabezado] },
  });
}

async function cliente(): Promise<Cliente | null> {
  const c = await getSheetsClient();
  return c && SHEET_ID ? (c as Cliente) : null;
}

/** Las escrituras leen la pestaña entera y escriben por fila: una a la vez. */
let cadena: Promise<unknown> = Promise.resolve();
function enFila<T>(fn: () => Promise<T>): Promise<T> {
  const run = cadena.then(fn, fn);
  cadena = run.then(() => {}, () => {});
  return run as Promise<T>;
}

const col = (n: number) => String.fromCharCode(65 + n); // 0 → A (alcanza hasta Z)

// ── Check-in ───────────────────────────────────────────────

export interface FilaCheckin extends RespuestasCheckin {
  folio: string;
  correo: string;
  nombre: string;
  llegada: string;
  completadoEn: string;
  avisoVersion: string;
  bajaEn: string;
}

const verdad = (v: unknown) => /^(true|1|sí|si)$/i.test(String(v ?? '').trim());

function filaACheckin(r: string[]): FilaCheckin {
  return {
    folio: r[0] || '', correo: (r[1] || '').trim().toLowerCase(), nombre: r[2] || '', llegada: r[3] || '',
    completadoEn: r[4] || '', estado: r[5] || '', pais: r[6] || '', ciudad: r[7] || '',
    fechaNacimiento: r[8] || '', motivo: r[9] || '', conQuien: r[10] || '', horaLlegada: r[11] || '',
    primeraVez: (r[12] === 'si' || r[12] === 'no') ? r[12] : '', comoNosConocio: r[13] || '',
    peticiones: r[14] || '', aceptaAviso: verdad(r[15]), avisoVersion: r[16] || '',
    aceptaPromos: verdad(r[17]), bajaEn: r[18] || '',
  };
}

export async function leerCheckins(): Promise<FilaCheckin[]> {
  const c = await cliente();
  if (!c) return [];
  await asegurarPestana(c, TAB_CHECKIN, ENC_CHECKIN);
  const r = await sheetsCall(() => c.spreadsheets.values.get({ spreadsheetId: SHEET_ID, range: `${TAB_CHECKIN}!A:S` }));
  return ((r.data.values || []) as string[][]).slice(1).filter(f => f[0]).map(filaACheckin);
}

/** Guarda (o reemplaza) el check-in de una reserva. */
export async function guardarCheckin(
  reserva: { folio: string; correo: string; nombre: string; llegada: string },
  d: RespuestasCheckin,
): Promise<void> {
  const c = await cliente();
  if (!c) throw new Error('Sin conexión a la hoja');
  await asegurarPestana(c, TAB_CHECKIN, ENC_CHECKIN);
  await enFila(async () => {
    const r = await c.spreadsheets.values.get({ spreadsheetId: SHEET_ID, range: `${TAB_CHECKIN}!A:S` });
    const filas = (r.data.values || []) as string[][];
    const i = filas.findIndex((f, k) => k > 0 && f[0] === reserva.folio);
    const valores = [
      reserva.folio, reserva.correo.trim().toLowerCase(), reserva.nombre, reserva.llegada, new Date().toISOString(),
      d.estado, d.pais, d.ciudad, d.fechaNacimiento, d.motivo,
      d.conQuien, d.horaLlegada, d.primeraVez, d.comoNosConocio, d.peticiones,
      d.aceptaAviso ? 'TRUE' : 'FALSE', AVISO_VERSION, d.aceptaPromos ? 'TRUE' : 'FALSE',
      // Si vuelve a aceptar promociones, deja de estar de baja.
      d.aceptaPromos ? '' : (i > 0 ? filas[i][18] || '' : ''),
    ];
    // RAW: un texto que empiece con «=» o «+» se guarda como texto, no como fórmula.
    if (i > 0) {
      await c.spreadsheets.values.update({
        spreadsheetId: SHEET_ID, range: `${TAB_CHECKIN}!A${i + 1}`, valueInputOption: 'RAW',
        requestBody: { values: [valores] },
      });
    } else {
      await c.spreadsheets.values.append({
        spreadsheetId: SHEET_ID, range: `${TAB_CHECKIN}!A:S`, valueInputOption: 'RAW',
        requestBody: { values: [valores] },
      });
    }
  });
}

/** «Darme de baja»: apaga las promociones de todos los check-ins de ese correo. */
export async function darDeBaja(email: string): Promise<number> {
  const c = await cliente();
  if (!c) throw new Error('Sin conexión a la hoja');
  const e = email.trim().toLowerCase();
  await asegurarPestana(c, TAB_CHECKIN, ENC_CHECKIN);
  return enFila(async () => {
    const r = await c.spreadsheets.values.get({ spreadsheetId: SHEET_ID, range: `${TAB_CHECKIN}!A:S` });
    const filas = (r.data.values || []) as string[][];
    const ahora = new Date().toISOString();
    let n = 0;
    for (let i = 1; i < filas.length; i++) {
      if ((filas[i][1] || '').trim().toLowerCase() !== e) continue;
      await c.spreadsheets.values.update({
        spreadsheetId: SHEET_ID, range: `${TAB_CHECKIN}!${col(17)}${i + 1}:${col(18)}${i + 1}`, valueInputOption: 'RAW',
        requestBody: { values: [['FALSE', filas[i][18] || ahora]] },
      });
      n++;
    }
    return n;
  });
}

/**
 * Para el cumpleaños: una persona por correo. El permiso de promociones sale del
 * check-in MÁS RECIENTE (un «sí» viejo no cuenta si el último dijo que no) y la
 * fecha de nacimiento, de la última que haya dado.
 */
export function personasParaCumple(checkins: FilaCheckin[]): { correo: string; nombre: string; fechaNacimiento: string }[] {
  const porCorreo = new Map<string, FilaCheckin[]>();
  for (const f of checkins) {
    if (!f.correo.includes('@') || !f.completadoEn) continue;
    porCorreo.set(f.correo, [...(porCorreo.get(f.correo) || []), f]);
  }
  const out: { correo: string; nombre: string; fechaNacimiento: string }[] = [];
  for (const [correo, filas] of porCorreo) {
    filas.sort((a, b) => b.completadoEn.localeCompare(a.completadoEn));
    const ultimo = filas[0];
    if (!ultimo.aceptaPromos || ultimo.bajaEn || filas.some(f => f.bajaEn && f.bajaEn > ultimo.completadoEn)) continue;
    const fecha = filas.find(f => f.fechaNacimiento)?.fechaNacimiento;
    if (!fecha) continue;
    out.push({ correo, nombre: ultimo.nombre, fechaNacimiento: fecha });
  }
  return out;
}

/**
 * Correos que pidieron la baja de promociones (y no volvieron a aceptarlas en un
 * check-in posterior). Misma regla que `personasParaCumple`.
 */
export function correosEnBaja(checkins: FilaCheckin[]): Set<string> {
  const porCorreo = new Map<string, FilaCheckin[]>();
  for (const f of checkins) {
    if (!f.correo.includes('@')) continue;
    porCorreo.set(f.correo, [...(porCorreo.get(f.correo) || []), f]);
  }
  const out = new Set<string>();
  for (const [correo, filas] of porCorreo) {
    filas.sort((a, b) => (b.completadoEn || '').localeCompare(a.completadoEn || ''));
    const ultimo = filas[0];
    if (ultimo.bajaEn || filas.some(f => f.bajaEn && f.bajaEn > (ultimo.completadoEn || ''))) out.add(correo);
  }
  return out;
}

// ── Códigos de cumpleaños ──────────────────────────────────

export interface CodigoCumple {
  codigo: string;
  correo: string;
  nombre: string;
  anio: number;
  creadoEn: string;
  venceEl: string;   // YYYY-MM-DD: último día para reservar con él
  enviadoEn: string;
  usadoEn: string;
  usadoFolio: string;
  fila: number;      // fila real en la hoja (1 = encabezado)
}

async function leerCodigos(c: Cliente): Promise<CodigoCumple[]> {
  await asegurarPestana(c, TAB_CUMPLE, ENC_CUMPLE);
  const r = await sheetsCall(() => c.spreadsheets.values.get({ spreadsheetId: SHEET_ID, range: `${TAB_CUMPLE}!A:I` }));
  return ((r.data.values || []) as string[][]).map((f, i) => ({
    codigo: normalizarCodigo(f[0] || ''), correo: (f[1] || '').trim().toLowerCase(), nombre: f[2] || '',
    anio: Number(f[3]) || 0, creadoEn: f[4] || '', venceEl: f[5] || '', enviadoEn: f[6] || '',
    usadoEn: f[7] || '', usadoFolio: f[8] || '', fila: i + 1,
  })).slice(1).filter(x => x.codigo);
}

// /api/promo es público: cada consulta leía la hoja entera. Con caché corto el
// cobro (que pide lectura `fresco`) sigue viendo siempre el estado real.
let cacheCodigos: { t: number; filas: CodigoCumple[] } | null = null;
const CACHE_CODIGOS_MS = 45_000;

async function leerCodigosCache(c: Cliente, fresco: boolean): Promise<CodigoCumple[]> {
  if (!fresco && cacheCodigos && Date.now() - cacheCodigos.t < CACHE_CODIGOS_MS) return cacheCodigos.filas;
  const filas = await leerCodigos(c);
  cacheCodigos = { t: Date.now(), filas };
  return filas;
}

function codigoNuevo(existentes: Set<string>): string {
  for (;;) {
    let s = 'CUMPLE-';
    for (let i = 0; i < 5; i++) s += ALFABETO_CUMPLE[randomInt(ALFABETO_CUMPLE.length)];
    if (!existentes.has(s)) return s;
  }
}

/**
 * El código de este año para ese correo. Si ya existe (por ejemplo, el envío de
 * ayer falló) se reusa el MISMO: nunca dos códigos para la misma persona y año.
 * Se escribe en la hoja ANTES de mandar el correo.
 */
export async function codigoDelAnio(correo: string, nombre: string, anio: number): Promise<CodigoCumple> {
  const c = await cliente();
  if (!c) throw new Error('Sin conexión a la hoja');
  const e = correo.trim().toLowerCase();
  return enFila(async () => {
    const todos = await leerCodigos(c);
    const ya = todos.find(x => x.correo === e && x.anio === anio);
    if (ya) return ya;
    const hoy = mexicoTodayStr();
    const nuevo = {
      codigo: codigoNuevo(new Set(todos.map(x => x.codigo))), correo: e, nombre, anio,
      creadoEn: new Date().toISOString(), venceEl: sumarDias(hoy, CUMPLE_VIGENCIA_DIAS),
      enviadoEn: '', usadoEn: '', usadoFolio: '',
    };
    await c.spreadsheets.values.append({
      spreadsheetId: SHEET_ID, range: `${TAB_CUMPLE}!A:I`, valueInputOption: 'RAW',
      requestBody: { values: [[nuevo.codigo, e, nombre, String(anio), nuevo.creadoEn, nuevo.venceEl, '', '', '']] },
    });
    cacheCodigos = null;
    const filas = await leerCodigos(c);
    return filas.find(x => x.codigo === nuevo.codigo) || { ...nuevo, fila: 0 };
  });
}

export async function marcarCodigoEnviado(codigo: CodigoCumple): Promise<void> {
  const c = await cliente();
  if (!c || !codigo.fila) return;
  await c.spreadsheets.values.update({
    spreadsheetId: SHEET_ID, range: `${TAB_CUMPLE}!G${codigo.fila}`, valueInputOption: 'RAW',
    requestBody: { values: [[new Date().toISOString()]] },
  });
  cacheCodigos = null;
}

export type EstadoCodigo = 'vigente' | 'usado' | 'vencido' | 'no_existe';

/**
 * ¿Se puede usar este código hoy? `folio` permite que la misma reserva lo vuelva
 * a validar (el webhook y la confirmación llegan los dos).
 */
export async function estadoCodigoCumple(
  codigo: string, folio?: string, opciones?: { fresco?: boolean },
): Promise<EstadoCodigo> {
  if (!esCodigoCumple(codigo)) return 'no_existe';
  const c = await cliente();
  // Sin hoja NO se puede decir «no existe»: sería afirmar algo que no se sabe.
  // Quien llama decide qué hacer con el error (cobro: pedir reintentar).
  if (!c) throw new Error('Sin conexión a la hoja');
  const x = (await leerCodigosCache(c, opciones?.fresco === true)).find(k => k.codigo === normalizarCodigo(codigo));
  if (!x) return 'no_existe';
  if (x.usadoEn) return folio && x.usadoFolio === folio ? 'vigente' : 'usado';
  if (x.venceEl && mexicoTodayStr() > x.venceEl) return 'vencido';
  return 'vigente';
}

/** Marca el código como usado por esa reserva. Idempotente por folio. */
export async function marcarCodigoUsado(codigo: string, folio: string): Promise<void> {
  if (!esCodigoCumple(codigo) || !folio) return;
  const c = await cliente();
  if (!c) return;
  await enFila(async () => {
    const x = (await leerCodigos(c)).find(k => k.codigo === normalizarCodigo(codigo));
    if (!x || x.usadoEn) {
      if (x && x.usadoFolio !== folio) console.warn(`[cumple] ${x.codigo} ya estaba usado por ${x.usadoFolio}; ahora también ${folio}`);
      return;
    }
    await c.spreadsheets.values.update({
      spreadsheetId: SHEET_ID, range: `${TAB_CUMPLE}!H${x.fila}:I${x.fila}`, valueInputOption: 'RAW',
      requestBody: { values: [[new Date().toISOString(), folio]] },
    });
    cacheCodigos = null;
  });
}
