import { NextRequest, NextResponse } from 'next/server';
import { saveFeedback } from '@/lib/email-tracking';
import { excedeLimite, ipDe } from '@/lib/limite';

export const dynamic = 'force-dynamic';

// GET /api/feedback?conf=PE-M-XXX&rating=5
// El huésped hace clic en una estrella del email de encuesta
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const conf   = (searchParams.get('conf')?.trim() || '').slice(0, 40);
  const rating = parseInt(searchParams.get('rating') || '0');

  if (!conf || rating < 1 || rating > 5 || excedeLimite(`feedback:${ipDe(req)}`, 30, 10 * 60_000)) {
    return NextResponse.redirect(new URL('/gracias-por-tu-opinion', req.url));
  }

  const ip = ipDe(req);

  try {
    // parcial = true: una liga de estrella (vieja, o abierta por un antivirus de correo)
    // nunca debe reemplazar una encuesta que el huésped ya contestó completa.
    await saveFeedback(conf, rating, '', ip, undefined, true);
  } catch (e) {
    console.error('[feedback GET] error saving:', e);
  }

  const redirectUrl = new URL('/gracias-por-tu-opinion', req.url);
  redirectUrl.searchParams.set('conf', conf);
  redirectUrl.searchParams.set('rating', String(rating));
  return NextResponse.redirect(redirectUrl);
}

// POST /api/feedback   { conf, rating, comment }
// El huésped envía un comentario escrito desde la página de agradecimiento
export async function POST(req: NextRequest) {
  try {
    // `parcial`: solo la estrella, guardada al primer toque en /encuesta para no
    // perderla si el huésped no termina. La encuesta completa reemplaza esa fila.
    if (excedeLimite(`feedback:${ipDe(req)}`, 30, 10 * 60_000)) {
      return NextResponse.json({ error: 'Demasiados intentos. Espera unos minutos.' }, { status: 429 });
    }
    const { conf, rating, comment, detalle, parcial } = await req.json();
    // El folio NO es obligatorio: si alguien abre /encuesta sin él (un enlace
    // reenviado, un correo viejo), perder su respuesta es peor que guardarla sin
    // identificar. Lo que sí se exige es una calificación: sin eso no hay dato.
    const folio = String(conf || '').trim().slice(0, 40) || '(sin folio)';
    const estrellas = Number(rating) || 0;
    if (estrellas < 1 || estrellas > 5) {
      return NextResponse.json({ error: 'Falta la calificación' }, { status: 400 });
    }
    const ip = ipDe(req);
    const clamp = (v: unknown) => {
      const n = Number(v);
      return n >= 1 && n <= 5 ? Math.round(n) : undefined;
    };
    await saveFeedback(
      folio, estrellas, parcial ? '' : String(comment || '').slice(0, 1000), ip,
      detalle && !parcial ? {
        limpieza: clamp(detalle.limpieza),
        agua: clamp(detalle.agua),
        descanso: clamp(detalle.descanso),
        desayuno: clamp(detalle.desayuno),
        atencion: clamp(detalle.atencion),
        spa: clamp(detalle.spa),
        guia: clamp(detalle.guia),
        llegada: String(detalle.llegada || '').slice(0, 30),
        tour: String(detalle.tour || '').slice(0, 5),
        nps: Number(detalle.nps) >= 0 && Number(detalle.nps) <= 10 ? Math.round(Number(detalle.nps)) : undefined,
      } : undefined,
      parcial === true,
    );
    return NextResponse.json({ ok: true });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
