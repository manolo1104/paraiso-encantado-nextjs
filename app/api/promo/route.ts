/**
 * GET /api/promo?code=CUMPLE-XXXXX — ¿este código de cumpleaños se puede usar?
 * Lo consulta /reservar al aplicarlo. Solo dice el estado, nunca de quién es.
 * El cobro vuelve a revisarlo por su cuenta (create-payment-intent).
 */
import { NextRequest, NextResponse } from 'next/server';
import { esCodigoCumple, normalizarCodigo, PCT_CUMPLE, VALID_PROMO_CODES, type PromoCode } from '@/lib/booking';
import { estadoCodigoCumple } from '@/lib/checkin';
import { excedeLimite, ipDe } from '@/lib/limite';

export const dynamic = 'force-dynamic';

const MENSAJE: Record<string, string> = {
  usado: '❌ Este código ya se usó.',
  vencido: '❌ Este código ya venció.',
  no_existe: '❌ Código inválido. Verifica e intenta de nuevo.',
};

export async function GET(req: NextRequest) {
  // Límite bajo: sin él se podrían probar códigos a fuerza bruta.
  if (excedeLimite(`promo:${ipDe(req)}`, 15, 10 * 60_000)) {
    return NextResponse.json({ valido: false, error: '❌ Demasiados intentos. Espera unos minutos.' }, { status: 429 });
  }
  const code = normalizarCodigo(req.nextUrl.searchParams.get('code') || '');
  if (VALID_PROMO_CODES.includes(code as PromoCode)) return NextResponse.json({ valido: true, codigo: code });
  if (!esCodigoCumple(code)) return NextResponse.json({ valido: false, error: MENSAJE.no_existe });
  let estado: Awaited<ReturnType<typeof estadoCodigoCumple>>;
  try {
    estado = await estadoCodigoCumple(code);
  } catch (e: any) {
    console.error('[promo] no se pudo leer la hoja de códigos:', e?.message || e);
    return NextResponse.json({ valido: false, error: '⚠️ No pudimos revisar el código ahora. Intenta de nuevo en un minuto.' }, { status: 503 });
  }
  return estado === 'vigente'
    ? NextResponse.json({ valido: true, codigo: code, pct: PCT_CUMPLE })
    : NextResponse.json({ valido: false, error: MENSAJE[estado] });
}
