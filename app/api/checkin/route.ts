/**
 * POST /api/checkin — guarda el check-in previo de una reserva.
 * Pública a propósito (fuera de /api/admin): la protege la firma de la liga
 * (lib/checkin.ts), una trampa para robots y un límite por IP.
 */
import { NextRequest, NextResponse } from 'next/server';
import { getAllBookings } from '@/lib/admin/sheets-admin';
import { folioDeToken, guardarCheckin } from '@/lib/checkin';
import { momentoMX, validarRespuestas } from '@/lib/checkin-reglas';
import { excedeLimite, ipDe } from '@/lib/limite';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  if (excedeLimite(`checkin:${ipDe(req)}`, 10, 60_000)) {
    return NextResponse.json({ error: 'Demasiados intentos. Espera un minuto.' }, { status: 429 });
  }
  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return NextResponse.json({ error: 'Datos inválidos' }, { status: 400 }); }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return NextResponse.json({ error: 'Datos inválidos' }, { status: 400 });

  // Campo invisible: una persona nunca lo llena. Se contesta «ok» para no darle pistas al robot.
  if (String(body.sitio || '').trim()) return NextResponse.json({ ok: true });

  const folio = folioDeToken(String(body.token || ''));
  if (!folio) return NextResponse.json({ error: 'Este enlace no es válido.' }, { status: 403 });

  const todas = await getAllBookings();
  const reserva = todas.find(b => b.confirmacion === folio);
  if (!reserva || reserva.estado === 'CANCELADA') {
    return NextResponse.json({ error: 'No encontramos esta reserva. Escríbenos por WhatsApp.' }, { status: 404 });
  }

  const v = validarRespuestas(body, momentoMX().fecha, !reserva.comoNosConocio);
  if (!v.ok) return NextResponse.json({ error: `Te falta: ${v.faltan.join(', ')}.`, faltan: v.faltan }, { status: 400 });

  // Si reservó varias suites por separado para la misma llegada, el check-in
  // vale para todas (el cron le manda un solo correo por grupo).
  const correo = (reserva.email || '').trim().toLowerCase();
  const grupo = correo.includes('@')
    ? todas.filter(b => b.estado !== 'CANCELADA' && b.checkin === reserva.checkin && (b.email || '').trim().toLowerCase() === correo)
    : [reserva];
  const folios = [...new Set([folio, ...grupo.map(b => b.confirmacion)])];

  try {
    for (const f of folios) {
      await guardarCheckin(
        { folio: f, correo: reserva.email || '', nombre: reserva.cliente, llegada: reserva.checkin },
        v.datos,
      );
    }
  } catch (e: any) {
    console.error('[checkin] no se pudo guardar:', e?.message || e);
    return NextResponse.json({ error: 'No se pudo guardar. Intenta de nuevo en un momento.' }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
