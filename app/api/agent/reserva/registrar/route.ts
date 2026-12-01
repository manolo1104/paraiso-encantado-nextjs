import { NextRequest, NextResponse } from 'next/server';
import { isAgentRequest } from '@/lib/agent-auth';
import { registrarReservaEnHoja, validarDatosLigas } from '@/lib/pago-whatsapp';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * Camila registra una reserva pagada por transferencia u OXXO (el /recibido de Mario, el
 * /confirmar o una confirmación que detectó en la plática): fila en Reservas con el folio
 * WA-…, noches bloqueadas y apartado suelto. Idempotente por folio. Solo con token.
 */
export async function POST(req: NextRequest) {
  if (!isAgentRequest(req)) return NextResponse.json({ error: 'agent_token_required' }, { status: 401 });
  const b = (await req.json().catch(() => null)) as Record<string, any> | null;
  // Mismas validaciones que las ligas (folio, fechas, habitaciones, montos).
  const d = validarDatosLigas({ ...b, anticipo: Math.max(10, Math.min(Number(b?.total) || 0, Number(b?.pagado) || 0)) });
  if (typeof d === 'string') return NextResponse.json({ error: d }, { status: 400 });
  const pagado = Math.max(0, Math.round(Number(b?.pagado) || 0));
  const metodo = String(b?.metodo || 'transferencia').replace(/[^\p{L}\s]/gu, '').slice(0, 30) || 'transferencia';
  const quien = String(b?.confirmadoPor || '').slice(0, 60);
  const r = await registrarReservaEnHoja({
    folio: d.folio, cliente: d.cliente, telefono: d.telefono, email: d.email,
    habitaciones: d.habitaciones, checkin: d.checkin, checkout: d.checkout,
    noches: d.noches, personas: d.personas, total: d.total, pagado,
    referencia: `${metodo.toUpperCase().replace(/\s+/g, '-')}-${d.folio}`,
    nota: `Reserva por WhatsApp (Camila). Pagó $${pagado.toLocaleString('es-MX')} por ${metodo}${quien ? `; confirmó ${quien}` : ''}.`,
  });
  console.log(`🧾 Registro de ${d.folio} (${metodo}): ${r.estado}`);
  return NextResponse.json(r, { status: r.estado === 'error' ? 502 : 200 });
}
