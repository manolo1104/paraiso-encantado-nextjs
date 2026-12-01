import { NextRequest, NextResponse } from 'next/server';
import { isAgentRequest } from '@/lib/agent-auth';
import { crearLigasPago, validarDatosLigas } from '@/lib/pago-whatsapp';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** Camila pide las ligas de Stripe (anticipo y total) de una cotización. Solo con token. */
export async function POST(req: NextRequest) {
  if (!isAgentRequest(req)) return NextResponse.json({ error: 'agent_token_required' }, { status: 401 });
  const datos = validarDatosLigas(await req.json().catch(() => null));
  if (typeof datos === 'string') return NextResponse.json({ error: datos }, { status: 400 });
  try {
    const ligas = await crearLigasPago(datos);
    // Liga corta con el dominio del hotel (/pagar/<sesión>); en local, la del localhost.
    const base = process.env.NODE_ENV === 'production' ? 'https://www.paraisoencantado.com' : req.nextUrl.origin;
    const corta = (l: { id: string; url: string } | null) => (l ? { ...l, url: `${base}/pagar/${l.id}`, urlStripe: l.url } : null);
    return NextResponse.json({ ok: true, anticipo: corta(ligas.anticipo), total: corta(ligas.total) });
  } catch (e: any) {
    console.error(`❌ ligas de pago ${datos.folio}:`, e.message);
    return NextResponse.json({ error: 'stripe_error', mensaje: e.message }, { status: 502 });
  }
}
