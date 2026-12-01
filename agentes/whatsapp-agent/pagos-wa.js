/**
 * pagos-wa.js
 * Camila v2 ↔ página: ligas de Stripe por cotización, revisión del pago, correo con PDF
 * y lista de espera. Todas las rutas /api/agent/* exigen el token del agente.
 * Cada función devuelve null (o {ok:false}) en vez de lanzar: una falla aquí nunca debe
 * dejar al cliente sin su cotización por WhatsApp.
 */

import fetch from 'node-fetch';

function bookingApi() {
  const base = String(process.env.BOOKING_API_URL || '').trim().replace(/\/+$/, '');
  if (!base) return 'https://www.paraisoencantado.com';
  return base.replace(/^https?:\/\/paraisoencantado\.com/i, 'https://www.paraisoencantado.com');
}

function headers() {
  const token = process.env.AGENT_API_TOKEN || '';
  return { 'Content-Type': 'application/json', ...(token ? { 'x-agent-token': token } : {}) };
}

async function post(path, body, timeoutMs = 20000) {
  const res = await fetch(`${bookingApi()}${path}`, {
    method: 'POST', headers: headers(), body: JSON.stringify(body), signal: AbortSignal.timeout(timeoutMs)
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${path} ${res.status}: ${data?.error || data?.mensaje || ''}`.trim());
  return data;
}

/** ¿Están prendidas las ligas de Stripe? (PAGO_LIGA_STRIPE=0 las apaga sin tocar código) */
export function stripeLinksEnabled() {
  return String(process.env.PAGO_LIGA_STRIPE ?? '1') !== '0';
}

/**
 * Ligas de la cotización. quote = quoteView de createReservationQuote.
 * @returns {Promise<{anticipo:{id,url,monto,venceEn}, total:{id,url,monto,venceEn}|null}|null>}
 */
export async function crearLigasPago(quote, { email = '', telefono = '' } = {}) {
  if (!stripeLinksEnabled()) return null;
  try {
    const data = await post('/api/agent/pago/ligas', {
      folio: quote.folio,
      cliente: quote.guestName,
      email: email || quote.guestEmail || '',
      telefono,
      habitaciones: (quote.rooms || []).map(r => ({
        nombre: r.backendName || r.name, personas: r.guests, checkin: r.checkin, checkout: r.checkout
      })),
      checkin: quote.checkin,
      checkout: quote.checkout,
      noches: quote.nights,
      personas: quote.guests,
      total: quote.totalPrice,
      anticipo: quote.depositAmount
    });
    if (!data?.anticipo?.url) return null;
    return { anticipo: data.anticipo, total: data.total || null };
  } catch (err) {
    console.warn(`⚠️ No se pudieron crear las ligas de ${quote.folio}:`, err.message);
    return null;
  }
}

/** Ids de las ligas guardadas en el folio. */
export function linkIds(record) {
  const l = record?.paymentLinks;
  return [l?.anticipo?.id, l?.total?.id].filter(Boolean);
}

/** Revisa si se pagó alguna liga del folio. Devuelve el resultado de la página o null. */
export async function revisarPago(record) {
  const sesiones = linkIds(record);
  if (!sesiones.length) return null;
  try {
    return await post('/api/agent/pago/revisar', { folio: record.folio, sesiones }, 30000);
  } catch (err) {
    console.warn(`⚠️ Revisión de pago ${record.folio}:`, err.message);
    return null;
  }
}

export async function expirarLigas(record) {
  const sesiones = linkIds(record);
  if (!sesiones.length) return 0;
  try {
    const r = await post('/api/agent/pago/expirar', { sesiones });
    return r?.expiradas || 0;
  } catch (err) {
    console.warn(`⚠️ No se pudieron apagar las ligas de ${record.folio}:`, err.message);
    return 0;
  }
}

/** Correo con PDF (tipo 'cotizacion' | 'confirmacion'). Devuelve true si salió. */
export async function enviarCorreo(payload) {
  try {
    await post('/api/agent/correo', payload, 30000);
    return true;
  } catch (err) {
    console.warn(`⚠️ Correo ${payload?.tipo} ${payload?.folio}:`, err.message);
    return false;
  }
}

export async function agregarListaEspera(datos) {
  try {
    await post('/api/agent/lista-espera', datos);
    return true;
  } catch (err) {
    console.warn('⚠️ Lista de espera:', err.message);
    return false;
  }
}

/** Guarda la cotización en la pestaña Cotizaciones del panel con el folio WA-… (con o sin correo). */
export async function guardarEnPanel(quote, { email = '', telefono = '', estado } = {}) {
  try {
    const notas = [
      'Cotización de WhatsApp (Camila)',
      `Anticipo $${Number(quote.depositAmount).toLocaleString('es-MX')}`,
      `Saldo al llegar $${Number(quote.saldo).toLocaleString('es-MX')}`,
      quote.discount > 0 ? `Descuento de grupo $${Number(quote.discount).toLocaleString('es-MX')}` : null,
      quote.paymentLinks?.anticipo?.url ? `Liga anticipo: ${quote.paymentLinks.anticipo.url}` : null,
      quote.paymentLinks?.total?.url ? `Liga total: ${quote.paymentLinks.total.url}` : null
    ].filter(Boolean).join(' · ');
    await post('/api/admin/cotizaciones', {
      id: quote.folio,
      estado,
      cliente: quote.guestName,
      telefono,
      email,
      suite: (quote.rooms || []).map(r => r.name).join(', '),
      checkin: quote.checkin,
      checkout: quote.checkout,
      noches: quote.nights,
      precioTotal: quote.totalPrice,
      notas
    });
    return true;
  } catch (err) {
    console.warn(`⚠️ No se guardó ${quote.folio} en el panel:`, err.message);
    return false;
  }
}

/**
 * HTML del PDF con el diseño del PANEL (cotización o confirmación). null si la página no
 * respondió: quien llama usa el PDF sencillo de documentos.js para no dejar al cliente sin PDF.
 */
export async function htmlDocumentoPanel(datos) {
  try {
    const res = await fetch(`${bookingApi()}/api/agent/documento`, {
      method: 'POST', headers: headers(), body: JSON.stringify(datos), signal: AbortSignal.timeout(20000)
    });
    if (!res.ok) throw new Error(`documento ${res.status}`);
    const html = await res.text();
    return html.includes('<html') ? html : null;
  } catch (err) {
    console.warn(`⚠️ PDF con diseño del panel (${datos?.tipo} ${datos?.folio}):`, err.message);
    return null;
  }
}

/** Registra en Reservas (con noches bloqueadas) una reserva pagada por transferencia/OXXO. */
export async function registrarReserva(record, { pagado, metodo = 'transferencia', confirmadoPor = '' } = {}) {
  const rooms = Array.isArray(record?.rooms) ? record.rooms : [];
  try {
    return await post('/api/agent/reserva/registrar', {
      folio: record.folio,
      cliente: record.guestName || record.userName || '',
      email: record.guestEmail || '',
      telefono: record.waNumber || '',
      habitaciones: rooms.map(r => ({
        nombre: r.backendName || r.name, personas: Number(r.guests) || 1,
        checkin: r.checkin || record.checkin, checkout: r.checkout || record.checkout
      })),
      checkin: record.checkin,
      checkout: record.checkout,
      noches: Number(record.nights) || 1,
      personas: Number(record.guests) || rooms.reduce((s, r) => s + Number(r.guests || 0), 0) || 1,
      total: Number(record.totalPrice) || 0,
      pagado: Number(pagado) || 0,
      metodo,
      confirmadoPor
    }, 30000);
  } catch (err) {
    console.warn(`⚠️ Registro de ${record?.folio}:`, err.message);
    return { estado: 'error', mensaje: err.message };
  }
}
