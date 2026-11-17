/**
 * /api/cron/cumpleanos — felicitación con código de 20% (pedido del dueño, 13 nov 2026).
 *
 * A quién: quien dio su fecha de nacimiento en el check-in y marcó la casilla de
 * promociones en su check-in MÁS RECIENTE, sin haberse dado de baja después.
 * Cuándo: el día de su cumpleaños; si ese día falló el envío, hasta 2 días después
 * (el correo dice «el 12 de marzo fue tu cumpleaños»).
 * Un correo por persona y año: el código se escribe en `CodigosCumple` antes de
 * mandar y se reusa si el envío falla; la marca en EmailsEnviados es `correo:cumple_AÑO`.
 *
 * Lo dispara lib/email-scheduler.ts una vez al día (8:00 MX). `?dry=1` no manda ni escribe.
 */
import { NextRequest, NextResponse } from 'next/server';
import { unaALaVez } from '@/lib/una-a-la-vez';
import { Resend } from 'resend';
import { getEmailsSent, markEmailSent } from '@/lib/email-tracking';
import { buildCumpleEmailHtml, cumpleSubject } from '@/lib/email-sequences';
import { diasDesdeCumple, momentoMX, sumarDias } from '@/lib/checkin-reglas';
import { codigoDelAnio, leerCheckins, ligaBaja, marcarCodigoEnviado, personasParaCumple } from '@/lib/checkin';

export const dynamic = 'force-dynamic';

const FROM = process.env.RESEND_FROM || 'reservas@paraisoencantado.com';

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
  const dry = req.nextUrl.searchParams.get('dry') === '1';
  if (!process.env.RESEND_API_KEY && !dry) {
    return NextResponse.json({ error: 'RESEND_API_KEY no configurada' }, { status: 500 });
  }

  const hoy = momentoMX().fecha;
  let checkins: Awaited<ReturnType<typeof leerCheckins>>;
  let enviados: Set<string>;
  try {
    [checkins, enviados] = await Promise.all([leerCheckins(), getEmailsSent()]);
  } catch (e: any) {
    console.error('[cron/cumpleanos] no se pudieron leer las hojas; corrida abortada:', e?.message || e);
    return NextResponse.json({ ok: false, error: 'No se pudieron leer las hojas' }, { status: 503 });
  }
  const resend = new Resend(process.env.RESEND_API_KEY || 're_dry_run');

  let enviadosAhora = 0, errores = 0;
  const detalle: string[] = [];

  for (const p of personasParaCumple(checkins)) {
    const atraso = diasDesdeCumple(p.fechaNacimiento, hoy);
    if (atraso === null) continue;
    const fechaCumple = sumarDias(hoy, -atraso);
    const anio = Number(fechaCumple.slice(0, 4));
    const clave = `${p.correo}:cumple_${anio}`;
    if (enviados.has(clave)) continue;

    if (dry) {
      detalle.push(`cumple_${anio} → ${p.correo.slice(0, 4)}*** (${atraso === 0 ? 'hoy' : `hace ${atraso} d`})`);
      enviadosAhora++;
      continue;
    }
    try {
      const codigo = await codigoDelAnio(p.correo, p.nombre, anio);
      if (codigo.enviadoEn) continue; // ya salió (la marca de EmailsEnviados se perdió)
      const { data, error } = await resend.emails.send({
        from: FROM, to: p.correo,
        subject: cumpleSubject(p.nombre),
        html: buildCumpleEmailHtml({
          nombre: p.nombre, codigo: codigo.codigo, venceEl: codigo.venceEl,
          diasAtraso: atraso, fechaCumple, ligaBaja: ligaBaja(p.correo),
        }),
        // Para que Gmail/Outlook muestren «Cancelar suscripción»: la baja pide un POST.
        headers: {
          'List-Unsubscribe': `<${ligaBaja(p.correo)}>`,
          'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
        },
      }, { idempotencyKey: `cumple_${anio}:${p.correo}` });
      if (error) { errores++; detalle.push(`✗ ${p.correo.slice(0, 4)}***: ${error.message}`); continue; }
      await marcarCodigoEnviado(codigo);
      await markEmailSent({
        confirmacion: p.correo, emailType: `cumple_${anio}`, enviadoAt: new Date().toISOString(),
        emailDestino: p.correo, resendId: data?.id || '',
      });
      enviadosAhora++;
      detalle.push(`✓ ${codigo.codigo} → ${p.correo.slice(0, 4)}***`);
    } catch (e: any) {
      errores++;
      detalle.push(`✗ ${p.correo.slice(0, 4)}***: ${e?.message || e}`);
    }
  }

  if (enviadosAhora || errores) console.log(`[cron/cumpleanos] ${dry ? 'ENSAYO ' : ''}${detalle.join(' · ')}`);
  return NextResponse.json({ ok: true, dry, hoy, enviados: enviadosAhora, errores, detalle });
}
