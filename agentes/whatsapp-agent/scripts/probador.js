/**
 * scripts/probador.js — PROBADOR de Camila (local, sin WhatsApp).
 *
 * Una página en http://localhost:3400 donde escribes como si fueras un cliente y Camila
 * contesta con el MISMO cerebro del bot (modelo real, disponibilidad real, cotización real):
 * apartado de 3 h en la hoja, ligas de Stripe, PDF, correo y cotización en el panel.
 * Lo que en WhatsApp iría al grupo Control Hotel aparece en la columna «Equipo».
 *
 * Qué NO hace: no conecta WhatsApp, no le escribe a nadie por WhatsApp.
 * «Mario: /recibido», «El equipo confirma en el chat» y el pago con liga SÍ registran la
 * reserva en la hoja y bloquean las noches (es lo que se quiere probar): usar fechas lejanas.
 *
 * Uso (desde agentes/whatsapp-agent, con la página local en :3005):
 *   BOOKING_API_URL=http://localhost:3005 RESERVATIONS_FILE=/tmp/x.json node scripts/probador.js
 */

import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';

if (!process.env.BOOKING_API_URL || !/localhost|127\.0\.0\.1/.test(process.env.BOOKING_API_URL)) {
  console.error('🛑 El probador solo corre contra la página LOCAL (BOOKING_API_URL=http://localhost:3005).');
  process.exit(1);
}
if (!process.env.RESERVATIONS_FILE) {
  process.env.RESERVATIONS_FILE = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'probador-')), 'reservations.json');
}

const { handleMessage, addToHistory, clearHistory } = await import('../claude-handler.js');
const { revisarPagosConLiga, documentosConfirmacion, apagarLigasDe, ejecutarRecibido, confirmarReservaManual, textoAvisoComprobante } = await import('../confirmacion-wa.js');
const { detectaConfirmacionDelEquipo } = await import('../recibido.js');
const { getByFolio, getByUser, confirmPayment, markPaymentProofReceived } = await import('../reservations.js');
const { reservationAmounts } = await import('../conversation-flow.js');
const { buildQuoteGroupAlert } = await import('../quote-summary.js');

const PORT = Number(process.env.PROBADOR_PORT || 3400);
let chatId = nuevoChat();
const eventos = [];          // { id, quien: 'cliente'|'camila'|'equipo'|'sistema', texto, archivos:[{id,nombre}] }
const archivos = new Map();  // id → { nombre, mimetype, buffer }
let seq = 0;

function nuevoChat() { return `prueba-${crypto.randomBytes(3).toString('hex')}@c.us`; }
function push(quien, texto, adjuntos = []) {
  const files = adjuntos.filter(a => a?.data).map(a => {
    const id = crypto.randomBytes(6).toString('hex');
    archivos.set(id, { nombre: a.filename || 'archivo.pdf', mimetype: a.mimetype || 'application/pdf', buffer: Buffer.from(a.data, 'base64') });
    return { id, nombre: a.filename || 'archivo.pdf' };
  });
  eventos.push({ id: ++seq, quien, texto: String(texto || ''), archivos: files, hora: new Date().toISOString() });
}

const io = {
  enviarCliente: async (userId, { text, attachments = [] }) => {
    if (userId !== chatId) return;
    addToHistory(userId, 'assistant', text);
    push('camila', text, attachments);
  },
  avisarEquipo: async (text) => push('equipo', text)
};

async function turno(texto, imagenes = []) {
  push('cliente', texto || (imagenes.length ? '📷 (foto)' : ''));
  const r = await handleMessage(chatId, texto || (imagenes.length ? '[El cliente mandó una foto]' : ''), 'Cliente de prueba', {
    contactNumber: '', ...(imagenes.length ? { images: imagenes } : {})
  });
  if (!r) { push('sistema', 'Camila está apagada desde el panel (bot-status).'); return; }
  if (r.text) push('camila', r.text, r.attachments || []);
  if (r.quoteCreated && r.quote) {
    try { push('equipo', buildQuoteGroupAlert(r.quote, { userName: 'Cliente de prueba' })); } catch { push('equipo', `🧾 Cotización ${r.quoteFolio}`); }
  }
  if (r.requiresHumanIntervention) push('equipo', '🙋 ATENCIÓN HUMANA REQUERIDA (en WhatsApp se avisaría al grupo y se pausaría a Camila)');
}

let revisando = false;
async function revisarPagos() {
  if (revisando) return;
  revisando = true;
  try { await revisarPagosConLiga(io); } catch (e) { push('sistema', `Revisión de pagos falló: ${e.message}`); } finally { revisando = false; }
}
setInterval(revisarPagos, 30_000).unref();

async function confirmarTransferencia() {
  const rec = getByUser(chatId);
  if (!rec || rec.status !== 'PENDIENTE_PAGO') { push('sistema', 'No hay cotización pendiente para confirmar.'); return; }
  confirmPayment(rec.folio);
  const r = getByFolio(rec.folio);
  const { deposit, saldo } = reservationAmounts(r);
  await apagarLigasDe(r.folio);
  const pago = { pagado: deposit, saldo, metodo: 'transferencia' };
  const { adjuntos, correo } = await documentosConfirmacion(r, pago);
  const { textoConfirmacion } = await import('../confirmacion-wa.js');
  push('camila', textoConfirmacion(r, pago), adjuntos);
  push('sistema', `Simulación de /confirmar ${r.folio}: NO se escribió en la hoja. Ligas apagadas. Correo: ${correo ? 'enviado' : 'no (sin correo o falló)'}.`);
}

function comprobante() {
  const rec = markPaymentProofReceived({ userId: chatId });
  push('cliente', '🧾 (comprobante de transferencia)');
  if (rec) {
    push('camila', `✅ ¡Gracias! Recibimos tu comprobante del folio *${rec.folio}*. El equipo lo verifica y te mando la confirmación por aquí. 🌿`);
    push('equipo', `📲 (a Mario, por WhatsApp)\n${textoAvisoComprobante(rec)}`);
  } else {
    push('camila', 'Gracias 🙏 No encuentro una cotización activa; ¿me confirmas a nombre de quién está?');
  }
}

const HTML = fs.readFileSync(new URL('./probador.html', import.meta.url), 'utf8');

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const send = (code, body, type = 'application/json') => { res.writeHead(code, { 'Content-Type': type }); res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body)); };
  try {
    if (req.method === 'GET' && url.pathname === '/') return send(200, HTML, 'text/html; charset=utf-8');
    if (req.method === 'GET' && url.pathname === '/eventos') {
      const desde = Number(url.searchParams.get('desde') || 0);
      const rec = getByUser(chatId);
      return send(200, { eventos: eventos.filter(e => e.id > desde), folio: rec ? { folio: rec.folio, status: rec.status, liga: Boolean(rec.paymentLinks) } : null });
    }
    if (req.method === 'GET' && url.pathname.startsWith('/archivo/')) {
      const f = archivos.get(url.pathname.split('/')[2]);
      if (!f) return send(404, 'no existe', 'text/plain');
      res.writeHead(200, { 'Content-Type': f.mimetype, 'Content-Disposition': `inline; filename="${f.nombre}"` });
      return res.end(f.buffer);
    }
    if (req.method === 'POST') {
      let raw = '';
      for await (const c of req) { raw += c; if (raw.length > 12_000_000) throw new Error('archivo demasiado grande'); }
      const b = raw ? JSON.parse(raw) : {};
      if (url.pathname === '/mensaje') {
        const imagenes = b.imagen?.data ? [{ mimetype: b.imagen.mimetype, data: b.imagen.data }] : [];
        send(202, { ok: true });
        turno(String(b.texto || '').trim(), imagenes).catch(e => push('sistema', `Error: ${e.message}`));
        return;
      }
      if (url.pathname === '/comprobante') { comprobante(); return send(200, { ok: true }); }
      if (url.pathname === '/revisar-pago') { send(202, { ok: true }); revisarPagos(); return; }
      if (url.pathname === '/confirmar') { send(202, { ok: true }); confirmarTransferencia().catch(e => push('sistema', `Error: ${e.message}`)); return; }
      if (url.pathname === '/mario') {
        const texto = String(b.texto || '/recibido').trim();
        send(202, { ok: true });
        push('equipo', `👤 Mario: ${texto}`);
        ejecutarRecibido({ texto, confirmadoPor: 'Mario (probador)', io })
          .then(r => push('equipo', r || `(«${texto}» no es un comando)`))
          .catch(e => push('sistema', `Error: ${e.message}`));
        return;
      }
      if (url.pathname === '/equipo-chat') {
        const texto = String(b.texto || 'Listo, tu reserva quedó confirmada 🌿').trim();
        send(202, { ok: true });
        push('cliente', `👤 (el equipo escribió en este chat) ${texto}`);
        addToHistory(chatId, 'assistant', texto);
        const rec = getByUser(chatId);
        if (!detectaConfirmacionDelEquipo(texto)) { push('sistema', 'Camila no lo tomó como confirmación (no registra nada).'); return; }
        if (!rec || rec.status !== 'PENDIENTE_PAGO') { push('sistema', 'Camila detectó la confirmación, pero no hay cotización pendiente en este chat.'); return; }
        confirmarReservaManual(rec, { metodo: 'transferencia', confirmadoPor: 'equipo (en el chat)', origen: 'chat', io: {
          ...io, enviarCliente: async (userId, { attachments = [] }) => io.enviarCliente(userId, { text: '📎', attachments })
        } }).then(r => push('equipo', r.texto)).catch(e => push('sistema', `Error: ${e.message}`));
        return;
      }
      if (url.pathname === '/nueva') {
        clearHistory(chatId); chatId = nuevoChat(); eventos.length = 0; archivos.clear();
        push('sistema', 'Plática nueva. Escribe como si fueras un cliente.');
        return send(200, { ok: true });
      }
    }
    send(404, { error: 'no existe' });
  } catch (e) {
    send(500, { error: e.message });
  }
});

server.listen(PORT, '127.0.0.1', () => {
  push('sistema', 'Probador listo. Escribe como si fueras un cliente.');
  console.log(`🧪 Probador de Camila en http://localhost:${PORT} (página: ${process.env.BOOKING_API_URL})`);
});
