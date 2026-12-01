import { NextRequest, NextResponse } from 'next/server';
import { Resend } from 'resend';
import { isAgentRequest } from '@/lib/agent-auth';
import { buildQuoteEmailHtml, buildEmailHtml } from '@/lib/email';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * Correo de Camila (WhatsApp) con el PDF adjunto. Usa LAS MISMAS plantillas que el resto:
 * - cotización → la del panel (buildQuoteEmailHtml) con el bloque de pago (ligas + SPEI/OXXO);
 * - confirmación → la de la reserva en línea (buildEmailHtml).
 * El bot arma el PDF; aquí solo se arma el correo y se manda por Resend. Solo con token.
 */

type Liga = { url: string; monto: number } | null;
type Cuerpo = {
  tipo?: 'cotizacion' | 'confirmacion';
  para?: string;
  folio?: string;
  nombre?: string;
  suite?: string;
  checkin?: string;
  checkout?: string;
  noches?: number;
  personas?: number;
  habitaciones?: { nombre: string; personas: number; importe: number }[];
  total?: number;
  // cotización
  anticipo?: number;
  saldo?: number;
  etiquetaAnticipo?: string;
  ligaAnticipo?: Liga;
  ligaTotal?: Liga;
  banco?: { banco: string; titular: string; clabe: string; cuenta: string } | null;
  apartadoHasta?: string | null;
  // confirmación
  pagado?: number;
  metodo?: string;
  paymentIntentId?: string;
  pdfBase64?: string;
  pdfNombre?: string;
};

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const num = (n: unknown) => Math.max(0, Math.round(Number(n) || 0));
const ligaSegura = (l: Liga | undefined): Liga =>
  l && /^https:\/\/(www\.paraisoencantado\.com\/pagar\/|checkout\.stripe\.com\/)|^http:\/\/localhost:\d+\/pagar\//.test(String(l.url))
    ? { url: String(l.url), monto: num(l.monto) } : null;

function htmlCotizacion(c: Cuerpo): string {
  return buildQuoteEmailHtml({
    customerName: esc(c.nombre),
    quoteId: esc(c.folio),
    suite: esc(c.suite),
    checkin: String(c.checkin || ''),
    checkout: String(c.checkout || ''),
    nights: num(c.noches),
    total: num(c.total),
    pago: {
      anticipo: num(c.anticipo),
      saldo: num(c.saldo),
      etiquetaAnticipo: c.etiquetaAnticipo ? esc(c.etiquetaAnticipo) : undefined,
      ligaAnticipo: ligaSegura(c.ligaAnticipo),
      ligaTotal: ligaSegura(c.ligaTotal),
      banco: c.banco ? { banco: esc(c.banco.banco), titular: esc(c.banco.titular), clabe: esc(c.banco.clabe), cuenta: esc(c.banco.cuenta) } : null,
      apartadoHasta: c.apartadoHasta ? esc(c.apartadoHasta) : null,
    },
  });
}

function htmlConfirmacion(c: Cuerpo): string {
  const total = num(c.total);
  const pagado = num(c.pagado);
  return buildEmailHtml({
    customerName: esc(c.nombre),
    confirmationNumber: esc(c.folio),
    paymentIntentId: esc(c.paymentIntentId || (c.metodo === 'tarjeta' ? 'Tarjeta' : 'Transferencia')),
    checkin: String(c.checkin || ''),
    checkout: String(c.checkout || ''),
    nights: num(c.noches),
    guests: num(c.personas),
    rooms: (c.habitaciones || []).map(h => ({ name: esc(h.nombre), guestCount: num(h.personas), totalPrice: num(h.importe) })),
    total,
    // «Anticipo recibido» + «Saldo pendiente» (si pagó completo, el saldo sale en $0).
    anticipo: pagado,
  });
}

export async function POST(req: NextRequest) {
  if (!isAgentRequest(req)) return NextResponse.json({ error: 'agent_token_required' }, { status: 401 });
  const c = (await req.json().catch(() => null)) as Cuerpo | null;
  const para = String(c?.para || '').trim();
  if (!c || (c.tipo !== 'cotizacion' && c.tipo !== 'confirmacion')) return NextResponse.json({ error: 'tipo inválido' }, { status: 400 });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(para) || para.length > 120) return NextResponse.json({ error: 'correo inválido' }, { status: 400 });
  if (!/^WA-[A-Z0-9]{4,20}$/.test(String(c.folio || ''))) return NextResponse.json({ error: 'folio inválido' }, { status: 400 });
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(c.checkin)) || !/^\d{4}-\d{2}-\d{2}$/.test(String(c.checkout))) return NextResponse.json({ error: 'fechas inválidas' }, { status: 400 });
  if (!process.env.RESEND_API_KEY) return NextResponse.json({ error: 'RESEND_API_KEY no configurado' }, { status: 503 });

  const pdf = typeof c.pdfBase64 === 'string' && c.pdfBase64.length < 8_000_000 ? Buffer.from(c.pdfBase64, 'base64') : null;
  // Mismos asuntos que el panel y la reserva en línea.
  const asunto = c.tipo === 'cotizacion'
    ? `Tu cotización ${c.folio} — Paraíso Encantado`
    : `Tu estadía está confirmada — ${c.folio}`;
  const resend = new Resend(process.env.RESEND_API_KEY);
  const { data, error } = await resend.emails.send({
    from: process.env.RESEND_FROM || 'reservas@paraisoencantado.com',
    to: [para],
    replyTo: 'reservas@paraisoencantado.com',
    subject: asunto,
    html: c.tipo === 'cotizacion' ? htmlCotizacion(c) : htmlConfirmacion(c),
    ...(pdf ? { attachments: [{ filename: c.pdfNombre || `${c.folio}.pdf`, content: pdf }] } : {}),
  }, { idempotencyKey: `wa-correo-${c.tipo}-${c.folio}` });
  if (error) {
    console.error(`❌ correo ${c.tipo} ${c.folio}:`, error.message);
    return NextResponse.json({ error: error.message }, { status: 502 });
  }
  console.log(`📧 Correo de ${c.tipo} ${c.folio} enviado`);
  return NextResponse.json({ ok: true, id: data?.id });
}
