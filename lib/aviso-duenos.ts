/**
 * aviso-duenos.ts — SOLO SERVIDOR. Avisa de una reserva web a los dueños (correo) y al
 * grupo Control Hotel (WhatsApp, vía el bot), las dos cosas con el desglose de
 * lib/aviso-reserva.ts. Lo llaman send-confirmation y el webhook de Stripe; el que llega
 * segundo sale antes (la reserva ya existe), y la llave de idempotencia de Resend cubre
 * el caso de que lleguen los dos al mismo tiempo.
 *
 * Best-effort: nada de esto debe romper la confirmación al huésped.
 */
import { Resend } from 'resend';
import { notifyBotOfWebBooking } from '@/lib/notify-bot';
import { getFactoresVigentes } from '@/lib/precios-vigentes';
import { recortarFactores, type FactoresPorFecha } from '@/lib/precios';
import {
  avisoDuenosAsunto, avisoDuenosHtml, avisoDuenosTexto, avisoParaBot, desgloseReserva,
  destinatariosDuenos, type DatosHuesped, type MetaPago,
} from '@/lib/aviso-reserva';

export async function avisarReservaWeb(meta: MetaPago, huesped: DatosHuesped): Promise<void> {
  // Pagos anteriores a este cambio no guardaron sus factores: se usan los de hoy (el aviso lo dice).
  let respaldo: FactoresPorFecha | undefined;
  if (meta.factores === undefined && meta.checkin && meta.checkout) {
    try {
      const v = await getFactoresVigentes();
      respaldo = v.activo ? recortarFactores(v.factores, meta.checkin, meta.checkout) : {};
    } catch { respaldo = {}; }
  }
  const d = desgloseReserva(meta, huesped, respaldo);

  // 1. Correo a los dueños
  const para = destinatariosDuenos();
  if (process.env.RESEND_API_KEY && para.length) {
    try {
      const resend = new Resend(process.env.RESEND_API_KEY);
      const { data, error } = await resend.emails.send({
        from: process.env.RESEND_FROM || 'reservas@paraisoencantado.com',
        to: para,
        subject: avisoDuenosAsunto(d),
        html: avisoDuenosHtml(d),
        text: avisoDuenosTexto(d),
      }, { idempotencyKey: `aviso-duenos:${huesped.paymentIntentId || huesped.folio}` });
      if (error) console.error(`❌ aviso a dueños ${huesped.folio}: ${error.message}`);
      else console.log(`📨 aviso a dueños ${huesped.folio} → ${para.length} correo(s) | id=${data?.id}`);
    } catch (e: any) {
      console.error(`❌ aviso a dueños ${huesped.folio}:`, e?.message || e);
    }
  } else {
    console.warn(`⚠️ aviso a dueños ${huesped.folio} omitido (sin RESEND_API_KEY o sin destinatarios)`);
  }

  // 2. Grupo de WhatsApp (el bot imprime el desglose tal cual)
  try {
    await notifyBotOfWebBooking(avisoParaBot(d));
  } catch (e: any) {
    console.warn(`⚠️ aviso al grupo (WhatsApp) ${huesped.folio} omitido:`, e?.message);
  }
}
