import { NextRequest, NextResponse } from 'next/server';
import { isAgentRequest } from '@/lib/agent-auth';
import { buildBookingHtml, imagenesDeSuites, calcCancelDate72h, fmtDateFull } from '@/lib/booking-html';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * HTML del PDF de cotización o confirmación para Camila, con EL MISMO diseño que el PDF
 * del panel (buildBookingHtml). El bot lo imprime a PDF con su Chromium. Solo con token.
 */
type Liga = { url: string; monto: number } | null;
export async function POST(req: NextRequest) {
  if (!isAgentRequest(req)) return NextResponse.json({ error: 'agent_token_required' }, { status: 401 });
  const b = (await req.json().catch(() => null)) as Record<string, any> | null;
  const ymd = /^\d{4}-\d{2}-\d{2}$/;
  if (!b || (b.tipo !== 'cotizacion' && b.tipo !== 'confirmacion')) return NextResponse.json({ error: 'tipo inválido' }, { status: 400 });
  if (!/^WA-[A-Z0-9]{4,20}$/.test(String(b.folio || ''))) return NextResponse.json({ error: 'folio inválido' }, { status: 400 });
  if (!ymd.test(String(b.checkin)) || !ymd.test(String(b.checkout))) return NextResponse.json({ error: 'fechas inválidas' }, { status: 400 });
  const suites: string[] = (Array.isArray(b.suites) ? b.suites : []).map(String).filter(Boolean).slice(0, 13);
  if (!suites.length) return NextResponse.json({ error: 'sin suites' }, { status: 400 });

  const num = (n: unknown) => Math.max(0, Math.round(Number(n) || 0));
  const liga = (l: any): Liga => (l && typeof l.url === 'string' && /^https?:\/\//.test(l.url) ? { url: l.url, monto: num(l.monto) } : null);
  // Fotos desde la página (en local, la del localhost).
  const base = process.env.NODE_ENV === 'production' ? 'https://www.paraisoencantado.com' : req.nextUrl.origin;
  const total = num(b.total);
  const anticipo = num(b.anticipo);

  const html = buildBookingHtml({
    modo: b.tipo,
    confirmacion: String(b.folio),
    cliente: String(b.cliente || '').slice(0, 80),
    suites,
    checkin: String(b.checkin),
    checkout: String(b.checkout),
    noches: num(b.noches) || 1,
    huespedes: num(b.huespedes) || 1,
    total,
    anticipo,
    restante: Math.max(0, total - anticipo),
    cancelDateStr: calcCancelDate72h(String(b.checkin)),
    fechaLimiteStr: fmtDateFull(String(b.checkin)),
    ...imagenesDeSuites(suites, base, { optimizar: true }),
    forPrint: false,
    pago: {
      ligaAnticipo: liga(b.pago?.ligaAnticipo),
      ligaTotal: liga(b.pago?.ligaTotal),
      banco: b.pago?.banco ? {
        banco: String(b.pago.banco.banco || ''), titular: String(b.pago.banco.titular || ''),
        clabe: String(b.pago.banco.clabe || ''), cuenta: String(b.pago.banco.cuenta || ''),
      } : null,
      apartadoHasta: b.pago?.apartadoHasta ? String(b.pago.apartadoHasta).slice(0, 80) : null,
      metodo: b.pago?.metodo ? String(b.pago.metodo).slice(0, 30) : null,
    },
  });
  return new NextResponse(html, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}
