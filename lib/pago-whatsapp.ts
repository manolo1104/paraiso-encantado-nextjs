import Stripe from 'stripe';
import {
  addBookingToSheet, blockDates, removeTemporaryBlock, checkAvailability,
  findConfirmationByPaymentIntent, findBookingByFolio,
} from '@/lib/sheets';

/**
 * Pago con liga de Stripe para las cotizaciones de Camila (WhatsApp).
 *
 * Cada cotización tiene hasta 2 ligas (Checkout Sessions): anticipo y total. Cada liga
 * acepta UN solo pago y vence sola (Stripe permite máx. 24 h). Cuando una se paga:
 *   1. se revisa que las suites sigan libres (sin contar el apartado propio wa-<folio>);
 *   2. si sí: la reserva entra a la hoja Reservas con el MISMO folio WA-…, se bloquean
 *      las noches y se suelta el apartado;
 *   3. si no: NO se registra; el bot le dice al cliente que su pago llegó y avisa urgente
 *      al equipo (decidir: otra suite o reembolso).
 * La otra liga de la misma cotización se apaga.
 *
 * Quién lo dispara: el bot revisa cada 2 min sus cotizaciones con liga
 * (/api/agent/pago/revisar) y, si se configura STRIPE_WEBHOOK_SECRET, también el webhook
 * con checkout.session.completed. Todo es idempotente por payment_intent y por folio.
 */

export const ORIGEN_WHATSAPP = 'whatsapp';
const FOLIO_RE = /^WA-[A-Z0-9]{4,20}$/;
const SITE = 'https://www.paraisoencantado.com';
const HORAS_LIGA = 23; // Stripe: entre 30 min y 24 h

export type HabitacionLiga = { nombre: string; personas: number; checkin: string; checkout: string };

export type DatosLigas = {
  folio: string;
  cliente: string;
  email?: string;
  telefono?: string;
  habitaciones: HabitacionLiga[];
  checkin: string;
  checkout: string;
  noches: number;
  personas: number;
  total: number;
  anticipo: number;
};

export type Liga = { id: string; url: string; monto: number; venceEn: string };

export type ResultadoPago =
  | { estado: 'sin_pago' }
  | { estado: 'registrado'; folio: string; tipo: 'anticipo' | 'total'; montoPagado: number; total: number; saldo: number; paymentIntentId: string; yaExistia: boolean; sesionPagada: string }
  | { estado: 'conflicto'; folio: string; tipo: 'anticipo' | 'total'; montoPagado: number; ocupadas: string[]; paymentIntentId: string; sesionPagada: string }
  | { estado: 'pago_duplicado'; folio: string; montoPagado: number; paymentIntentId: string; folioPrevio: string; sesionPagada: string }
  | { estado: 'error'; mensaje: string };

function stripe(): Stripe {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) throw new Error('STRIPE_SECRET_KEY no configurado');
  return new Stripe(key);
}

const isYmd = (s: unknown) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
const pesos = (n: number) => `$${Math.round(n).toLocaleString('es-MX')}`;

export function validarDatosLigas(d: unknown): DatosLigas | string {
  const x = (d || {}) as Record<string, unknown>;
  const folio = String(x.folio || '');
  if (!FOLIO_RE.test(folio)) return 'folio inválido';
  const total = Math.round(Number(x.total));
  const anticipo = Math.round(Number(x.anticipo));
  if (!Number.isFinite(total) || total < 10 || total > 500_000) return 'total inválido';
  if (!Number.isFinite(anticipo) || anticipo < 10 || anticipo > total) return 'anticipo inválido';
  if (!isYmd(x.checkin) || !isYmd(x.checkout)) return 'fechas inválidas';
  const habs = Array.isArray(x.habitaciones) ? x.habitaciones : [];
  if (!habs.length || habs.length > 13) return 'habitaciones inválidas';
  const habitaciones: HabitacionLiga[] = [];
  for (const h of habs as Record<string, unknown>[]) {
    const nombre = String(h?.nombre || '').trim();
    const personas = Math.round(Number(h?.personas));
    if (!nombre || nombre.length > 60 || nombre.includes('|') || nombre.includes('~')) return 'habitación inválida';
    if (!Number.isInteger(personas) || personas < 1 || personas > 6) return 'personas inválidas';
    if (!isYmd(h?.checkin) || !isYmd(h?.checkout)) return 'fechas de habitación inválidas';
    habitaciones.push({ nombre, personas, checkin: String(h.checkin), checkout: String(h.checkout) });
  }
  return {
    folio,
    cliente: String(x.cliente || '').slice(0, 80),
    email: typeof x.email === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x.email) ? x.email : undefined,
    telefono: String(x.telefono || '').replace(/[^\d]/g, '').slice(0, 15) || undefined,
    habitaciones,
    checkin: String(x.checkin),
    checkout: String(x.checkout),
    noches: Math.max(1, Math.round(Number(x.noches) || 1)),
    personas: Math.max(1, Math.round(Number(x.personas) || 1)),
    total,
    anticipo,
  };
}

/** «Jungla~2~2026-12-20~2026-12-22|Lirios 1~2~…» — cabe en los 500 caracteres de metadata. */
function habitacionesAMeta(habs: HabitacionLiga[]): string {
  return habs.map(h => `${h.nombre}~${h.personas}~${h.checkin}~${h.checkout}`).join('|');
}

export function habitacionesDeMeta(s: string): HabitacionLiga[] {
  return String(s || '').split('|').filter(Boolean).map(p => {
    const [nombre, personas, checkin, checkout] = p.split('~');
    return { nombre, personas: Number(personas) || 1, checkin, checkout };
  }).filter(h => h.nombre && isYmd(h.checkin) && isYmd(h.checkout));
}

/** Crea la liga del anticipo y, si el anticipo no es el total, la del total. */
export async function crearLigasPago(d: DatosLigas): Promise<{ anticipo: Liga; total: Liga | null }> {
  const s = stripe();
  const venceUnix = Math.floor(Date.now() / 1000) + HORAS_LIGA * 3600;
  const suites = [...new Set(d.habitaciones.map(h => h.nombre))].join(', ');
  const base = {
    origen: ORIGEN_WHATSAPP,
    folio: d.folio,
    cliente: d.cliente,
    email: d.email || '',
    telefono: d.telefono || '',
    checkin: d.checkin,
    checkout: d.checkout,
    noches: String(d.noches),
    personas: String(d.personas),
    total: String(d.total),
    anticipo: String(d.anticipo),
    habitaciones: habitacionesAMeta(d.habitaciones),
  };

  // Solo en LOCAL (probador): cobra un monto simbólico en vez del anticipo real. En
  // producción se ignora siempre.
  const montoPrueba = process.env.NODE_ENV !== 'production' ? Math.round(Number(process.env.PAGO_LIGA_MONTO_PRUEBA) || 0) : 0;

  const crear = async (tipo: 'anticipo' | 'total', montoReal: number): Promise<Liga> => {
    const monto = montoPrueba >= 10 ? montoPrueba + (tipo === 'total' ? 1 : 0) : montoReal;
    const metadata = { ...base, tipo, monto: String(monto), ...(montoPrueba >= 10 ? { prueba: '1' } : {}) };
    const titulo = `${montoPrueba >= 10 ? 'PRUEBA · ' : ''}${tipo === 'total' || montoReal >= d.total
      ? `Pago total · Folio ${d.folio}`
      : `Anticipo · Folio ${d.folio}`}`;
    const sesion = await s.checkout.sessions.create({
      mode: 'payment',
      locale: 'es',
      line_items: [{
        quantity: 1,
        price_data: {
          currency: 'mxn',
          unit_amount: monto * 100,
          product_data: {
            name: titulo,
            description: `Hotel Paraíso Encantado · ${suites} · ${d.checkin} a ${d.checkout}`.slice(0, 300),
          },
        },
      }],
      ...(d.email ? { customer_email: d.email } : {}),
      expires_at: venceUnix,
      metadata,
      payment_intent_data: { metadata, description: `${titulo} (WhatsApp)` },
      success_url: `${SITE}/pago-recibido?folio=${encodeURIComponent(d.folio)}`,
      cancel_url: `${SITE}/pago-recibido?folio=${encodeURIComponent(d.folio)}&cancelado=1`,
    }, { idempotencyKey: `wa-liga-${d.folio}-${tipo}-${monto}` });
    if (!sesion.url) throw new Error('Stripe no devolvió la liga');
    return { id: sesion.id, url: sesion.url, monto, venceEn: new Date(venceUnix * 1000).toISOString() };
  };

  const anticipo = await crear('anticipo', d.anticipo);
  const total = d.total > d.anticipo ? await crear('total', d.total) : null;
  return { anticipo, total };
}

/** Apaga ligas que ya no sirven (cotización reemplazada o pagada). Ignora las ya cerradas. */
export async function expirarLigas(ids: string[]): Promise<number> {
  const s = stripe();
  let n = 0;
  for (const id of ids.filter(i => /^cs_(live|test)_[A-Za-z0-9]+$/.test(i))) {
    try {
      const ses = await s.checkout.sessions.retrieve(id);
      if (ses.status === 'open') { await s.checkout.sessions.expire(id); n++; }
    } catch (e: any) {
      console.warn(`⚠️ expirarLigas ${id}:`, e.message);
    }
  }
  return n;
}

/**
 * Registra en la hoja el pago de una liga (idempotente). Lo usan la revisión del bot y el webhook.
 * Nunca registra si las suites ya no están libres.
 */
export async function registrarPagoWhatsApp(ses: Stripe.Checkout.Session): Promise<ResultadoPago> {
  const md = ses.metadata || {};
  const folio = String(md.folio || '');
  if (md.origen !== ORIGEN_WHATSAPP || !FOLIO_RE.test(folio)) return { estado: 'error', mensaje: 'sesión sin folio de WhatsApp' };
  if (ses.payment_status !== 'paid') return { estado: 'sin_pago' };

  const pi = typeof ses.payment_intent === 'string' ? ses.payment_intent : ses.payment_intent?.id || '';
  const montoPagado = Math.round((ses.amount_total || 0) / 100);
  const total = Math.round(Number(md.total) || montoPagado);
  const tipo: 'anticipo' | 'total' = md.tipo === 'total' || (md.prueba !== '1' && montoPagado >= total) ? 'total' : 'anticipo';

  // 1) ¿Ya se registró este mismo pago? (la revisión y el webhook pueden llegar los dos)
  const yaPorPago = await findConfirmationByPaymentIntent(pi);
  if (yaPorPago) {
    return { estado: 'registrado', folio, tipo, montoPagado, total, saldo: Math.max(0, total - montoPagado), paymentIntentId: pi, yaExistia: true, sesionPagada: ses.id };
  }
  // 2) ¿El folio ya tiene OTRO pago? (pagó anticipo y total, o transferencia ya confirmada)
  let previo: { paymentIntentId: string } | null;
  try {
    previo = await findBookingByFolio(folio);
  } catch (e: any) {
    return { estado: 'error', mensaje: `no se pudo leer Reservas: ${e.message}` };
  }
  if (previo) {
    return { estado: 'pago_duplicado', folio, montoPagado, paymentIntentId: pi, folioPrevio: previo.paymentIntentId || folio, sesionPagada: ses.id };
  }

  const habitaciones = habitacionesDeMeta(String(md.habitaciones || ''));
  if (!habitaciones.length) return { estado: 'error', mensaje: 'la sesión no trae habitaciones' };

  const r = await registrarReservaEnHoja({
    folio, cliente: md.cliente || '', telefono: md.telefono || '',
    email: md.email || ses.customer_details?.email || '',
    habitaciones, checkin: md.checkin, checkout: md.checkout,
    noches: Number(md.noches) || 0, personas: Number(md.personas) || 0,
    total, pagado: montoPagado, referencia: pi,
    nota: `${md.prueba === '1' ? 'PRUEBA DEL PROBADOR — borrar. ' : ''}Reserva por WhatsApp (Camila). Pagó ${pesos(montoPagado)} con liga de Stripe (${tipo}).`,
  });
  if (r.estado === 'conflicto') return { estado: 'conflicto', folio, tipo, montoPagado, ocupadas: r.ocupadas, paymentIntentId: pi, sesionPagada: ses.id };
  if (r.estado === 'error') return r;
  return { estado: 'registrado', folio, tipo, montoPagado, total, saldo: Math.max(0, total - montoPagado), paymentIntentId: pi, yaExistia: r.estado === 'ya_existia', sesionPagada: ses.id };
}

export type DatosReserva = {
  folio: string; cliente: string; telefono?: string; email?: string;
  habitaciones: HabitacionLiga[]; checkin: string; checkout: string;
  noches?: number; personas?: number; total: number; pagado: number;
  /** Va en la columna M (la del payment_intent): única por reserva. */
  referencia: string;
  nota: string;
};

/**
 * Registra una reserva de WhatsApp en la hoja (Reservas + noches bloqueadas + apartado
 * suelto). La usan el pago con liga, el /recibido de Mario y la confirmación que Camila
 * detecta en la plática. Idempotente por folio. NUNCA registra si una suite ya no está libre.
 */
export async function registrarReservaEnHoja(d: DatosReserva): Promise<
  { estado: 'registrado' } | { estado: 'ya_existia' } | { estado: 'conflicto'; ocupadas: string[] } | { estado: 'error'; mensaje: string }
> {
  if (!FOLIO_RE.test(d.folio)) return { estado: 'error', mensaje: 'folio inválido' };
  if (!d.habitaciones.length) return { estado: 'error', mensaje: 'sin habitaciones' };
  try {
    if (await findBookingByFolio(d.folio)) return { estado: 'ya_existia' };
  } catch (e: any) {
    return { estado: 'error', mensaje: `no se pudo leer Reservas: ${e.message}` };
  }

  // Las suites siguen libres (sin contar el apartado propio de esta cotización).
  const tramos = new Map<string, { checkin: string; checkout: string; nombres: string[] }>();
  for (const h of d.habitaciones) {
    const k = `${h.checkin}|${h.checkout}`;
    if (!tramos.has(k)) tramos.set(k, { checkin: h.checkin, checkout: h.checkout, nombres: [] });
    tramos.get(k)!.nombres.push(h.nombre);
  }
  const ocupadas: string[] = [];
  for (const t of tramos.values()) {
    const r = await checkAvailability(t.checkin, t.checkout, t.nombres, `wa-${d.folio}`);
    if (r.degraded) return { estado: 'error', mensaje: 'no se pudo verificar disponibilidad' };
    if (!r.available) ocupadas.push(...(r.unavailableRooms || []));
  }
  if (ocupadas.length) return { estado: 'conflicto', ocupadas };

  const personas = Math.max(1, Number(d.personas) || d.habitaciones.reduce((s, h) => s + h.personas, 0));
  const saldo = Math.max(0, d.total - d.pagado);
  const guardado = await addBookingToSheet({
    confirmation_number: d.folio,
    customer_name: d.cliente,
    customer_phone: d.telefono || 'N/A',
    email: d.email || '',
    total: d.total,
    anticipo: d.pagado,
    payment_intent_id: d.referencia,
    booking_details: {
      checkin: d.checkin, checkout: d.checkout,
      nights: Number(d.noches) || undefined,
      guests: personas, adults: personas, minors: 0, children: 0,
      notes: `${d.nota}${saldo > 0 ? ` Saldo al llegar ${pesos(saldo)}.` : ' Pagada completa.'}`,
    },
    rooms: d.habitaciones.map(h => ({ name: h.nombre, guestCount: h.personas })),
    how_did_you_hear: 'WhatsApp',
    created_at: new Date().toISOString(),
  });
  if (!guardado) return { estado: 'error', mensaje: 'no se pudo guardar en Reservas' };

  for (const t of tramos.values()) await blockDates(t.checkin, t.checkout, t.nombres);
  await removeTemporaryBlock(`wa-${d.folio}`).catch(() => {});
  return { estado: 'registrado' };
}

/**
 * Revisa las ligas de una cotización. Si alguna está pagada la registra y apaga las demás.
 * Una a la vez por folio dentro del proceso (la revisión del bot y el webhook pueden coincidir).
 */
const enCurso = new Map<string, Promise<ResultadoPago>>();
export function revisarLigas(folio: string, ids: string[]): Promise<ResultadoPago> {
  const previo = enCurso.get(folio);
  if (previo) return previo;
  const p = (async (): Promise<ResultadoPago> => {
    const s = stripe();
    const validos = ids.filter(i => /^cs_(live|test)_[A-Za-z0-9]+$/.test(i)).slice(0, 4);
    for (const id of validos) {
      const ses = await s.checkout.sessions.retrieve(id);
      if (ses.metadata?.folio !== folio) continue; // nunca registrar la liga de otro folio
      if (ses.payment_status === 'paid') {
        const r = await registrarPagoWhatsApp(ses);
        if (r.estado !== 'error') await expirarLigas(validos.filter(x => x !== id));
        return r;
      }
    }
    return { estado: 'sin_pago' };
  })().finally(() => enCurso.delete(folio));
  enCurso.set(folio, p);
  return p;
}
