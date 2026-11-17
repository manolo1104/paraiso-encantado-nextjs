/**
 * aviso-reserva.ts — el resumen de una reserva web para los DUEÑOS (correo) y para el
 * grupo Control Hotel (WhatsApp, vía el bot). Pedido de Manolo, 16 nov 2026: «que venga
 * resumido todo lo que debemos saber rápido: cuánto pagó, cuánto cada noche, noches,
 * habitación, personas y extras».
 *
 * Lógica PURA (sin red ni hoja): todo sale de la metadata del PaymentIntent, que pone el
 * SERVIDOR en create-payment-intent. El precio de cada noche se recalcula con los factores
 * de precio dinámico que estaban vigentes al cobrar (`metadata.factores`); si un pago viejo
 * no los trae, quien llama pasa los vigentes y el aviso lo dice.
 *
 * Si la suma del desglose no da lo que se cobró, el aviso lo marca («revisar en Stripe»)
 * en lugar de mostrar números que no cuadran.
 *
 * WhatsApp: el bot (agentes/whatsapp-agent/web-booking-notify.js) imprime TAL CUAL el texto
 * de cada habitación (`rooms[].name`) y de cada extra (`extras[]`); por eso el desglose
 * viaja ahí y no hace falta redesplegar a Camila.
 */
import {
  BOOKING_ROOMS, PCT_CUMPLE, esCodigoCumple, getRoomNightPrice,
  type BookingRoom, type FactoresPorFecha,
} from '@/lib/booking';
import { rangoDeFechas } from '@/lib/precios';
import type { WebBookingNotification } from '@/lib/notify-bot';

const DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

/** «mar 9 feb» (o «mar 9 feb 2027» con año). */
export function fechaCorta(fecha: string, conAnio = false): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(fecha || '');
  if (!m) return fecha || '—';
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return `${DIAS[d.getUTCDay()]} ${d.getUTCDate()} ${MESES[d.getUTCMonth()]}${conAnio ? ` ${m[1]}` : ''}`;
}

/** «$1,700» (sin «MXN»: el aviso es para leerse rápido). Negativos con «−». */
export function pesos(n: number): string {
  const r = Math.round(Number(n) || 0);
  return `${r < 0 ? '−' : ''}$${Math.abs(r).toLocaleString('es-MX')}`;
}

/** Metadata del PaymentIntent (todo texto). */
export type MetaPago = Record<string, string | undefined>;

export interface DatosHuesped {
  folio: string;
  nombre?: string;
  telefono?: string;
  email?: string;
  notas?: string;
  comoNosConocio?: string;
  paymentIntentId?: string;
}

export interface NocheDesglose { fecha: string; precio: number }
export interface HabitacionDesglose {
  nombre: string;
  personas: number;
  noches: NocheDesglose[];
  subtotal: number;
  /** false si el nombre no está en BOOKING_ROOMS (no se puede saber el precio por noche). */
  encontrada: boolean;
}
export interface ExtraDesglose { nombre: string; detalle: string; total: number }

export interface Desglose {
  huesped: DatosHuesped;
  checkin: string;
  checkout: string;
  noches: number;
  adultos: number;
  menores: number;
  habitaciones: HabitacionDesglose[];
  subtotalHabitaciones: number;
  descuento: { codigo: string; monto: number; pct: number | null } | null;
  extras: ExtraDesglose[];
  total: number;
  pagado: number;
  saldo: number;
  esAnticipo: boolean;
  /** Pesos que movió el precio dinámico frente al de lista (negativo = cobró menos). */
  deltaDinamico: number;
  /** Avisos para los dueños (desglose que no cuadra, factores que no venían en el pago…). */
  avisos: string[];
}

const num = (v: string | undefined) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

/** «2027-02-09:0.85;2027-02-10:0.85» → mapa. Las noches que no aparecen valen 1. */
export function factoresDeMeta(texto: string | undefined): FactoresPorFecha {
  const out: FactoresPorFecha = {};
  for (const par of String(texto || '').split(';')) {
    const i = par.lastIndexOf(':');
    if (i <= 0) continue;
    const f = Number(par.slice(i + 1));
    if (/^\d{4}-\d{2}-\d{2}$/.test(par.slice(0, i)) && Number.isFinite(f) && f > 0) out[par.slice(0, i)] = f;
  }
  return out;
}

/** El mapa compacto que se guarda en la metadata (tope de Stripe: 500 caracteres por valor). */
export function factoresParaMeta(factores: FactoresPorFecha): string {
  const t = Object.entries(factores).map(([f, v]) => `${f}:${v}`).join(';');
  return t.length <= 490 ? t : '';
}

function buscarHabitacion(nombre: string): BookingRoom | undefined {
  const n = nombre.trim().toLowerCase();
  return BOOKING_ROOMS.find(r => r.name.toLowerCase() === n);
}

function pctDelCodigo(codigo: string): number | null {
  if (esCodigoCumple(codigo)) return PCT_CUMPLE;
  if (codigo === 'REGRESA10' || codigo === 'XILITLA2026PE') return 10;
  return null; // XILITLA50 / XILITLA3MX son sobre la 3.ª noche, no un porcentaje
}

/**
 * Arma el desglose a partir de la metadata del pago.
 * `factoresRespaldo`: los vigentes, solo para pagos que no guardaron los suyos.
 */
export function desgloseReserva(meta: MetaPago, huesped: DatosHuesped, factoresRespaldo?: FactoresPorFecha): Desglose {
  const avisos: string[] = [];
  const checkin = meta.checkin || '';
  const checkout = meta.checkout || '';
  const fechas = checkin && checkout ? rangoDeFechas(checkin, checkout) : [];
  const noches = num(meta.nights) || fechas.length;

  let factores: FactoresPorFecha;
  if (meta.factores !== undefined) {
    factores = factoresDeMeta(meta.factores);
  } else {
    factores = factoresRespaldo || {};
    avisos.push('El precio por noche se calculó con los precios de hoy (este pago no guardó los del momento).');
  }

  const habitaciones: HabitacionDesglose[] = String(meta.rooms || '')
    .split('|').map(s => s.trim()).filter(Boolean)
    .map(item => {
      const i = item.lastIndexOf(':');
      const nombre = (i > 0 ? item.slice(0, i) : item).trim();
      const personas = i > 0 ? Math.max(1, Number(item.slice(i + 1)) || 1) : 1;
      const room = buscarHabitacion(nombre);
      const nochesHab = room
        ? fechas.map(fecha => ({ fecha, precio: getRoomNightPrice(room, personas, fecha, factores) }))
        : [];
      return {
        nombre, personas, noches: nochesHab,
        subtotal: nochesHab.reduce((s, x) => s + x.precio, 0),
        encontrada: Boolean(room),
      };
    });
  if (habitaciones.some(h => !h.encontrada)) {
    avisos.push('Una habitación no se reconoció: su precio por noche no aparece.');
  }
  const subtotalHabitaciones = habitaciones.reduce((s, h) => s + h.subtotal, 0);

  const montoDescuento = Math.round(num(meta.promoDiscount));
  const codigo = (meta.promoCode || '').trim();
  const descuento = codigo && montoDescuento > 0 ? { codigo, monto: montoDescuento, pct: pctDelCodigo(codigo) } : null;

  const extras: ExtraDesglose[] = [];
  const desayunoTotal = num(meta.desayunoTotal);
  if (desayunoTotal > 0) {
    const personas = num(meta.desayunoPersonas);
    const precio = num(meta.desayunoPrecio);
    extras.push({
      nombre: 'Desayuno',
      detalle: `${personas} persona${personas === 1 ? '' : 's'} × ${noches} noche${noches === 1 ? '' : 's'}${precio ? ` × ${pesos(precio)}` : ''}`,
      total: desayunoTotal,
    });
  }
  const lateTotal = num(meta.lateCheckoutTotal);
  if (lateTotal > 0) {
    const habs = num(meta.lateCheckoutHabitaciones);
    const precio = num(meta.lateCheckoutPrecio);
    extras.push({ nombre: 'Late check-out 2 PM', detalle: `${habs} hab.${precio ? ` × ${pesos(precio)}` : ''}`, total: lateTotal });
  }
  const flexible = num(meta.cancelacionFlexible);
  if (flexible > 0) extras.push({ nombre: 'Cancelación flexible', detalle: '10%', total: flexible });

  const total = Math.round(num(meta.stayTotal));
  const pagado = Math.round(num(meta.depositPaid));
  const saldo = Math.max(0, Math.round(num(meta.pending)));
  const esAnticipo = meta.isDeposit === 'true';

  // ¿Cuadra? Habitaciones − descuento + extras debe dar exactamente lo cobrado.
  const calculado = subtotalHabitaciones - (descuento?.monto || 0) + extras.reduce((s, e) => s + e.total, 0);
  if (habitaciones.length && habitaciones.every(h => h.encontrada) && Math.abs(calculado - total) >= 1) {
    avisos.push(`⚠️ El desglose por noche no cuadra con lo cobrado (diferencia ${pesos(total - calculado)}): revisar en Stripe.`);
  }

  return {
    huesped, checkin, checkout, noches,
    adultos: num(meta.adults), menores: num(meta.children),
    habitaciones, subtotalHabitaciones, descuento, extras,
    total, pagado, saldo, esAnticipo,
    deltaDinamico: Math.round(num(meta.dynamicPriceDelta)),
    avisos,
  };
}

// ── Textos ───────────────────────────────────────────────────

function personasTexto(adultos: number, menores: number): string {
  const a = `${adultos} adulto${adultos === 1 ? '' : 's'}`;
  return menores > 0 ? `${a} · ${menores} menor${menores === 1 ? '' : 'es'}` : a;
}

function rangoCorto(checkin: string, checkout: string): string {
  const a = fechaCorta(checkin).split(' '); // [día, n, mes]
  const b = fechaCorta(checkout).split(' ');
  if (a.length < 3 || b.length < 3) return `${checkin}→${checkout}`;
  return a[2] === b[2] ? `${a[1]}→${b[1]} ${b[2]}` : `${a[1]} ${a[2]}→${b[1]} ${b[2]}`;
}

function etiquetaDescuento(d: NonNullable<Desglose['descuento']>): string {
  return `Código ${d.codigo}${d.pct ? ` (${d.pct}%)` : ''}`;
}

export function avisoDuenosAsunto(d: Desglose): string {
  const primera = (d.habitaciones[0]?.nombre || 'Reserva').replace(/^Suite\s+/i, '');
  const mas = d.habitaciones.length > 1 ? ` +${d.habitaciones.length - 1}` : '';
  return `🛎️ Reserva ${d.huesped.folio} · ${primera}${mas} · ${rangoCorto(d.checkin, d.checkout)} · pagó ${pesos(d.pagado)} de ${pesos(d.total)}`;
}

/** Líneas del encabezado, iguales en el texto y en el HTML. */
function lineaPago(d: Desglose): string {
  return `PAGÓ HOY: ${pesos(d.pagado)} (${d.esAnticipo ? 'anticipo 50%' : 'pago completo'})` +
    (d.saldo > 0 ? `  ·  FALTA AL LLEGAR: ${pesos(d.saldo)}` : '') +
    `  ·  TOTAL: ${pesos(d.total)}`;
}

function lineaEstancia(d: Desglose): string {
  return `${fechaCorta(d.checkin)} → ${fechaCorta(d.checkout)} · ${d.noches} noche${d.noches === 1 ? '' : 's'} · ${personasTexto(d.adultos, d.menores)}`;
}

function telefonoWa(tel: string | undefined): string | null {
  const dig = String(tel || '').replace(/\D/g, '');
  if (dig.length < 10) return null;
  return `https://wa.me/${dig.length === 10 ? `52${dig}` : dig}`;
}

const stripeUrl = (pi?: string) => (pi && pi.startsWith('pi_') ? `https://dashboard.stripe.com/payments/${pi}` : null);

export function avisoDuenosTexto(d: Desglose): string {
  const l: string[] = [lineaPago(d), lineaEstancia(d), ''];
  for (const h of d.habitaciones) {
    l.push(`${h.nombre} (${h.personas} persona${h.personas === 1 ? '' : 's'})`);
    for (const n of h.noches) l.push(`  ${fechaCorta(n.fecha)}: ${pesos(n.precio)}`);
    if (h.encontrada) l.push(`  Habitación: ${pesos(h.subtotal)}`);
  }
  if (d.descuento) l.push(`${etiquetaDescuento(d.descuento)}: ${pesos(-d.descuento.monto)}`);
  for (const e of d.extras) l.push(`${e.nombre}: ${e.detalle} = ${pesos(e.total)}`);
  l.push(`TOTAL: ${pesos(d.total)}`);
  if (d.deltaDinamico !== 0 && d.subtotalHabitaciones > 0) {
    l.push(`(Precio de lista ${pesos(d.subtotalHabitaciones - d.deltaDinamico)} · precio dinámico ${d.deltaDinamico > 0 ? '+' : ''}${pesos(d.deltaDinamico)})`);
  }
  if (d.avisos.length) l.push('', ...d.avisos);
  const h = d.huesped;
  l.push('', `Cliente: ${h.nombre || '—'} · ${h.telefono || 'sin teléfono'} · ${h.email || 'sin correo'}`);
  if (h.notas) l.push(`Peticiones: ${h.notas}`);
  if (h.comoNosConocio) l.push(`Nos conoció por: ${h.comoNosConocio}`);
  l.push(`Folio ${h.folio}${stripeUrl(h.paymentIntentId) ? ` · Stripe: ${stripeUrl(h.paymentIntentId)}` : ''}`);
  return l.join('\n');
}

function esc(s: string): string {
  return String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] as string));
}

export function avisoDuenosHtml(d: Desglose): string {
  const fila = (izq: string, der: string, estilo = '') =>
    `<tr><td style="padding:3px 12px 3px 0;${estilo}">${izq}</td><td style="padding:3px 0;text-align:right;white-space:nowrap;${estilo}">${der}</td></tr>`;
  const filas: string[] = [];
  for (const h of d.habitaciones) {
    filas.push(fila(`<strong>${esc(h.nombre)}</strong> (${h.personas} persona${h.personas === 1 ? '' : 's'})`, '', 'padding-top:10px;'));
    for (const n of h.noches) filas.push(fila(`&nbsp;&nbsp;${fechaCorta(n.fecha)}`, pesos(n.precio)));
    if (h.encontrada) filas.push(fila('&nbsp;&nbsp;Habitación', `<strong>${pesos(h.subtotal)}</strong>`));
  }
  if (d.descuento) filas.push(fila(esc(etiquetaDescuento(d.descuento)), pesos(-d.descuento.monto), 'color:#2d7a34;padding-top:8px;'));
  for (const e of d.extras) filas.push(fila(`${esc(e.nombre)}: ${esc(e.detalle)}`, pesos(e.total)));
  filas.push(fila('<strong>TOTAL</strong>', `<strong>${pesos(d.total)}</strong>`, 'border-top:1px solid #ccc;padding-top:6px;'));

  const h = d.huesped;
  const wa = telefonoWa(h.telefono);
  const stripe = stripeUrl(h.paymentIntentId);
  const lista = d.deltaDinamico !== 0 && d.subtotalHabitaciones > 0
    ? `<p style="margin:6px 0 0;font-size:12px;color:#777;">Precio de lista ${pesos(d.subtotalHabitaciones - d.deltaDinamico)} · precio dinámico ${d.deltaDinamico > 0 ? '+' : ''}${pesos(d.deltaDinamico)}</p>`
    : '';
  const avisos = d.avisos.length
    ? `<p style="margin:12px 0 0;padding:8px 10px;background:#fff4e5;border:1px solid #f0c27a;font-size:13px;">${d.avisos.map(esc).join('<br>')}</p>`
    : '';
  return `<!DOCTYPE html>
<html lang="es"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(avisoDuenosAsunto(d))}</title></head>
<body style="margin:0;padding:0;">
<div style="max-width:560px;margin:0 auto;padding:18px 16px;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5;color:#222222;">
<p style="margin:0 0 4px;font-size:20px;"><strong>Pagó hoy ${pesos(d.pagado)}</strong> <span style="font-size:14px;color:#555;">(${d.esAnticipo ? 'anticipo 50%' : 'pago completo'})</span></p>
<p style="margin:0 0 4px;">${d.saldo > 0 ? `Falta al llegar: <strong>${pesos(d.saldo)}</strong> · ` : ''}Total: <strong>${pesos(d.total)}</strong></p>
<p style="margin:0 0 10px;color:#444;">${esc(lineaEstancia(d))}</p>
<table role="presentation" cellspacing="0" cellpadding="0" border="0" style="width:100%;border-collapse:collapse;font-size:14px;">${filas.join('')}</table>
${lista}${avisos}
<p style="margin:16px 0 0;font-size:14px;"><strong>${esc(h.nombre || '—')}</strong><br>
${wa ? `<a href="${wa}" style="color:#1a5fb4;">${esc(h.telefono || '')}</a> (WhatsApp)` : esc(h.telefono || 'sin teléfono')} · ${h.email ? `<a href="mailto:${esc(h.email)}" style="color:#1a5fb4;">${esc(h.email)}</a>` : 'sin correo'}</p>
${h.notas ? `<p style="margin:6px 0 0;font-size:14px;">Peticiones: ${esc(h.notas)}</p>` : ''}
${h.comoNosConocio ? `<p style="margin:6px 0 0;font-size:14px;">Nos conoció por: ${esc(h.comoNosConocio)}</p>` : ''}
<p style="margin:12px 0 0;font-size:12px;color:#777;">Folio ${esc(h.folio)}${stripe ? ` · <a href="${stripe}" style="color:#777;">ver el pago en Stripe</a>` : ''}</p>
</div></body></html>`;
}

/**
 * El aviso para el grupo de WhatsApp, en el formato que el bot ya espera. El desglose va
 * dentro de `rooms[].name` (varias líneas) y `extras[]`; `guestCount: 0` evita que el bot
 * agregue «(N personas)» al final del bloque.
 */
export function avisoParaBot(d: Desglose): WebBookingNotification {
  const rooms = d.habitaciones.map(h => ({
    name: [
      `${h.nombre} — ${h.personas} persona${h.personas === 1 ? '' : 's'}`,
      ...h.noches.map(n => `   ${fechaCorta(n.fecha)}: ${pesos(n.precio)}`),
      ...(h.encontrada && h.noches.length > 1 ? [`   Subtotal: ${pesos(h.subtotal)}`] : []),
    ].join('\n'),
    guestCount: 0,
  }));
  const extras = [
    ...(d.descuento ? [`🎁 ${etiquetaDescuento(d.descuento)}: ${pesos(-d.descuento.monto)}`] : []),
    ...d.extras.map(e => `${e.nombre}: ${e.detalle} = ${pesos(e.total)}`),
    ...d.avisos,
  ];
  return {
    confirmationNumber: d.huesped.folio,
    customerName: d.huesped.nombre,
    customerPhone: d.huesped.telefono || '',
    email: d.huesped.email,
    checkin: fechaCorta(d.checkin, true),
    checkout: fechaCorta(d.checkout, true),
    nights: d.noches,
    guests: personasTexto(d.adultos, d.menores),
    rooms,
    extras,
    total: d.total,
    amountPaid: d.pagado,
    pending: d.saldo,
    isDeposit: d.esAnticipo,
    paymentIntentId: d.huesped.paymentIntentId,
  };
}

/** A quién le llega el aviso. Se cambia sin desplegar con DUENOS_EMAIL_TO (coma). */
export function destinatariosDuenos(): string[] {
  const lista = process.env.DUENOS_EMAIL_TO ||
    [process.env.ADMIN_EMAIL || '', 'marioarturocovarrubias@hotmail.com'].filter(Boolean).join(',');
  return Array.from(new Set(lista.split(',').map(s => s.trim().toLowerCase()).filter(s => s.includes('@'))));
}
