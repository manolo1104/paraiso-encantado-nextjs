import { NextRequest, NextResponse } from 'next/server';
import { isAgentRequest } from '@/lib/agent-auth';
import { revisarLigas } from '@/lib/pago-whatsapp';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * Camila revisa si ya se pagó alguna liga de su cotización. Si sí, la reserva queda
 * registrada (o se reporta conflicto) y la otra liga se apaga. Idempotente.
 */
export async function POST(req: NextRequest) {
  if (!isAgentRequest(req)) return NextResponse.json({ error: 'agent_token_required' }, { status: 401 });
  const body = await req.json().catch(() => null) as { folio?: string; sesiones?: unknown } | null;
  const folio = String(body?.folio || '');
  const sesiones = Array.isArray(body?.sesiones) ? body!.sesiones.map(String) : [];
  if (!/^WA-[A-Z0-9]{4,20}$/.test(folio) || !sesiones.length) {
    return NextResponse.json({ error: 'folio y sesiones son requeridos' }, { status: 400 });
  }
  try {
    const r = await revisarLigas(folio, sesiones);
    if (r.estado !== 'sin_pago') console.log(`💳 Revisión de pago ${folio}: ${r.estado}`);
    return NextResponse.json(r);
  } catch (e: any) {
    console.error(`❌ revisar pago ${folio}:`, e.message);
    return NextResponse.json({ estado: 'error', mensaje: e.message }, { status: 502 });
  }
}
