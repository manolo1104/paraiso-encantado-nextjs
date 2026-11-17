import { NextRequest, NextResponse } from 'next/server';
import { unaALaVez } from '@/lib/una-a-la-vez';
import { Resend } from 'resend';
import { getPendingIncomplete, markRecoverySent, type IncompleteBooking } from '@/lib/abandoned';
import { buildRecoveryEmailHtml, recoverySubject } from '@/lib/email-recovery';
import { decidirRecordatorio } from '@/lib/recuperacion-reglas';

export const dynamic = 'force-dynamic';

const FROM = process.env.RESEND_FROM || 'reservas@paraisoencantado.com';
const SITE = 'https://www.paraisoencantado.com';

// Cuándo sale cada recordatorio (1 h, 3 h, 24 h, 48 h): lib/recuperacion-reglas.ts
const MAX_PER_RUN = 25;

function todayMX(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Mexico_City',
    year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date());
}

/** Enlace que reconstruye el carrito tal como lo dejó el huésped. */
function resumeUrl(b: IncompleteBooking): string {
  const params = new URLSearchParams({
    checkin: b.checkin,
    checkout: b.checkout,
    adults: String(b.adultos || 2),
    recuperar: '1',
  });
  if (b.roomIds) params.set('rooms', b.roomIds);
  // El total que anuncia el correo ya trae el descuento: la liga debe llevar el código
  // para que /reservar lo aplique y el huésped vea lo mismo que le dijimos.
  if (b.promoCode) params.set('promo', b.promoCode);
  return `${SITE}/reservar?${params.toString()}`;
}

// Una corrida a la vez (ver lib/una-a-la-vez.ts).
const correrUna = unaALaVez();

export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const r = await correrUna(() => correr(req));
  if (r === 'ocupado') return NextResponse.json({ ok: false, error: 'Ya hay una corrida en curso' }, { status: 409 });
  return r;
}

async function correr(req: NextRequest) {
  // ?dry=1 dice a quién le tocaría cuál, sin mandar ni escribir nada.
  const dry = req.nextUrl.searchParams.get('dry') === '1';
  if (!process.env.RESEND_API_KEY && !dry) {
    return NextResponse.json({ error: 'RESEND_API_KEY no configurada' }, { status: 500 });
  }

  const resend = new Resend(process.env.RESEND_API_KEY || 're_dry_run');
  const pending = await getPendingIncomplete();
  const hoy = todayMX();
  const ahora = Date.now();

  let sent = 0, skipped = 0, errors = 0;
  const plan: string[] = [];

  for (const b of pending) {
    const decision = decidirRecordatorio(b, ahora, hoy);
    if (!decision) { skipped++; continue; }
    if (sent >= MAX_PER_RUN) break;
    const variant = decision.enviar;
    if (dry) {
      plan.push(`#${variant} → ${b.email.slice(0, 4)}*** (${b.checkin})${decision.saltar.length ? ` salta ${decision.saltar.join(',')}` : ''}`);
      sent++;
      continue;
    }

    const data = {
      nombre: b.nombre,
      checkin: b.checkin,
      checkout: b.checkout,
      noches: b.noches,
      habitaciones: b.habitaciones,
      total: b.total,
      pagaHoy: b.pagaHoy,
      resumeUrl: resumeUrl(b),
      variant,
    };

    try {
      const { error } = await resend.emails.send({
        from: FROM,
        to: [b.email],
        subject: recoverySubject(data),
        html: buildRecoveryEmailHtml(data),
      }, { idempotencyKey: `rec${variant}:${b.sessionId || b.row}:${b.email.toLowerCase()}` });
      if (error) {
        console.error(`❌ recuperacion Resend: ${error.message} | to=${b.email.slice(0, 4)}***`);
        errors++;
        // Dirección que Resend rechaza por inválida (p. ej. de prueba): no se reintenta
        // cada 30 min; se dan por saltados este y los recordatorios que faltan.
        if (error.name === 'validation_error' || /invalid/i.test(error.message)) {
          for (let n = variant; n <= 4; n++) {
            await markRecoverySent(b.row, n as 1 | 2 | 3 | 4, 'saltado').catch(() => {});
          }
        }
        continue;
      }
      // Se marca DESPUÉS del envío: si el proceso muere antes, el peor caso es
      // repetir un correo, no perderlo en silencio.
      await markRecoverySent(b.row, variant);
      for (const n of decision.saltar) await markRecoverySent(b.row, n, 'saltado');
      sent++;
      console.log(`📧 recuperacion #${variant} → ${b.email.slice(0, 4)}*** (${b.checkin})`);
    } catch (e: any) {
      console.error('❌ recuperacion:', e.message);
      errors++;
    }
  }

  return NextResponse.json({ ok: true, dry, candidatos: pending.length, sent, skipped, errors, ...(dry ? { plan } : {}) });
}
