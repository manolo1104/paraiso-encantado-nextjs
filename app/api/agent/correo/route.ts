import { NextRequest, NextResponse } from 'next/server';
import { Resend } from 'resend';
import { isAgentRequest } from '@/lib/agent-auth';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * Correo de Camila (WhatsApp) con el PDF adjunto: la cotización (con las ligas de pago)
 * o la confirmación (lo pagado, lo pendiente y la llegada). El bot arma el PDF; aquí se
 * arma el cuerpo y se manda por Resend. Solo con token del agente.
 */

type Linea = { etiqueta: string; valor: string };
type Cuerpo = {
  tipo?: 'cotizacion' | 'confirmacion';
  para?: string;
  folio?: string;
  nombre?: string;
  lineas?: Linea[];
  ligaAnticipo?: { url: string; monto: string } | null;
  ligaTotal?: { url: string; monto: string } | null;
  banco?: { banco: string; titular: string; clabe: string; cuenta: string } | null;
  apartadoHasta?: string | null;
  pdfBase64?: string;
  pdfNombre?: string;
};

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const MAPA = 'https://maps.app.goo.gl/uZLvdvuZNQNZP9mF9';
const WA = 'https://wa.me/524891007679';

function boton(url: string, texto: string, principal: boolean) {
  const bg = principal ? '#1f3b2c' : '#ffffff';
  const color = principal ? '#ffffff' : '#1f3b2c';
  return `<a href="${esc(url)}" style="display:inline-block;margin:6px 4px;padding:13px 22px;border-radius:999px;background:${bg};color:${color};border:2px solid #1f3b2c;font-weight:700;text-decoration:none;font-size:15px">${esc(texto)}</a>`;
}

function html(c: Required<Pick<Cuerpo, 'tipo' | 'folio' | 'nombre'>> & Cuerpo): string {
  const filas = (c.lineas || []).map(l =>
    `<tr><td style="padding:7px 0;color:#666;font-size:14px">${esc(l.etiqueta)}</td><td style="padding:7px 0;text-align:right;font-weight:600;color:#1f2a22;font-size:14px">${esc(l.valor)}</td></tr>`).join('');
  const esCot = c.tipo === 'cotizacion';
  const titulo = esCot ? 'Tu cotización' : '¡Tu reserva está confirmada!';
  const intro = esCot
    ? `Hola ${esc(c.nombre)}, aquí tienes tu cotización del Hotel Paraíso Encantado. Te adjunto el PDF para que lo compartas con quien viaja contigo.`
    : `Hola ${esc(c.nombre)}, recibimos tu pago y tu reserva quedó confirmada. Te adjunto el PDF de confirmación.`;
  const pagos = esCot ? `
    <div style="text-align:center;margin:22px 0 6px">
      ${c.ligaAnticipo ? boton(c.ligaAnticipo.url, `Pagar anticipo ${c.ligaAnticipo.monto} con tarjeta`, true) : ''}
      ${c.ligaTotal ? boton(c.ligaTotal.url, `Pagar total ${c.ligaTotal.monto}`, !c.ligaAnticipo) : ''}
    </div>
    ${c.apartadoHasta ? `<p style="text-align:center;color:#8a5a00;font-size:13px;margin:4px 0 0">Te apartamos la suite hasta ${esc(c.apartadoHasta)}. Con tarjeta tu reserva se confirma al instante.</p>` : ''}
    ${c.banco ? `<div style="margin-top:22px;padding:16px;border-radius:12px;background:#f7f4ec;font-size:14px;color:#333;line-height:1.6">
      <strong>¿Prefieres transferencia o depósito?</strong><br>
      Transferencia SPEI · ${esc(c.banco.banco)} · Titular: ${esc(c.banco.titular)}<br>
      CLABE: <strong>${esc(c.banco.clabe)}</strong><br>
      Depósito en OXXO: <strong>${esc(c.banco.cuenta)}</strong><br>
      Concepto: <strong>${esc(c.folio)}</strong> · Manda tu comprobante por WhatsApp.
    </div>` : ''}` : `
    <div style="margin-top:22px;padding:16px;border-radius:12px;background:#f7f4ec;font-size:14px;color:#333;line-height:1.7">
      <strong>Para tu llegada</strong><br>
      Entrada desde las 3:00 p.m. · Salida hasta las 11:45 a.m.<br>
      Alberca de 9:00 a 21:00 h · Restaurante El Papán Huasteco de 8:00 a 20:00 h<br>
      Los alimentos no están incluidos.<br>
      <a href="${MAPA}" style="color:#1f3b2c;font-weight:700">Ver ubicación en Google Maps</a>
    </div>`;
  return `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#f2efe6">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#f2efe6"><tr><td align="center" style="padding:28px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:16px;font-family:Arial,Helvetica,sans-serif">
<tr><td style="padding:28px 28px 8px">
  <div style="font-size:12px;letter-spacing:2px;color:#8a7a4a;text-transform:uppercase">Hotel Paraíso Encantado · Xilitla</div>
  <h1 style="margin:8px 0 6px;font-size:24px;color:#1f3b2c">${titulo}</h1>
  <div style="font-size:13px;color:#888">Folio ${esc(c.folio)}</div>
  <p style="font-size:15px;line-height:1.6;color:#333;margin:16px 0">${intro}</p>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid #eee;border-bottom:1px solid #eee">${filas}</table>
  ${pagos}
</td></tr>
<tr><td style="padding:18px 28px 28px;font-size:13px;color:#777;line-height:1.6">
  ¿Dudas? Escríbenos por <a href="${WA}" style="color:#1f3b2c">WhatsApp</a> o a reservas@paraisoencantado.com.<br>
  A 5 minutos caminando del Jardín de Edward James (Las Pozas).
</td></tr></table></td></tr></table></body></html>`;
}

export async function POST(req: NextRequest) {
  if (!isAgentRequest(req)) return NextResponse.json({ error: 'agent_token_required' }, { status: 401 });
  const c = (await req.json().catch(() => null)) as Cuerpo | null;
  const para = String(c?.para || '').trim();
  if (!c || (c.tipo !== 'cotizacion' && c.tipo !== 'confirmacion')) return NextResponse.json({ error: 'tipo inválido' }, { status: 400 });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(para) || para.length > 120) return NextResponse.json({ error: 'correo inválido' }, { status: 400 });
  if (!/^WA-[A-Z0-9]{4,20}$/.test(String(c.folio || ''))) return NextResponse.json({ error: 'folio inválido' }, { status: 400 });
  if (!process.env.RESEND_API_KEY) return NextResponse.json({ error: 'RESEND_API_KEY no configurado' }, { status: 503 });

  const pdf = typeof c.pdfBase64 === 'string' && c.pdfBase64.length < 8_000_000 ? Buffer.from(c.pdfBase64, 'base64') : null;
  const asunto = c.tipo === 'cotizacion'
    ? `Tu cotización · Hotel Paraíso Encantado · ${c.folio}`
    : `Reserva confirmada · Hotel Paraíso Encantado · ${c.folio}`;
  const resend = new Resend(process.env.RESEND_API_KEY);
  const { data, error } = await resend.emails.send({
    from: process.env.RESEND_FROM || 'reservas@paraisoencantado.com',
    to: [para],
    replyTo: 'reservas@paraisoencantado.com',
    subject: asunto,
    html: html({ ...c, tipo: c.tipo, folio: String(c.folio), nombre: String(c.nombre || '') }),
    ...(pdf ? { attachments: [{ filename: c.pdfNombre || `${c.folio}.pdf`, content: pdf }] } : {}),
  }, { idempotencyKey: `wa-correo-${c.tipo}-${c.folio}` });
  if (error) {
    console.error(`❌ correo ${c.tipo} ${c.folio}:`, error.message);
    return NextResponse.json({ error: error.message }, { status: 502 });
  }
  console.log(`📧 Correo de ${c.tipo} ${c.folio} enviado`);
  return NextResponse.json({ ok: true, id: data?.id });
}
