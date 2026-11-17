import { NextRequest, NextResponse } from 'next/server';
import Stripe from 'stripe';
import {
  BOOKING_ROOMS,
  calcCartSubtotal,
  calcPromoDiscount,
  calcDepositAmount,
  calcNights,
  calcAddonTotals,
  DESAYUNO_PRECIO,
  LATE_CHECKOUT_PRECIO,
  VALID_PROMO_CODES,
  esCodigoCumple,
  normalizarCodigo,
  type CartItem,
  type PromoCode,
} from '@/lib/booking';
import { estadoCodigoCumple } from '@/lib/checkin';
import { getFactoresVigentes } from '@/lib/precios-vigentes';
import { recortarFactores } from '@/lib/precios';
import { excedeLimite, ipDe } from '@/lib/limite';
import { factoresParaMeta } from '@/lib/aviso-reserva';

export const dynamic = 'force-dynamic';

// Monto mínimo que Stripe acepta en MXN (en centavos) — evita PI de $0/$1.
const MIN_AMOUNT_CENTS = 1000; // $10 MXN

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { cart, checkin, checkout, promoCode, customerEmail, customerName, bookingDetails, addons } = body;

    // ── Validación servidor: el precio se calcula AQUÍ, nunca se confía en el cliente ──
    if (!Array.isArray(cart) || cart.length === 0 || !checkin || !checkout) {
      return NextResponse.json({ error: 'cart, checkin y checkout son requeridos' }, { status: 400 });
    }

    // Sanear el carrito contra el catálogo real de habitaciones
    const cleanCart: CartItem[] = [];
    for (const item of cart) {
      const room = BOOKING_ROOMS.find(r => r.id === Number(item?.roomId));
      if (!room) continue;
      const guestCount = Math.max(1, Math.min(Number(item?.guestCount) || 1, room.maxGuests));
      cleanCart.push({ roomId: room.id, guestCount });
    }
    if (cleanCart.length === 0) {
      return NextResponse.json({ error: 'Carrito inválido' }, { status: 400 });
    }

    const nights = calcNights(checkin, checkout);
    if (nights <= 0) {
      return NextResponse.json({ error: 'Fechas inválidas' }, { status: 400 });
    }

    // Precios dinámicos: SIEMPRE los del servidor. El cliente no manda factores,
    // y los que devolvemos abajo son los que el navegador debe mostrar, para que
    // lo que se ve y lo que se cobra no puedan separarse.
    const vigentes = await getFactoresVigentes();
    const factores = vigentes.activo ? recortarFactores(vigentes.factores, checkin, checkout) : {};
    const subtotal = calcCartSubtotal(cleanCart, checkin, checkout, factores);
    // Cuánto cambió el precio dinámico esta reserva, en pesos, frente al precio
    // de lista. Se guarda la DIFERENCIA y no las dos cifras porque el total que
    // acaba en la hoja incluye add-ons y promo: sumar diferencias es la única
    // cuenta que no se contamina. Positivo = cobró más; negativo = cobró menos.
    const deltaPrecioDinamico = Math.round(
      subtotal - calcCartSubtotal(cleanCart, checkin, checkout),
    );

    // Validar y aplicar promo SOLO si el servidor la reconoce
    let discount = 0;
    let appliedPromo: PromoCode | null = null;
    if (promoCode) {
      const upper = normalizarCodigo(String(promoCode)) as PromoCode;
      if (VALID_PROMO_CODES.includes(upper)) {
        discount = calcPromoDiscount(upper, cleanCart, checkin, checkout, nights, factores);
        appliedPromo = upper;
      } else if (esCodigoCumple(upper)) {
        // El de cumpleaños (CUMPLE-XXXXX) solo cuenta si la hoja dice que sigue
        // vigente y sin usar; se marca como usado al confirmar el pago.
        // Este endpoint es público y confirma si un código existe: límite por IP.
        if (excedeLimite(`cumple-pi:${ipDe(req)}`, 20, 10 * 60_000)) {
          return NextResponse.json({ error: 'demasiados_intentos', mensaje: 'Demasiados intentos. Espera unos minutos e inténtalo de nuevo.' }, { status: 429 });
        }
        let estado: Awaited<ReturnType<typeof estadoCodigoCumple>>;
        try {
          // Lectura fresca: aquí se decide cuánto se cobra.
          estado = await estadoCodigoCumple(upper, undefined, { fresco: true });
        } catch (e: any) {
          // Sin poder confirmarlo NO se cobra con descuento a ciegas ni sin él a espaldas
          // del huésped: se le pide reintentar o quitar el código.
          console.error('❌ create-payment-intent: no se pudo validar el código de cumpleaños:', e?.message || e);
          return NextResponse.json({
            error: 'codigo_no_verificable',
            mensaje: 'No pudimos validar tu código en este momento. Inténtalo en un minuto o continúa sin el código.',
          }, { status: 503 });
        }
        if (estado !== 'vigente') {
          // Antes se ignoraba en silencio y la pantalla seguía mostrando el descuento
          // mientras Stripe cobraba el precio completo.
          return NextResponse.json({
            error: 'codigo_no_vigente',
            mensaje: estado === 'usado' ? 'Tu código de cumpleaños ya se usó.' : estado === 'vencido' ? 'Tu código de cumpleaños ya venció.' : 'Tu código de cumpleaños no es válido.',
          }, { status: 409 });
        }
        discount = calcPromoDiscount(upper, cleanCart, checkin, checkout, nights, factores);
        appliedPromo = upper;
      }
    }

    // Add-ons. El desayuno se cobra por persona: nunca a menos adultos de los que
    // ya van asignados a las habitaciones (eso sí lo validó el servidor).
    const adultosCarrito = cleanCart.reduce((s, c) => s + c.guestCount, 0);
    const adults = Math.max(adultosCarrito, Math.min(Number(bookingDetails?.adults) || 0, 40));
    const children = Math.max(0, Math.min(Number(bookingDetails?.children ?? bookingDetails?.minors) || 0, 20));
    const stayBase = Math.max(0, subtotal - discount);
    const addonTotals = calcAddonTotals(
      {
        desayuno: addons?.desayuno === true,
        cancelacionFlexible: addons?.cancelacionFlexible === true,
        lateCheckout: addons?.lateCheckout === true,
      },
      adults + children, nights, stayBase, cleanCart.length,
    );

    const stayTotal = stayBase + addonTotals.total;
    const deposit = calcDepositAmount(stayTotal, nights);
    const pending = stayTotal - deposit;
    const isDeposit = nights >= 2;

    const amountCents = Math.round(deposit * 100);
    if (amountCents < MIN_AMOUNT_CENTS) {
      return NextResponse.json({ error: 'El monto calculado es inválido' }, { status: 400 });
    }

    // Resumen compacto del carrito para que el webhook pueda reconstruir la reserva
    const roomsMeta = cleanCart
      .map(c => `${BOOKING_ROOMS.find(r => r.id === c.roomId)!.name}:${c.guestCount}`)
      .join('|')
      .slice(0, 480);

    // Se crea aquí y no al entrar: si falta la llave, el error sale como JSON (antes
    // era un 500 vacío) y las validaciones de arriba (códigos, fechas) corren igual.
    const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!);
    const paymentIntent = await stripe.paymentIntents.create({
      amount: amountCents,
      currency: 'mxn',
      automatic_payment_methods: { enabled: true },
      description: `Reserva Hotel Paraíso Encantado - ${customerName || ''}`,
      receipt_email: customerEmail || undefined,
      metadata: {
        // Montos AUTORITATIVOS calculados en servidor (fuente de verdad para confirmación)
        stayTotal: String(stayTotal),
        // Diferencia en pesos entre lo que cobró el precio dinámico y el precio
        // de lista, solo habitaciones. Es la cifra que mide si esto sirve.
        dynamicPriceDelta: String(deltaPrecioDinamico),
        depositPaid: String(deposit),
        pending: String(pending),
        isDeposit: String(isDeposit),
        promoCode: appliedPromo || '',
        promoDiscount: String(Math.round(discount)),
        checkin: String(checkin),
        checkout: String(checkout),
        nights: String(nights),
        adults: String(adults),
        children: String(children),
        // Add-ons (0 = no lo pidió). Con esto la confirmación y el webhook
        // reconstruyen los extras sin confiar en el navegador.
        desayunoPersonas: String(addonTotals.desayunoPersonas),
        desayunoPrecio: String(DESAYUNO_PRECIO),
        desayunoTotal: String(addonTotals.desayuno),
        lateCheckoutHabitaciones: String(addonTotals.lateCheckoutHabitaciones),
        lateCheckoutPrecio: String(LATE_CHECKOUT_PRECIO),
        lateCheckoutTotal: String(addonTotals.lateCheckout),
        cancelacionFlexible: String(addonTotals.cancelacionFlexible),
        rooms: roomsMeta,
        // Precio dinámico de ESAS noches al momento de cobrar («fecha:factor;…»): con esto
        // el aviso a los dueños desglosa el precio exacto de cada noche (lib/aviso-reserva.ts).
        factores: factoresParaMeta(factores),
        customerEmail: customerEmail || '',
        customerName: customerName || '',
      },
    });

    return NextResponse.json({
      clientSecret: paymentIntent.client_secret,
      paymentIntentId: paymentIntent.id,
      // Devolvemos los montos del servidor para que el cliente muestre lo correcto
      stayTotal,
      depositPaid: deposit,
      pending,
      isDeposit,
      factores,
      // Lo que el servidor sí aplicó: la pantalla de pago lo usa para mostrar
      // exactamente lo que Stripe va a cobrar.
      promoCode: appliedPromo || '',
      promoDiscount: Math.round(discount),
    });
  } catch (e: any) {
    console.error('❌ create-payment-intent error:', e.message, '| STRIPE_KEY_SET:', !!process.env.STRIPE_SECRET_KEY, '| STRIPE_KEY_PREFIX:', process.env.STRIPE_SECRET_KEY?.slice(0, 7));
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
