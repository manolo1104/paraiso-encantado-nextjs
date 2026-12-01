import { NextRequest, NextResponse } from 'next/server';
import { isAgentRequest } from '@/lib/agent-auth';
import { expirarLigas } from '@/lib/pago-whatsapp';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** Apaga las ligas de una cotización reemplazada o pagada por transferencia. */
export async function POST(req: NextRequest) {
  if (!isAgentRequest(req)) return NextResponse.json({ error: 'agent_token_required' }, { status: 401 });
  const body = await req.json().catch(() => null) as { sesiones?: unknown } | null;
  const sesiones = Array.isArray(body?.sesiones) ? body!.sesiones.map(String).slice(0, 8) : [];
  try {
    const expiradas = await expirarLigas(sesiones);
    return NextResponse.json({ ok: true, expiradas });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 502 });
  }
}
