/**
 * documentos.js
 * PDF de la cotización y de la confirmación (Camila v2). El HTML se arma aquí con los
 * datos del folio (nunca con texto del modelo) y se imprime con el Chromium que el bot
 * ya trae para WhatsApp Web. Un navegador propio, perezoso y reutilizado: no toca la
 * pestaña de WhatsApp.
 */

import { formatMXN, formatDateLongEs, formatTimeMx, mxTodayYmd, plural } from './format-mx.js';
import { CHECKIN_TIME_TEXT, CHECKOUT_TIME_TEXT } from './quote-summary.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const MAPA = 'https://maps.app.goo.gl/uZLvdvuZNQNZP9mF9';

function fechaLarga(ymd) {
  try { return formatDateLongEs(ymd, { withYear: true }); } catch { return ymd; }
}

function horaApartado(iso) {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return `${formatTimeMx(d)} del ${fechaLarga(mxTodayYmd(d))}`;
}

function filasHabitaciones(q) {
  const split = new Set((q.rooms || []).map(r => `${r.checkin}|${r.checkout}`)).size > 1;
  return (q.rooms || []).map(r => `
    <tr>
      <td><strong>${esc(r.name)}</strong><br><span class="muted">${plural(r.guests, 'persona')}${split ? ` · ${esc(fechaLarga(r.checkin))} → ${esc(fechaLarga(r.checkout))}` : ''}</span></td>
      <td class="num">${plural(r.nights || q.nights, 'noche')} × ${formatMXN(r.pricePerNight)}</td>
      <td class="num"><strong>${formatMXN(r.price)}</strong></td>
    </tr>`).join('');
}

const ESTILOS = `
  *{box-sizing:border-box} body{font-family:Helvetica,Arial,sans-serif;color:#1f2a22;margin:0;padding:36px 40px;font-size:12.5px}
  .top{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:3px solid #1f3b2c;padding-bottom:14px}
  .marca{font-size:20px;font-weight:700;color:#1f3b2c;letter-spacing:.5px} .sub{color:#8a7a4a;font-size:10.5px;letter-spacing:2px;text-transform:uppercase;margin-top:4px}
  .folio{text-align:right;font-size:11px;color:#555} .folio b{display:block;font-size:16px;color:#1f3b2c}
  h1{font-size:19px;margin:22px 0 4px;color:#1f3b2c} .muted{color:#777;font-size:11px}
  .datos{display:grid;grid-template-columns:1fr 1fr;gap:8px 24px;margin:14px 0 6px}
  .datos div span{display:block;color:#888;font-size:10px;text-transform:uppercase;letter-spacing:1px}
  table{width:100%;border-collapse:collapse;margin-top:14px} th{text-align:left;font-size:10px;color:#888;text-transform:uppercase;letter-spacing:1px;border-bottom:1px solid #ddd;padding:6px 0}
  td{padding:9px 0;border-bottom:1px solid #eee;vertical-align:top} .num{text-align:right;white-space:nowrap}
  .totales{margin-top:12px;margin-left:auto;width:60%} .totales div{display:flex;justify-content:space-between;padding:5px 0}
  .totales .grande{font-size:16px;font-weight:700;color:#1f3b2c;border-top:2px solid #1f3b2c;margin-top:4px;padding-top:8px}
  .caja{margin-top:18px;padding:14px 16px;border-radius:10px;background:#f7f4ec;line-height:1.6}
  .caja h2{font-size:13px;margin:0 0 6px;color:#1f3b2c} .liga{word-break:break-all;color:#1f3b2c}
  .aviso{margin-top:12px;color:#8a5a00} .pie{margin-top:22px;font-size:10px;color:#888;line-height:1.5;border-top:1px solid #eee;padding-top:10px}
  .sello{display:inline-block;margin-top:10px;padding:6px 12px;border-radius:999px;background:#1f3b2c;color:#fff;font-weight:700;font-size:11px;letter-spacing:1px}
`;

function encabezado(titulo, folio) {
  return `<div class="top"><div><div class="marca">Hotel Paraíso Encantado</div><div class="sub">Xilitla · a 5 min caminando de Las Pozas</div></div>
    <div class="folio">${esc(titulo)}<b>${esc(folio)}</b>${esc(fechaLarga(mxTodayYmd()))}</div></div>`;
}

function datosEstancia(q) {
  return `<div class="datos">
    <div><span>Huésped</span>${esc(q.guestName)}</div>
    <div><span>Personas</span>${plural(q.guests, 'persona')}</div>
    <div><span>Llegada</span>${esc(fechaLarga(q.checkin))} · desde las ${CHECKIN_TIME_TEXT}</div>
    <div><span>Salida</span>${esc(fechaLarga(q.checkout))} · hasta las ${CHECKOUT_TIME_TEXT}</div>
  </div>
  <table><tr><th>Suite</th><th class="num">Noches</th><th class="num">Importe</th></tr>${filasHabitaciones(q)}</table>`;
}

const POLITICAS = `Cancelación: más de 7 días antes de la llegada, reembolso del 100 %; de 7 a 3 días, 50 %; menos de 72 h o no presentarse, sin reembolso (solo cambio de fecha).
  Menores de 6 años sin costo. No se admiten mascotas. El precio ya es el total: no se agrega IVA. Alimentos no incluidos.`;

/**
 * @param {object} q      quoteView de createReservationQuote
 * @param {{ ligas?: {anticipo?:{url:string,monto:number}|null,total?:{url:string,monto:number}|null}|null, banco?: object }} opts
 */
export function htmlCotizacion(q, { ligas = null, banco = null } = {}) {
  const hasta = horaApartado(q.holdExpiresAt);
  const anticipoTxt = q.depositRule === 'una_noche' ? 'Pago para reservar (100 %, 1 noche)'
    : q.depositRule === 'grupo' ? 'Anticipo de grupo' : 'Anticipo para apartar (50 %)';
  return `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><style>${ESTILOS}</style></head><body>
    ${encabezado('Cotización', q.folio)}
    <h1>Tu cotización</h1>
    ${datosEstancia(q)}
    <div class="totales">
      ${q.discount > 0 ? `<div><span>Subtotal</span><span>${formatMXN(q.subtotal)}</span></div><div><span>Descuento de grupo</span><span>−${formatMXN(q.discount)}</span></div>` : ''}
      <div class="grande"><span>Total de la estancia</span><span>${formatMXN(q.totalPrice)}</span></div>
      <div><span>${anticipoTxt}</span><strong>${formatMXN(q.depositAmount)}</strong></div>
      <div><span>Saldo a pagar al llegar</span><span>${formatMXN(q.saldo)}</span></div>
    </div>
    <div class="caja"><h2>Formas de pago</h2>
      ${ligas?.anticipo ? `<div>💳 <strong>Tarjeta (liga segura de Stripe)</strong> — ${q.saldo > 0 ? 'anticipo' : 'pago'} ${formatMXN(ligas.anticipo.monto)}:<br><a class="liga" href="${esc(ligas.anticipo.url)}">${esc(ligas.anticipo.url)}</a></div>` : ''}
      ${ligas?.total ? `<div style="margin-top:6px">💳 <strong>Pagar el total</strong> ${formatMXN(ligas.total.monto)}:<br><a class="liga" href="${esc(ligas.total.url)}">${esc(ligas.total.url)}</a></div>` : ''}
      ${banco ? `<div style="margin-top:8px">🏦 <strong>Transferencia SPEI</strong> — ${esc(banco.banco)} · Titular: ${esc(banco.titular)} · CLABE ${esc(banco.clabe)}</div>
      <div>🏪 <strong>Depósito en OXXO</strong> — ${esc(banco.cuenta)}</div>
      <div>📝 Concepto: <strong>${esc(q.folio)}</strong> · manda tu comprobante por WhatsApp.</div>` : ''}
      ${hasta ? `<div class="aviso">⏳ Te apartamos la suite hasta las ${esc(hasta)}. Con tarjeta la reserva se confirma al instante; con transferencia, cuando el equipo verifica tu comprobante.</div>` : ''}
    </div>
    <div class="pie">${POLITICAS}<br>Hotel Paraíso Encantado · Xilitla, S.L.P. · WhatsApp 489 100 7679 · reservas@paraisoencantado.com · paraisoencantado.com</div>
  </body></html>`;
}

/**
 * @param {object} q        registro del folio (reservations.js) o quoteView
 * @param {{ pagado: number, saldo: number, metodo: string }} pago
 */
export function htmlConfirmacion(q, { pagado, saldo, metodo }) {
  return `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><style>${ESTILOS}</style></head><body>
    ${encabezado('Confirmación de reserva', q.folio)}
    <h1>¡Tu reserva está confirmada!</h1><span class="sello">CONFIRMADA</span>
    ${datosEstancia(q)}
    <div class="totales">
      <div class="grande"><span>Total de la estancia</span><span>${formatMXN(q.totalPrice)}</span></div>
      <div><span>Pagado (${esc(metodo)})</span><strong>${formatMXN(pagado)}</strong></div>
      <div><span>Pendiente al llegar</span><strong>${formatMXN(saldo)}</strong></div>
    </div>
    <div class="caja"><h2>Para tu llegada</h2>
      Entrada desde las ${CHECKIN_TIME_TEXT} · salida hasta las ${CHECKOUT_TIME_TEXT}. Si llegas antes, guardamos tus maletas en recepción y puedes usar la alberca.<br>
      Alberca de 9:00 a 21:00 h · Restaurante El Papán Huasteco de 8:00 a 20:00 h (alimentos no incluidos).<br>
      Estacionamiento dentro del hotel incluido · WiFi Starlink.<br>
      Ubicación: <a class="liga" href="${MAPA}">${MAPA}</a>
    </div>
    <div class="pie">${POLITICAS}<br>Hotel Paraíso Encantado · Xilitla, S.L.P. · WhatsApp 489 100 7679 · reservas@paraisoencantado.com</div>
  </body></html>`;
}

// ── Impresión a PDF ─────────────────────────────────────────
let browserPromise = null;

async function getBrowser() {
  if (browserPromise) {
    const b = await browserPromise.catch(() => null);
    if (b && b.isConnected()) return b;
    browserPromise = null;
  }
  const { default: puppeteer } = await import('puppeteer');
  browserPromise = puppeteer.launch({
    headless: true,
    executablePath: process.env.PUPPETEER_EXECUTABLE_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--disable-gpu', '--no-first-run', '--disable-extensions']
  });
  return browserPromise;
}

/** HTML → PDF (Buffer). Lanza si falla: quien llama decide si manda la cotización sin PDF. */
export async function renderPdf(html) {
  // PDF_DOCUMENTOS=0 los apaga (pruebas y simulador: un Chromium abierto no deja terminar).
  if (String(process.env.PDF_DOCUMENTOS ?? '1') === '0') throw new Error('PDF desactivado (PDF_DOCUMENTOS=0)');
  const browser = await getBrowser();
  const page = await browser.newPage();
  try {
    // Las fotos del optimizador del sitio se piden en JPG: Chromium mete un JPG al PDF tal
    // cual, pero un AVIF/WebP lo vuelve a guardar SIN compresión (PDF de ~5 MB en vez de ~1 MB).
    await page.setRequestInterception(true);
    page.on('request', (req) => {
      const headers = req.url().includes('/_next/image') ? { ...req.headers(), accept: 'image/jpeg' } : undefined;
      req.continue(headers ? { headers } : undefined).catch(() => {});
    });
    // networkidle0: espera las fotos de las suites y las fuentes del diseño del panel.
    await page.setContent(html, { waitUntil: 'networkidle0', timeout: 30000 }).catch(() => page.setContent(html, { waitUntil: 'load', timeout: 20000 }));
    const pdf = await page.pdf({ format: 'Letter', printBackground: true, preferCSSPageSize: true, margin: { top: '0', bottom: '0', left: '0', right: '0' } });
    return Buffer.from(pdf);
  } finally {
    await page.close().catch(() => {});
  }
}

export async function closePdfBrowser() {
  const b = await browserPromise?.catch(() => null);
  browserPromise = null;
  await b?.close().catch(() => {});
}
