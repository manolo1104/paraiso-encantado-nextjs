import { NextRequest, NextResponse } from 'next/server';
import Stripe from 'stripe';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * Liga corta de pago de WhatsApp: /pagar/<id de la sesión de Stripe>. La de Stripe mide
 * más de 400 caracteres y en WhatsApp se ve sospechosa; esta lleva el dominio del hotel.
 * Abierta → manda a Stripe; pagada → «pago recibido»; vencida → aviso para pedir otra.
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  // Detrás del proxy de Railway nextUrl.origin es https://localhost:8080: en producción, el dominio.
  const base = process.env.NODE_ENV === 'production' ? 'https://www.paraisoencantado.com' : req.nextUrl.origin;
  if (!/^cs_(live|test)_[A-Za-z0-9]{10,200}$/.test(id) || !process.env.STRIPE_SECRET_KEY) {
    return NextResponse.redirect(`${base}/pago-recibido?vencida=1`, 303);
  }
  try {
    const ses = await new Stripe(process.env.STRIPE_SECRET_KEY).checkout.sessions.retrieve(id);
    if (ses.metadata?.origen !== 'whatsapp') return NextResponse.redirect(`${base}/pago-recibido?vencida=1`, 303);
    const folio = encodeURIComponent(String(ses.metadata?.folio || ''));
    if (ses.status === 'open' && ses.url) return NextResponse.redirect(ses.url, 303);
    if (ses.payment_status === 'paid') return NextResponse.redirect(`${base}/pago-recibido?folio=${folio}`, 303);
    return NextResponse.redirect(`${base}/pago-recibido?folio=${folio}&vencida=1`, 303);
  } catch {
    return NextResponse.redirect(`${base}/pago-recibido?vencida=1`, 303);
  }
}
