/**
 * confirmacion-wa.js
 * Camila v2, etapas 6 y 7: el pago con liga confirma la reserva sola y la confirmación
 * no deja dudas (texto + PDF + correo). Lo usan la revisión de pagos con liga y
 * /confirmar (transferencia), así las dos confirmaciones dicen lo mismo.
 *
 * Quien llama inyecta cómo mandar (WhatsApp real o el probador): este módulo no conoce
 * el cliente de WhatsApp.
 */

import { getPending, getByFolio, confirmPayment, updateReservation, markPaymentProofReceived } from './reservations.js';
import { formatMXN, formatDateLongEs, plural } from './format-mx.js';
import { htmlConfirmacion, renderPdf } from './documentos.js';
import { revisarPago, expirarLigas, enviarCorreo, linkIds, htmlDocumentoPanel, registrarReserva } from './pagos-wa.js';
import { parseRecibido, pendientesDeConfirmar, resolverFolio, textoLista } from './recibido.js';
import { reservationAmounts } from './conversation-flow.js';

const MAPA = 'https://maps.app.goo.gl/uZLvdvuZNQNZP9mF9';

// ── Guía de bienvenida (PDF de 2 páginas: WiFi, horarios, mapa y tours) ──
// La misma que adjuntan los correos del sitio (public/guia-bienvenida.pdf). El bot se
// despliega solo con su carpeta, así que la baja de la página una vez y la guarda en
// memoria; en local (probador) la lee del repo si la página no responde.
const GUIA_URL = process.env.GUIA_BIENVENIDA_URL || 'https://www.paraisoencantado.com/guia-bienvenida.pdf';
const GUIA_NOMBRE = 'Guia de Bienvenida - Paraiso Encantado.pdf';
let guiaCache = null;

export async function guiaBienvenida() {
  if (guiaCache) return guiaCache;
  let buf = null;
  try {
    const res = await fetch(GUIA_URL, { signal: AbortSignal.timeout(20000) });
    const ct = res.headers.get('content-type') || '';
    if (res.ok && /pdf/i.test(ct)) buf = Buffer.from(await res.arrayBuffer());
  } catch { /* se intenta el archivo local */ }
  if (!buf) {
    try {
      const { readFile } = await import('node:fs/promises');
      buf = await readFile(new URL('../../public/guia-bienvenida.pdf', import.meta.url));
    } catch { /* sin guía */ }
  }
  if (!buf || buf.length < 1000) {
    console.warn('⚠️ No se pudo cargar la guía de bienvenida');
    return null;
  }
  guiaCache = { filename: GUIA_NOMBRE, mimetype: 'application/pdf', data: buf.toString('base64'), caption: 'Tu guía de bienvenida 🌿 WiFi, horarios, mapa y tours' };
  return guiaCache;
}
// Las ligas viven 23 h; se revisan un poco más por si el pago entró justo al final.
const VENTANA_REVISION_MS = 26 * 60 * 60 * 1000;

// wa.me solo con un número completo (10+ dígitos); un @lid o un chat de prueba no lo es.
const waLink = (r) => (String(r?.waNumber || '').replace(/\D/g, '').length >= 10 ? ` · wa.me/${String(r.waNumber).replace(/\D/g, '')}` : '');
const roomsOf = (r) => (Array.isArray(r?.rooms) && r.rooms.length ? r.rooms : (r?.room ? [r.room] : []));

/** El mensaje que el equipo ya usa y funciona (estructura de oro, etapa 7). */
export function textoConfirmacion(record, { pagado, saldo, metodo }) {
  const nombre = String(record.guestName || record.userName || '').split(' ')[0];
  const suites = roomsOf(record).map(r => `${r.name}${r.guests ? ` (${plural(r.guests, 'persona')})` : ''}`).join(', ');
  const personas = Number(record.guests) || roomsOf(record).reduce((s, r) => s + Number(r.guests || 0), 0);
  return [
    `✅ *¡${nombre ? `${nombre}, tu` : 'Tu'} reserva está confirmada!* 🌿`,
    '',
    `Recibimos *${formatMXN(pagado)}*${saldo > 0 ? ' de anticipo' : ''} por ${metodo} de tu reserva:`,
    `🧾 Folio *${record.folio}*`,
    `🏡 ${suites}`,
    `📅 ${formatDateLongEs(record.checkin)} → ${formatDateLongEs(record.checkout)} · ${plural(personas, 'persona')}`,
    saldo > 0 ? `💰 *Pendiente al llegar: ${formatMXN(saldo)}*` : '💰 *Pagada completa* — no queda saldo pendiente',
    '',
    '🕒 Entrada desde las *3:00 p.m.* · salida hasta las *11:45 a.m.*',
    '🏊 Alberca de 9:00 a 21:00 h · 🍽️ Restaurante El Papán Huasteco de 8:00 a 20:00 h (alimentos no incluidos)',
    `📍 Ubicación: ${MAPA}`,
    '',
    record.guestEmail
      ? `Aquí abajo te mando tu confirmación en PDF (también a *${record.guestEmail}*) y la *guía de bienvenida* con el WiFi, horarios y mapa. ¡Te esperamos! ✨`
      : 'Aquí abajo te mando tu confirmación en PDF y la *guía de bienvenida* con el WiFi, horarios y mapa. ¡Te esperamos! ✨'
  ].join('\n');
}

/** PDF + correo de la confirmación. Devuelve el adjunto para WhatsApp (o null si falló el PDF). */
export async function documentosConfirmacion(record, pago) {
  const vista = {
    folio: record.folio,
    guestName: record.guestName || record.userName,
    checkin: record.checkin,
    checkout: record.checkout,
    nights: record.nights,
    guests: Number(record.guests) || roomsOf(record).reduce((s, r) => s + Number(r.guests || 0), 0),
    rooms: roomsOf(record),
    totalPrice: Number(record.totalPrice) || 0
  };
  let pdf = null;
  try {
    // Mismo diseño que la confirmación del panel; si la página no responde, el PDF sencillo.
    const htmlPanel = await htmlDocumentoPanel({
      tipo: 'confirmacion', folio: record.folio, cliente: vista.guestName || '',
      suites: vista.rooms.map(r => r.backendName || r.name),
      checkin: record.checkin, checkout: record.checkout,
      noches: Number(record.nights) || 0, huespedes: vista.guests,
      total: vista.totalPrice, anticipo: pago.pagado,
      pago: { metodo: pago.metodo }
    });
    pdf = await renderPdf(htmlPanel || htmlConfirmacion(vista, pago));
  } catch (err) {
    console.warn(`⚠️ PDF de confirmación ${record.folio}:`, err.message);
  }
  let correo = false;
  if (record.guestEmail) {
    correo = await enviarCorreo({
      tipo: 'confirmacion',
      para: record.guestEmail,
      folio: record.folio,
      nombre: vista.guestName || '',
      checkin: record.checkin,
      checkout: record.checkout,
      noches: Number(record.nights) || 0,
      personas: vista.guests,
      habitaciones: vista.rooms.map(r => ({ nombre: r.name, personas: Number(r.guests) || 1, importe: Number(r.price) || 0 })),
      total: vista.totalPrice,
      pagado: pago.pagado,
      metodo: pago.metodo,
      paymentIntentId: record.paymentIntentId || '',
      pdfBase64: pdf ? pdf.toString('base64') : undefined,
      pdfNombre: `Confirmacion-${record.folio}.pdf`
    });
  }
  const adjunto = pdf ? { filename: `Confirmacion-${record.folio}.pdf`, mimetype: 'application/pdf', data: pdf.toString('base64'), caption: `Confirmación ${record.folio}` } : null;
  // Por WhatsApp: la confirmación y DESPUÉS la guía de bienvenida (pedido de Manolo, 1 dic 2026).
  const guia = await guiaBienvenida();
  return { adjunto, adjuntos: [adjunto, guia].filter(Boolean), correo };
}

/**
 * Revisa las cotizaciones con liga de Stripe. Por cada pago nuevo:
 * - registrado → folio RESERVADO, mensaje + PDF al cliente, correo y aviso al equipo;
 * - conflicto (la suite ya no estaba) → al cliente «tu pago llegó, el equipo te escribe»,
 *   aviso URGENTE al equipo, NO se confirma;
 * - pago duplicado → al cliente lo mismo, aviso urgente (reembolso).
 * @param {{ enviarCliente: (userId:string, msg:{text:string, attachments?:object[]}) => Promise<void>,
 *           avisarEquipo: (text:string) => Promise<void>, now?: number }} io
 */
let revisando = false;
export async function revisarPagosConLiga(io) {
  if (revisando) return [];
  revisando = true;
  const hechos = [];
  try {
    const now = io.now ?? Date.now();
    const candidatos = getPending().filter(r =>
      linkIds(r).length && !r.paymentCheck && now - (new Date(r.createdAt).getTime() || 0) < VENTANA_REVISION_MS);
    for (const rec of candidatos) {
      const r = await revisarPago(rec);
      if (!r || r.estado === 'sin_pago' || r.estado === 'error') continue;
      // Re-leer: /confirmar o un reemplazo pudieron cambiarlo mientras se consultaba.
      const actual = getByFolio(rec.folio);
      if (!actual || actual.status !== 'PENDIENTE_PAGO' || actual.paymentCheck) continue;
      hechos.push(await aplicarResultado(actual, r, io));
    }
  } finally {
    revisando = false;
  }
  return hechos;
}

async function aplicarResultado(rec, r, io) {
  const quien = `${rec.guestName || rec.userName || 'Cliente'}${waLink(rec)}`;
  if (r.estado === 'registrado') {
    const pagado = Number(r.montoPagado) || 0;
    const saldo = Math.max(0, Number(r.saldo) || 0);
    confirmPayment(rec.folio);
    updateReservation(rec.folio, {
      paymentCheck: 'pagado_stripe', paidVia: 'stripe', amountPaid: pagado, saldo,
      depositAmount: pagado, paymentIntentId: r.paymentIntentId, paidAt: new Date().toISOString()
    });
    const record = getByFolio(rec.folio);
    const pago = { pagado, saldo, metodo: 'tarjeta' };
    const { adjuntos, correo } = await documentosConfirmacion(record, pago);
    await io.enviarCliente(record.userId, {
      text: textoConfirmacion(record, pago),
      attachments: adjuntos
    });
    await io.avisarEquipo(
      `💳✅ *Reserva pagada con tarjeta (liga de Stripe)*\n\n🧾 ${record.folio} · ${quien}\n` +
      `🏡 ${roomsOf(record).map(x => x.name).join(', ')}\n📅 ${formatDateLongEs(record.checkin)} → ${formatDateLongEs(record.checkout)}\n` +
      `💰 Pagó ${formatMXN(pagado)} · pendiente ${formatMXN(saldo)} al llegar\n` +
      `Ya está en Reservas y las noches quedaron bloqueadas. Camila ya le mandó la confirmación${correo ? ' (también por correo)' : ''}. No hay que hacer nada.`
    );
    return { folio: rec.folio, estado: 'registrado' };
  }

  // Conflicto o pago duplicado: el pago SÍ llegó, la reserva NO se confirma sola.
  markPaymentProofReceived({ folio: rec.folio });
  updateReservation(rec.folio, { paymentCheck: r.estado, paymentIntentId: r.paymentIntentId, amountPaid: r.montoPagado });
  await io.enviarCliente(rec.userId, {
    text: `💳 Recibimos tu pago de *${formatMXN(r.montoPagado)}* (folio *${rec.folio}*). ` +
      (r.estado === 'conflicto'
        ? 'Mientras pagabas, una de las suites se ocupó. 🙏 Nuestro equipo ya está viendo la mejor opción para ti (otra suite igual o el reembolso completo) y te escribe por aquí en breve.'
        : 'Vemos que ya tenías un pago registrado en este folio. 🙏 Nuestro equipo lo revisa y, si se cobró de más, te lo devuelve. Te escribimos por aquí en breve.')
  });
  await io.avisarEquipo(
    `🚨 *URGENTE — pago con liga SIN confirmar*\n\n🧾 ${rec.folio} · ${quien}\n💰 Pagó ${formatMXN(r.montoPagado)} con tarjeta (Stripe ${r.paymentIntentId})\n` +
    (r.estado === 'conflicto'
      ? `❌ Suite ocupada al momento del pago: ${(r.ocupadas || []).join(', ')}.\nOfrecer otra suite o reembolsar desde Stripe. La reserva NO se registró.`
      : `⚠️ El folio ya tenía otro pago registrado (${r.folioPrevio}). Revisar y reembolsar el sobrante desde Stripe.`)
  );
  return { folio: rec.folio, estado: r.estado };
}

/** Cotización reemplazada o pagada por transferencia: sus ligas se apagan. */
export async function apagarLigasDe(folio) {
  const rec = getByFolio(folio);
  if (rec && linkIds(rec).length) await expirarLigas(rec);
}

export { reservationAmounts };

// ── Confirmación de transferencia / OXXO (Mario con /recibido, /confirmar o el equipo en el chat) ──

/**
 * Registra la reserva en el panel (Reservas + noches bloqueadas), la marca RESERVADO, apaga
 * las ligas y le manda al cliente la confirmación con PDF + guía (y correo). Si una suite
 * ya no está libre NO confirma y lo dice.
 * @param {object} record  folio PENDIENTE_PAGO
 * @param {{ metodo?: string, confirmadoPor?: string, origen?: string, avisarCliente?: boolean, io: object }} opts
 * @returns {Promise<{ ok: boolean, estado: string, texto: string }>}
 */
export async function confirmarReservaManual(record, { metodo = 'transferencia', confirmadoPor = '', origen = 'recibido', avisarCliente = true, io }) {
  if (!record || record.status !== 'PENDIENTE_PAGO') {
    return { ok: false, estado: 'no_pendiente', texto: `El folio ${record?.folio || ''} no está pendiente de pago (${record?.status || 'no existe'}).` };
  }
  const { deposit } = reservationAmounts(record);
  const pagado = Number(deposit) || 0;
  const r = await registrarReserva(record, { pagado, metodo, confirmadoPor });
  if (r?.estado === 'conflicto') {
    updateReservation(record.folio, { paymentCheck: 'conflicto_manual', amountPaid: pagado });
    return { ok: false, estado: 'conflicto', texto: `🚨 NO confirmé ${record.folio}: ${(r.ocupadas || []).join(', ')} ya está ocupada en esas fechas. Ofrécele otra suite o la devolución.` };
  }
  if (!r || (r.estado !== 'registrado' && r.estado !== 'ya_existia')) {
    return { ok: false, estado: 'error', texto: `⚠️ No pude registrar ${record.folio} en el panel (${r?.mensaje || 'falla de la página'}). Inténtalo otra vez en un momento.` };
  }

  confirmPayment(record.folio);
  updateReservation(record.folio, {
    paymentCheck: `confirmado_${origen}`, paidVia: metodo, amountPaid: pagado,
    confirmedBy: confirmadoPor || null, paidAt: new Date().toISOString()
  });
  await apagarLigasDe(record.folio).catch(() => {});
  const fresh = getByFolio(record.folio);
  const saldo = Math.max(0, (Number(fresh.totalPrice) || 0) - pagado);
  const pago = { pagado, saldo, metodo };
  const { adjuntos, correo } = await documentosConfirmacion(fresh, pago);
  if (avisarCliente) {
    await io.enviarCliente(fresh.userId, { text: textoConfirmacion(fresh, pago), attachments: adjuntos });
  }
  const suites = roomsOf(fresh).map(x => x.name).join(', ');
  await io.avisarEquipo(
    `✅ *Reserva confirmada (${metodo})*\n\n🧾 ${fresh.folio} · ${fresh.guestName || fresh.userName || 'Cliente'}${waLink(fresh)}\n` +
    `🏡 ${suites}\n📅 ${formatDateLongEs(fresh.checkin)} → ${formatDateLongEs(fresh.checkout)}\n` +
    `💰 Pagó ${formatMXN(pagado)} · pendiente ${formatMXN(saldo)} al llegar\n` +
    `${confirmadoPor ? `👤 Confirmó: ${confirmadoPor}\n` : ''}` +
    `Ya está en Reservas con las noches bloqueadas.${avisarCliente ? ` El cliente recibió su confirmación con PDF y la guía${correo ? ' (y por correo)' : ''}.` : ''}`
  ).catch(() => {});
  return {
    ok: true, estado: r.estado,
    texto: `✅ Listo: *${fresh.folio}* (${fresh.guestName || fresh.userName || 'cliente'}, ${suites}) quedó confirmada, en el panel y con las noches bloqueadas.${avisarCliente ? ' Ya le mandé su confirmación con PDF y la guía.' : ''}`
  };
}

/**
 * Atiende «/recibido» (o «/confirmar») venga de donde venga. Devuelve el texto de respuesta
 * para quien escribió el comando.
 * @param {{ texto: string, quotedText?: string, chatUserId?: string|null, confirmadoPor?: string, io: object }} p
 */
export async function ejecutarRecibido({ texto, quotedText = '', chatUserId = null, confirmadoPor = '', io }) {
  const parsed = parseRecibido(texto);
  if (!parsed) return null;
  const pendientes = pendientesDeConfirmar(getPending());
  const chatQuote = chatUserId ? (getPending().filter(r => r.userId === chatUserId)
    .sort((a, b) => (new Date(b.createdAt).getTime() || 0) - (new Date(a.createdAt).getTime() || 0))[0] || null) : null;
  const res = resolverFolio({ parsed, quotedText, chatQuote, pendientes });
  if (res.lista) return res.error ? `${res.error}\n\n${textoLista(res.lista)}` : textoLista(res.lista);
  if (res.error) return `ℹ️ ${res.error}`;
  const record = getByFolio(res.folio);
  if (!record) return `❌ No encontré el folio ${res.folio}.`;
  if (record.status === 'REEMPLAZADA' && !parsed.forzar) {
    return `⚠️ ${record.folio} fue reemplazada por ${record.supersededBy || 'otra cotización'}. Usa /recibido ${record.supersededBy || '<folio nuevo>'} (o «/recibido ${record.folio} forzar»).`;
  }
  if (record.status === 'REEMPLAZADA' && parsed.forzar) updateReservation(record.folio, { status: 'PENDIENTE_PAGO' });
  if (record.status === 'RESERVADO') return `ℹ️ ${record.folio} ya estaba confirmada.`;
  const metodo = /oxxo/i.test(String(record.lastProofCaption || '')) ? 'OXXO' : 'transferencia';
  const r = await confirmarReservaManual(getByFolio(record.folio), { metodo, confirmadoPor, origen: 'recibido', io });
  return r.texto;
}

/** Mensaje para Mario cuando llega un comprobante. */
export function textoAvisoComprobante(record) {
  const { deposit, total } = reservationAmounts(record);
  return `🧾 *Comprobante para revisar*\n\n` +
    `👤 ${record.guestName || record.userName || 'Cliente'}${waLink(record)}\n` +
    `🧾 Folio ${record.folio}\n🏡 ${roomsOf(record).map(x => x.name).join(', ')} · ${formatDateLongEs(record.checkin)} → ${formatDateLongEs(record.checkout)}\n` +
    `💰 Debe llegar: *${formatMXN(deposit)}* (total ${formatMXN(total)})\n\n` +
    `¿Ya te llegó? Responde */recibido* y yo registro la reserva, bloqueo las noches y le mando su confirmación.`;
}
