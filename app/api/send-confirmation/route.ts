import { NextRequest, NextResponse } from 'next/server';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { Resend } from 'resend';
import Stripe from 'stripe';
import { addBookingToSheet, blockDates, removeTemporaryBlock, findConfirmationByPaymentIntent } from '@/lib/sheets';
import { markIncompleteAsBooked } from '@/lib/abandoned';
import { marcarCodigoUsado } from '@/lib/checkin';
import { avisarReservaWeb } from '@/lib/aviso-duenos';
import { buildEmailHtml } from '@/lib/email';
import { extrasDesdeStripe, joinNotas } from '@/lib/notas';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const resend = process.env.RESEND_API_KEY ? new Resend(process.env.RESEND_API_KEY) : null;
  try {
    const body = await req.json();
    const { email, customerName, customerPhone, notes, total, paymentIntentId,
            bookingDetails, rooms, howDidYouHear, sessionId,
            amountPaid, amountPending, isDeposit } = body;

    // ── 0. VERIFICAR EL PAGO CON STRIPE (no confiar en el cliente) ──────────────
    // Sin un PaymentIntent realmente pagado NO se crea reserva ni se bloquean fechas.
    if (!paymentIntentId) {
      return NextResponse.json({ error: 'paymentIntentId requerido' }, { status: 400 });
    }
    const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!);
    let pi: Stripe.PaymentIntent;
    try {
      pi = await stripe.paymentIntents.retrieve(paymentIntentId);
    } catch {
      return NextResponse.json({ error: 'Pago no encontrado' }, { status: 402 });
    }
    if (pi.status !== 'succeeded') {
      return NextResponse.json({ error: `Pago no completado (estado: ${pi.status})` }, { status: 402 });
    }

    // ── 1. IDEMPOTENCIA: si ya existe la reserva para este pago, no duplicar ─────
    const existing = await findConfirmationByPaymentIntent(pi.id);
    if (existing) {
      console.log(`↩️  Reserva ya existe para ${pi.id} → ${existing} (no se duplica)`);
      // Si la primera vez falló el aviso a la hoja, el código de cumpleaños quedaría
      // reutilizable para siempre: se reintenta aquí (es idempotente por folio).
      if (pi.metadata?.promoCode) {
        await marcarCodigoUsado(pi.metadata.promoCode, existing)
          .catch((e: any) => console.error('❌ marcarCodigoUsado (reintento):', e.message));
      }
      return NextResponse.json({ status: 'ok', confirmationNumber: existing, duplicate: true });
    }

    // ── 2. Montos AUTORITATIVOS desde la metadata del PI (los puso el servidor) ──
    const md = pi.metadata || {};
    const paidReal = (pi.amount_received ?? pi.amount) / 100; // lo realmente cobrado
    const stayTotal = Number(md.stayTotal) || Number(total) || paidReal;
    const depositPaid = Number(md.depositPaid) || (Number(amountPaid) || paidReal);
    const pending = Number(md.pending) ?? (Number(amountPending) || 0);
    const isDepositFinal = md.isDeposit ? md.isDeposit === 'true' : Boolean(isDeposit);

    const checkin  = bookingDetails?.checkin  || bookingDetails?.checkin_date  || md.checkin  || null;
    const checkout = bookingDetails?.checkout || bookingDetails?.checkout_date || md.checkout || null;
    const adults   = Number(bookingDetails?.adults ?? bookingDetails?.guests ?? md.adults ?? 1) || 1;
    const minors   = Number(bookingDetails?.minors ?? bookingDetails?.children ?? md.children ?? 0) || 0;
    const guests   = adults + minors;
    const normalizedRooms = Array.isArray(rooms) ? rooms : [];

    let nights = Number(bookingDetails?.nights);
    if (!Number.isFinite(nights) || nights <= 0) {
      if (checkin && checkout) {
        const ms = new Date(checkout + 'T00:00:00').getTime() - new Date(checkin + 'T00:00:00').getTime();
        nights = ms > 0 ? Math.round(ms / 86400000) : 1;
      } else { nights = 1; }
    }

    // Desayuno / cancelación flexible: salen de la metadata del cobro (los calculó
    // el servidor), no del navegador. Van a la hoja en la sección ||EXTRAS|| de
    // las notas, igual que los extras que se capturan desde el panel.
    const extras = extrasDesdeStripe(md, nights);

    // 3. Número de confirmación
    const confirmationNumber = 'PE' + Date.now().toString(36).toUpperCase();

    // 4. Datos de la reserva
    const bookingData = {
      confirmation_number: confirmationNumber,
      customer_name: customerName,
      customer_phone: customerPhone || 'N/A',
      email,
      total: Math.round(stayTotal),
      anticipo: Math.round(depositPaid),
      payment_intent_id: pi.id,
      booking_details: {
        ...bookingDetails, checkin, checkout,
        checkin_date: checkin, checkout_date: checkout,
        nights, guests, adults, minors, children: minors,
        notes: joinNotas({ cliente: notes || '', extras }),
      },
      rooms: normalizedRooms,
      how_did_you_hear: howDidYouHear || '',
      promo_code: md.promoCode || '',
      promo_discount: Number(md.promoDiscount) || 0,
      // Del PaymentIntent, no del navegador: es una cifra de medición y tiene
      // que venir de la misma fuente que el monto cobrado.
      delta_precio_dinamico: Number(md.dynamicPriceDelta) || 0,
      created_at: new Date().toISOString(),
    };

    // 5. Google Sheets — SIEMPRE (base de datos principal)
    try { await addBookingToSheet(bookingData); } catch (e: any) {
      console.error('❌ addBookingToSheet:', e.message);
    }

    // 6. Bloquear fechas
    try {
      if (checkin && checkout && normalizedRooms.length > 0) {
        await blockDates(checkin, checkout, normalizedRooms);
      }
    } catch (e: any) { console.error('❌ blockDates:', e.message); }

    // 7. Remover bloqueo temporal
    try {
      if (sessionId) await removeTemporaryBlock(sessionId);
    } catch (e: any) { console.error('❌ removeTemporaryBlock:', e.message); }

    // 7b. Cerrar la reserva incompleta: ya pagó, no debe recibir el correo
    // de recuperación de carrito.
    markIncompleteAsBooked({ sessionId, email, checkin: checkin ?? undefined })
      .catch((e: any) => console.error('❌ markIncompleteAsBooked:', e.message));

    // 7c. Código de cumpleaños: de un solo uso (el webhook hace lo mismo; es idempotente por folio).
    if (md.promoCode) {
      await marcarCodigoUsado(md.promoCode, confirmationNumber)
        .catch((e: any) => console.error('❌ marcarCodigoUsado:', e.message));
    }

    // 8. Email (opcional)
    if (!resend) {
      console.warn('⚠️ RESEND_API_KEY no configurada — email omitido');
    } else {
      try {
        if (!email || !email.includes('@')) throw new Error('Email del cliente inválido');

        const html = buildEmailHtml({
          customerName, confirmationNumber, paymentIntentId: pi.id,
          checkin: checkin ?? undefined, checkout: checkout ?? undefined,
          nights, guests, adults, minors,
          rooms: normalizedRooms, total: stayTotal,
          extras,
          amountPaid: depositPaid,
          amountPending: pending,
          isDeposit: isDepositFinal,
          notas: notes || undefined,
          promoCode: md.promoCode || undefined,
          promoDiscount: Number(md.promoDiscount) || undefined,
        });

        // Guía de bienvenida adjunta desde la confirmación: el huésped la tiene
        // desde que reserva y no hasta el día de llegada. Si el archivo no está,
        // el correo sale igual — nunca vale la pena perder una confirmación por
        // un adjunto.
        let welcomePdf: Buffer | null = null;
        try {
          welcomePdf = Buffer.from(await readFile(path.join(process.cwd(), 'public', 'guia-bienvenida.pdf')));
        } catch (e: any) {
          console.warn('⚠️ Guía de bienvenida no adjuntada:', e?.message);
        }

        const from    = process.env.RESEND_FROM || 'reservas@paraisoencantado.com';
        // Los dueños ya no reciben copia oculta de este correo: les llega su propio
        // resumen con el desglose (paso 9, lib/aviso-duenos.ts).

        // Resend v4: errors are returned in the response object, NOT thrown
        const { data, error: resendError } = await resend.emails.send({
          from,
          to: [email],
          subject: `Tu estadía está confirmada — ${confirmationNumber}`,
          html,
          ...(welcomePdf ? {
            attachments: [{
              filename: 'Guia-de-Bienvenida-Paraiso-Encantado.pdf',
              content: welcomePdf,
            }],
          } : {}),
        });

        if (resendError) {
          console.error(`❌ Resend error: ${resendError.message} | from=${from} | to=${email}`);
        } else {
          console.log(`✅ Email enviado | id=${data?.id} | to=${email} | cn=${confirmationNumber}`);
        }
      } catch (e: any) {
        console.error('❌ Email exception:', e.message);
      }
    }

    // 9. Aviso a los dueños (correo con el desglose por noche) y al grupo Control Hotel
    //    (WhatsApp, vía el bot). Best-effort: nunca rompe la confirmación al cliente.
    await avisarReservaWeb(md, {
      folio: confirmationNumber,
      nombre: customerName,
      telefono: customerPhone || '',
      email,
      notas: notes || '',
      comoNosConocio: howDidYouHear || '',
      paymentIntentId: pi.id,
    }).catch((e: any) => console.warn('⚠️ aviso de reserva omitido:', e?.message));

    return NextResponse.json({ status: 'ok', confirmationNumber });
  } catch (e: any) {
    console.error('❌ send-confirmation crítico:', e.message);
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
