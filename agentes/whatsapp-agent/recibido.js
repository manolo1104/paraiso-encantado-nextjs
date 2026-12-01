/**
 * recibido.js — lógica pura (sin WhatsApp ni red) para confirmar pagos por transferencia/OXXO:
 *  - parseRecibido: «/recibido», «/recibido 2», «/recibido WA-XXX», «/confirmar», «/confirmar WA-XXX forzar».
 *  - pendientesDeConfirmar: comprobantes que esperan el visto bueno de Mario.
 *  - resolverFolio: a qué cotización se refiere el comando.
 *  - detectaConfirmacionDelEquipo: el equipo le escribió al cliente «tu reserva quedó confirmada».
 */

const FOLIO_RE = /\bWA-[A-Z0-9]{4,20}\b/i;

/** null si no es un comando de confirmación. */
export function parseRecibido(body = '') {
  // Sin espacios invisibles (al copiar de WhatsApp se cuelan) ni asteriscos de negrita.
  const t = String(body || '').replace(/[\u200b-\u200d\ufeff*]/g, '').trim();
  const m = t.match(/^\/(recibido|recibida|confirmar|confirmado|reservar)\b\s*(.*)$/i);
  if (!m) return null;
  const resto = m[2].trim();
  const folio = (resto.match(FOLIO_RE) || [])[0]?.toUpperCase() || null;
  const indice = !folio && /^\d{1,2}$/.test(resto) ? Number(resto) : null;
  const forzar = /\bforzar\b/i.test(resto);
  return { comando: m[1].toLowerCase(), folio, indice, forzar };
}

/** Cotizaciones con comprobante que nadie ha confirmado, la más reciente primero. */
export function pendientesDeConfirmar(records = []) {
  return records
    .filter(r => r && r.status === 'PENDIENTE_PAGO' && r.proofReceivedAt && !r.paymentCheck)
    .sort((a, b) => (new Date(b.lastProofAt || b.proofReceivedAt).getTime() || 0) - (new Date(a.lastProofAt || a.proofReceivedAt).getTime() || 0));
}

/**
 * ¿A qué folio se refiere? Orden: folio escrito → mensaje citado → número de la lista →
 * cotización del chat donde se escribió → el ÚNICO comprobante pendiente.
 * @returns {{folio:string}|{lista:object[]}|{error:string}}
 */
export function resolverFolio({ parsed, quotedText = '', chatQuote = null, pendientes = [] } = {}) {
  if (!parsed) return { error: 'no es un comando' };
  if (parsed.folio) return { folio: parsed.folio };
  const citado = (String(quotedText || '').match(FOLIO_RE) || [])[0];
  if (citado) return { folio: citado.toUpperCase() };
  if (parsed.indice) {
    const r = pendientes[parsed.indice - 1];
    return r ? { folio: r.folio } : { error: `No hay un comprobante número ${parsed.indice}.`, lista: pendientes };
  }
  if (chatQuote?.folio && chatQuote.status === 'PENDIENTE_PAGO') return { folio: chatQuote.folio };
  if (pendientes.length === 1) return { folio: pendientes[0].folio };
  if (pendientes.length > 1) return { lista: pendientes };
  return { error: 'No hay comprobantes esperando confirmación.' };
}

/** Lista corta para que Mario elija: «/recibido 2». */
export function textoLista(pendientes = [], now = Date.now()) {
  const lineas = pendientes.slice(0, 9).map((r, i) => {
    const min = Math.max(1, Math.round((now - (new Date(r.lastProofAt || r.proofReceivedAt).getTime() || now)) / 60000));
    const hace = min < 60 ? `hace ${min} min` : `hace ${Math.round(min / 60)} h`;
    const monto = Number(r.depositAmount) || 0;
    return `*${i + 1}.* ${r.guestName || r.userName || 'Cliente'} · ${r.folio} · $${monto.toLocaleString('es-MX')} · ${hace}`;
  });
  return `Hay ${pendientes.length} comprobantes esperando:\n${lineas.join('\n')}\n\nResponde */recibido 1*, */recibido 2*… según el que ya te llegó.`;
}

// Frases con las que el equipo confirma en el chat del cliente.
const CONFIRMA_RE = /(reserva(ci[oó]n)?|estancia|habitaci[oó]n|suite)\s+(ya\s+)?(qued[oó]|est[aá]|fue)\s+(confirmad|registrad|lista|reservad)|recib(imos|ido|í)\s+(tu|su|el)\s+(pago|anticipo|dep[oó]sito|transferencia|comprobante\s+y\s+(ya\s+)?qued)|pago\s+(recibido|confirmado|verificado)|(anticipo|dep[oó]sito|transferencia)\s+(recibid|confirmad|verificad)|ya\s+qued[oó]\s+(confirmad|reservad)|te\s+confirm(o|amos)\s+(tu|la)\s+reserva/i;

/** ¿Este mensaje del equipo al cliente confirma la reserva? */
export function detectaConfirmacionDelEquipo(text = '') {
  const t = String(text || '').normalize('NFC');
  if (!t || t.trim().startsWith('/')) return false;
  if (/\?\s*$/.test(t.trim())) return false; // una pregunta no confirma
  if (/\b(no|a[uú]n no|todav[ií]a no|falta)\b.{0,25}(confirm|recib|lleg)/i.test(t)) return false;
  return CONFIRMA_RE.test(t);
}
