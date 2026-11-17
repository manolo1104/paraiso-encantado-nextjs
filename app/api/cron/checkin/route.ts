/**
 * /api/cron/checkin — correos de check-in previo (pedido del dueño, 13 nov 2026).
 *
 * 1: el día anterior a la llegada, de 10:00 a 21:00 (o la misma mañana si reservó tarde).
 * 2: el día de llegada de 12:00 a 15:00 (3 h antes de la entrada), solo si no lo hizo.
 * Las reglas viven en lib/checkin-reglas.ts (`correoCheckinQueToca`).
 *
 * Lo dispara lib/checkin-scheduler.ts cada 30 min. Dedup: pestaña EmailsEnviados
 * (`folio:checkin_1` / `folio:checkin_2`). `?dry=1` dice a quién le tocaría, sin mandar.
 */
import { NextRequest, NextResponse } from 'next/server';
import { unaALaVez } from '@/lib/una-a-la-vez';
import { Resend } from 'resend';
import { getAllBookings } from '@/lib/admin/sheets-admin';
import { getEmailsSentConFecha, markEmailSent } from '@/lib/email-tracking';
import { buildCheckinEmailHtml, checkinEmailText, checkinSubject } from '@/lib/email-sequences';
import { correoCheckinQueToca, momentoMX, sumarDias } from '@/lib/checkin-reglas';
import { leerCheckins, ligaCheckin } from '@/lib/checkin';

export const dynamic = 'force-dynamic';

const FROM = process.env.RESEND_FROM || 'reservas@paraisoencantado.com';
const MAX_POR_CORRIDA = 25;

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

  // Solo en ensayo: `&ahora=2026-11-20T12:10` (hora de México) simula otro momento.
  const simulado = dry ? req.nextUrl.searchParams.get('ahora') : null;
  const fechaSim = simulado ? new Date(`${simulado}:00-06:00`) : null;
  const usarSim = fechaSim && !isNaN(fechaSim.getTime());
  const ahora = momentoMX(usarSim ? fechaSim! : new Date());
  const ahoraMs = usarSim ? fechaSim!.getTime() : Date.now();
  // Solo importan las llegadas de hoy y mañana.
  const fechas = new Set([ahora.fecha, sumarDias(ahora.fecha, 1)]);

  let reservas: Awaited<ReturnType<typeof getAllBookings>>;
  let enviados: Awaited<ReturnType<typeof getEmailsSentConFecha>>;
  let checkins: Awaited<ReturnType<typeof leerCheckins>>;
  try {
    [reservas, enviados, checkins] = await Promise.all([getAllBookings(), getEmailsSentConFecha(), leerCheckins()]);
  } catch (e: any) {
    // Sin saber a quién ya se le mandó NO se envía nada (antes una lectura fallida
    // se tomaba como «nadie ha recibido nada» y se reenviaba a todos).
    console.error('[cron/checkin] no se pudieron leer las hojas; corrida abortada:', e?.message || e);
    return NextResponse.json({ ok: false, error: 'No se pudieron leer las hojas' }, { status: 503 });
  }
  const hechos = new Set(checkins.filter(c => c.completadoEn).map(c => c.folio));
  const resend = new Resend(process.env.RESEND_API_KEY || 're_dry_run');

  let enviadosAhora = 0, errores = 0;
  const detalle: string[] = [];

  // Quien reservó dos suites por separado para la misma llegada recibe UN correo:
  // se agrupan los folios por correo + fecha de llegada (el check-in se guarda en
  // todos ellos, ver /api/checkin).
  const grupos = new Map<string, typeof reservas>();
  for (const b of reservas) {
    if (!fechas.has(b.checkin) || !b.confirmacion || b.estado === 'CANCELADA') continue;
    const correo = (b.email || '').trim().toLowerCase();
    const clave = correo.includes('@') ? `${correo}|${b.checkin}` : `folio:${b.confirmacion}`;
    const g = grupos.get(clave) || [];
    if (!g.some(x => x.confirmacion === b.confirmacion)) g.push(b);
    grupos.set(clave, g);
  }

  for (const grupo of grupos.values()) {
    if (enviadosAhora >= MAX_POR_CORRIDA) break;
    grupo.sort((x, y) => x.confirmacion.localeCompare(y.confirmacion));
    const b = grupo[0];
    const correo = (b.email || '').trim();
    const enviados1 = grupo.map(x => enviados.get(`${x.confirmacion}:checkin_1`)).filter(Boolean) as string[];
    const toca = correoCheckinQueToca({
      llegada: b.checkin,
      cancelada: false,
      tieneCorreo: correo.includes('@'),
      completado: grupo.some(x => hechos.has(x.confirmacion)),
      enviado1En: enviados1.sort()[0] || null,
      enviado2: grupo.some(x => enviados.has(`${x.confirmacion}:checkin_2`)),
    }, ahora, ahoraMs);
    if (!toca) continue;

    const tipo = toca === 1 ? 'checkin_1' : 'checkin_2';
    const folios = grupo.map(x => x.confirmacion).join('+');
    if (dry) {
      detalle.push(`${tipo} → ${correo.slice(0, 4)}*** (${folios}, llega ${b.checkin})`);
      enviadosAhora++;
      continue;
    }
    try {
      // La liga se firma aquí dentro: sin ADMIN_JWT_SECRET falla ESTE correo, no toda la corrida.
      const datosCorreo = { customerName: b.cliente, checkin: b.checkin, variante: toca, liga: ligaCheckin(b.confirmacion) };
      // Resend v4 no lanza excepción si falla: hay que revisar `error`. La llave de
      // idempotencia evita el doble envío si el aviso a la hoja falla justo después.
      const { data, error } = await resend.emails.send({
        from: FROM, to: correo,
        subject: checkinSubject(b.cliente, toca),
        html: buildCheckinEmailHtml(datosCorreo),
        text: checkinEmailText(datosCorreo),
      }, { idempotencyKey: `${tipo}:${b.confirmacion}` });
      if (error) { errores++; detalle.push(`✗ ${tipo} ${folios}: ${error.message}`); continue; }
      // Se anota en TODOS los folios del grupo: si el primero se cancela después,
      // los demás siguen mostrando que el correo ya salió.
      for (const x of grupo) {
        await markEmailSent({
          confirmacion: x.confirmacion, emailType: tipo, enviadoAt: new Date().toISOString(),
          emailDestino: correo, resendId: data?.id || '',
        });
      }
      enviadosAhora++;
      detalle.push(`✓ ${tipo} ${folios}`);
    } catch (e: any) {
      errores++;
      detalle.push(`✗ ${tipo} ${folios}: ${e?.message || e}`);
    }
  }

  if (enviadosAhora || errores) console.log(`[cron/checkin] ${dry ? 'ENSAYO ' : ''}${detalle.join(' · ')}`);
  return NextResponse.json({ ok: true, dry, hoy: ahora.fecha, enviados: enviadosAhora, errores, detalle });
}
