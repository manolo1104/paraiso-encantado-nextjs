import { CANCELACION_FLEX_REGLA, DESAYUNO_MENU, LATE_CHECKOUT_REGLA } from './booking';
import { extraTotal, type ExtraItem } from './notas';

// Íconos de los correos: PNG en public/email/iconos (se regeneran con
// scripts/generar-iconos-correo.mjs). Nada de emojis ni SVG: Gmail/Outlook no
// muestran SVG y cada cliente de correo dibuja los emojis distinto.
const ICONOS_URL = 'https://www.paraisoencantado.com/email/iconos';
type Icono = 'coffee' | 'shield-check' | 'clock' | 'map-pin' | 'leaf' | 'phone' | 'id-card' | 'mail';

function icono(nombre: Icono, size = 18): string {
  return `<img src="${ICONOS_URL}/${nombre}.png" width="${size}" height="${size}" alt="" style="display:inline-block;width:${size}px;height:${size}px;border:0;vertical-align:-3px;margin:0 8px 0 0;">`;
}

const ICONO_EXTRA: Record<ExtraItem['tipo'], Icono> = {
  desayuno: 'coffee',
  late_checkout: 'clock',
  cancelacion_flexible: 'shield-check',
};

export function buildQuoteEmailHtml(data: {
  customerName: string;
  quoteId: string;
  suite: string;
  checkin: string;
  checkout: string;
  nights: number;
  total: number;
  notas?: string;
  /**
   * Cotización de WhatsApp (Camila): anticipo, saldo y formas de pago. Sin esto el correo
   * queda exactamente como el del panel (botón «Confirmar reserva» al motor web).
   */
  pago?: {
    anticipo: number;
    saldo: number;
    etiquetaAnticipo?: string;
    ligaAnticipo?: { url: string; monto: number } | null;
    ligaTotal?: { url: string; monto: number } | null;
    banco?: { banco: string; titular: string; clabe: string; cuenta: string } | null;
    apartadoHasta?: string | null;
  };
}): string {
  const base = 'https://www.paraisoencantado.com';
  const pago = data.pago;
  const mxn = (n: number) => `$${Math.round(Number(n) || 0).toLocaleString('es-MX')}`;

  const formatDate = (dateStr: string) => {
    if (!dateStr) return '—';
    const d = new Date(dateStr + 'T12:00:00');
    const f = d.toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'short' });
    return f.charAt(0).toUpperCase() + f.slice(1);
  };

  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Tu cotización — ${data.quoteId}</title>
  <style>
    @import url('https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,300;0,400;0,500;1,300;1,400&family=Jost:wght@300;400;500&display=swap');
    * { margin:0; padding:0; }
    body { font-family:'Jost','Helvetica Neue',Arial,sans-serif; background-color:#f0ebe3; line-height:1.6; }
    table { border-collapse:collapse; }
    a { color:#2a2218; text-decoration:none; }
    .wrapper { background-color:#f0ebe3; padding:20px 0; }
    .container { max-width:620px; margin:0 auto; background-color:#faf8f5; }
    @media only screen and (max-width:640px) {
      .wrapper { padding:0!important; }
      .container { width:100%!important; max-width:100%!important; }
      .mobile-padding { padding-left:24px!important; padding-right:24px!important; }
      .mobile-padding-lg { padding:34px 24px!important; }
    }
  </style>
</head>
<body>
<div class="wrapper">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
    <tr><td style="padding:16px 0;text-align:center;">
      <p style="margin:0;font-family:'Jost','Helvetica Neue',Arial;font-size:11px;letter-spacing:3px;text-transform:uppercase;color:#8a7d6b;">Xilitla &middot; San Luis Potosí &middot; México</p>
    </td></tr>
  </table>

  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
    <tr><td align="center">
      <table class="container" role="presentation" width="620" cellspacing="0" cellpadding="0" border="0">

        <!-- HERO -->
        <tr><td class="mobile-padding-lg" style="padding:34px 40px 38px 40px;background-color:#2f281f;">
          <p style="margin:0 0 8px 0;font-family:'Jost','Helvetica Neue',Arial;font-size:11px;letter-spacing:3.5px;text-transform:uppercase;color:rgba(255,255,255,0.72);">Cotización Personalizada</p>
          <h1 style="margin:0;font-family:'Cormorant Garamond',Georgia,serif;font-size:42px;font-style:italic;font-weight:300;color:#ffffff;line-height:1.1;">Tu escapada perfecta.</h1>
          <p style="margin:14px 0 0 0;font-family:'Jost','Helvetica Neue',Arial;font-size:14px;font-weight:300;color:rgba(255,255,255,0.8);line-height:1.7;">Hemos preparado esta cotización especialmente para ti.</p>
        </td></tr>

        <!-- MAIN -->
        <tr><td class="mobile-padding-lg" style="background-color:#faf8f5;padding:52px 48px;">
          <p style="margin:0 0 8px 0;font-family:'Cormorant Garamond',Georgia,serif;font-size:28px;color:#2a2218;line-height:1.2;">
            Hola, <span style="font-style:italic;color:#7a6a52;">${data.customerName}</span>
          </p>
          <p style="margin:24px 0 32px 0;font-family:'Jost','Helvetica Neue',Arial;font-size:15px;font-weight:300;color:#4a3f30;line-height:1.85;">
            Aquí está la cotización que solicitaste para tu estancia en Hotel Paraíso Encantado. ${pago ? (pago.apartadoHasta ? `Tu suite queda apartada hasta las <strong>${pago.apartadoHasta}</strong>.` : 'Te adjuntamos el PDF para que lo compartas con quien viaja contigo.') : 'Esta cotización es válida por <strong>48 horas</strong>.'}
          </p>

          <table role="presentation" width="48" cellspacing="0" cellpadding="0" border="0">
            <tr><td style="height:1px;background-color:#c9b99a;"></td></tr>
          </table>

          <!-- QUOTE ID -->
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:32px 0;">
            <tr><td style="border:1px solid #c9b99a;background-color:#fdf9f4;padding:22px 28px;">
              <p style="margin:0 0 6px 0;font-family:'Jost','Helvetica Neue',Arial;font-size:10px;letter-spacing:3px;text-transform:uppercase;color:#9a8a74;">Referencia</p>
              <p style="margin:0;font-family:'Cormorant Garamond',Georgia,serif;font-size:26px;font-weight:500;color:#2a2218;">${data.quoteId}</p>
            </td></tr>
          </table>

          <!-- DETAILS -->
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 32px 0;">
            <tr>
              <td style="width:50%;border:1px solid #e4ddd3;padding:20px 22px;vertical-align:top;">
                <p style="margin:0 0 10px 0;font-family:'Jost','Helvetica Neue',Arial;font-size:10px;letter-spacing:2.5px;text-transform:uppercase;color:#9a8a74;">Suite</p>
                <p style="margin:0;font-family:'Cormorant Garamond',Georgia,serif;font-size:18px;color:#2a2218;">${data.suite}</p>
              </td>
              <td style="width:50%;border:1px solid #e4ddd3;border-left:none;padding:20px 22px;vertical-align:top;">
                <p style="margin:0 0 10px 0;font-family:'Jost','Helvetica Neue',Arial;font-size:10px;letter-spacing:2.5px;text-transform:uppercase;color:#9a8a74;">Duración</p>
                <p style="margin:0;font-family:'Cormorant Garamond',Georgia,serif;font-size:18px;color:#2a2218;">${data.nights} noche${data.nights !== 1 ? 's' : ''}</p>
              </td>
            </tr>
            <tr>
              <td style="width:50%;border:1px solid #e4ddd3;border-top:none;padding:20px 22px;vertical-align:top;">
                <p style="margin:0 0 10px 0;font-family:'Jost','Helvetica Neue',Arial;font-size:10px;letter-spacing:2.5px;text-transform:uppercase;color:#9a8a74;">Check-in</p>
                <p style="margin:0;font-family:'Cormorant Garamond',Georgia,serif;font-size:17px;color:#2a2218;">${formatDate(data.checkin)}</p>
                <p style="margin:4px 0 0;font-family:'Jost','Helvetica Neue',Arial;font-size:11px;color:#9a8a74;">A partir de las 3:00 PM</p>
              </td>
              <td style="width:50%;border:1px solid #e4ddd3;border-top:none;border-left:none;padding:20px 22px;vertical-align:top;">
                <p style="margin:0 0 10px 0;font-family:'Jost','Helvetica Neue',Arial;font-size:10px;letter-spacing:2.5px;text-transform:uppercase;color:#9a8a74;">Check-out</p>
                <p style="margin:0;font-family:'Cormorant Garamond',Georgia,serif;font-size:17px;color:#2a2218;">${formatDate(data.checkout)}</p>
                <p style="margin:4px 0 0;font-family:'Jost','Helvetica Neue',Arial;font-size:11px;color:#9a8a74;">Antes de las 11:45 AM</p>
              </td>
            </tr>
          </table>

          <!-- TOTAL -->
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#2a2218;margin:0 0 32px 0;">
            <tr><td class="mobile-padding" style="padding:24px 48px;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                <tr>
                  <td><p style="margin:0;font-family:'Jost','Helvetica Neue',Arial;font-size:11px;letter-spacing:3px;text-transform:uppercase;color:#c9b99a;">Total Cotización</p></td>
                  <td style="text-align:right;">
                    <p style="margin:0;font-family:'Cormorant Garamond',Georgia,serif;font-size:28px;font-weight:500;color:#faf8f5;">
                      $${data.total.toLocaleString('es-MX')}<span style="font-size:14px;color:#c9b99a;"> MXN</span>
                    </p>
                  </td>
                </tr>
                ${pago ? `
                <tr><td colspan="2" style="padding-top:14px;border-top:1px solid rgba(201,185,154,0.25);">
                  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                    <tr>
                      <td><p style="margin:0;font-family:'Jost','Helvetica Neue',Arial;font-size:11px;color:#c9b99a;">${pago.etiquetaAnticipo || 'Anticipo para apartar'}</p></td>
                      <td style="text-align:right;"><p style="margin:0;font-family:'Jost','Helvetica Neue',Arial;font-size:14px;font-weight:500;color:#e8dcc8;">${mxn(pago.anticipo)} MXN</p></td>
                    </tr>
                    <tr>
                      <td><p style="margin:6px 0 0;font-family:'Jost','Helvetica Neue',Arial;font-size:11px;color:#a09080;">Saldo al llegar</p></td>
                      <td style="text-align:right;"><p style="margin:6px 0 0;font-family:'Jost','Helvetica Neue',Arial;font-size:14px;color:#a09080;">${mxn(pago.saldo)} MXN</p></td>
                    </tr>
                  </table>
                </td></tr>` : ''}
              </table>
            </td></tr>
          </table>

          ${data.notas ? `
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="border-left:2px solid #c9b99a;padding-left:24px;margin:0 0 32px 0;">
            <tr><td>
              <p style="margin:0;font-family:'Cormorant Garamond',Georgia,serif;font-size:17px;font-style:italic;font-weight:300;color:#5a4e3c;line-height:1.7;">${data.notas}</p>
            </td></tr>
          </table>` : ''}

          ${pago ? `
          ${pago.ligaAnticipo || pago.ligaTotal ? `
          <p style="margin:0 0 16px 0;font-family:'Jost','Helvetica Neue',Arial;font-size:13px;color:#4a3f30;font-weight:300;text-align:center;">Paga con tarjeta y tu reserva se confirma al instante:</p>
          ${pago.ligaAnticipo ? `
          <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:0 auto 12px auto;">
            <tr><td style="background-color:#2a2218;padding:16px 38px;text-align:center;">
              <a href="${pago.ligaAnticipo.url}" style="font-family:'Jost','Helvetica Neue',Arial;font-size:11px;letter-spacing:3px;text-transform:uppercase;color:#faf8f5;text-decoration:none;display:block;">${pago.saldo > 0 ? 'Pagar anticipo' : 'Pagar'} ${mxn(pago.ligaAnticipo.monto)}</a>
            </td></tr>
          </table>` : ''}
          ${pago.ligaTotal ? `
          <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:0 auto;">
            <tr><td style="border:1px solid #2a2218;padding:15px 37px;text-align:center;">
              <a href="${pago.ligaTotal.url}" style="font-family:'Jost','Helvetica Neue',Arial;font-size:11px;letter-spacing:3px;text-transform:uppercase;color:#2a2218;text-decoration:none;display:block;">Pagar el total ${mxn(pago.ligaTotal.monto)}</a>
            </td></tr>
          </table>` : ''}` : ''}
          ${pago.banco ? `
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:32px 0 0 0;border:1px solid #e4ddd3;background-color:#fdf9f4;">
            <tr><td style="padding:20px 24px;">
              <p style="margin:0 0 10px 0;font-family:'Jost','Helvetica Neue',Arial;font-size:10px;letter-spacing:2.5px;text-transform:uppercase;color:#9a8a74;">O por transferencia o depósito</p>
              <p style="margin:0;font-family:'Jost','Helvetica Neue',Arial;font-size:13px;color:#4a3f30;line-height:1.8;">
                Transferencia SPEI &middot; ${pago.banco.banco} &middot; Titular: ${pago.banco.titular}<br>
                CLABE: <strong>${pago.banco.clabe}</strong><br>
                Depósito en OXXO: <strong>${pago.banco.cuenta}</strong><br>
                Concepto: <strong>${data.quoteId}</strong> &middot; mándanos tu comprobante por WhatsApp.
              </p>
            </td></tr>
          </table>` : ''}` : `
          <p style="margin:0 0 12px 0;font-family:'Jost','Helvetica Neue',Arial;font-size:13px;color:#4a3f30;font-weight:300;">Esta cotización es válida por 48 horas. Para confirmar tu reserva:</p>
          <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:0 auto;">
            <tr><td style="background-color:#2a2218;padding:16px 38px;">
              <a href="${base}/reservar?checkin=${data.checkin}&checkout=${data.checkout}" style="font-family:'Jost','Helvetica Neue',Arial;font-size:11px;letter-spacing:3px;text-transform:uppercase;color:#faf8f5;text-decoration:none;display:block;">Confirmar Reserva</a>
            </td></tr>
          </table>`}
        </td></tr>

        <!-- CONTACT -->
        <tr><td class="mobile-padding" style="background-color:#faf8f5;padding:32px 48px;border-top:1px solid #e4ddd3;">
          <p style="margin:0 0 8px 0;font-family:'Jost','Helvetica Neue',Arial;font-size:13px;color:#2a2218;">📞 <a href="tel:+524891007679" style="color:#2a2218;">489-100-7679</a></p>
          <p style="margin:0;font-family:'Jost','Helvetica Neue',Arial;font-size:13px;color:#2a2218;">💬 <a href="https://wa.me/524891007679" style="color:#2a2218;">WhatsApp directo</a></p>
        </td></tr>

        <!-- FOOTER -->
        <tr><td class="mobile-padding-lg" style="background-color:#f0ebe3;padding:44px 48px;text-align:center;">
          <p style="margin:0 0 12px 0;font-family:'Cormorant Garamond',Georgia,serif;font-size:18px;letter-spacing:3px;text-transform:uppercase;color:#8a7d6b;">Paraíso Encantado</p>
          <p style="margin:0 0 16px 0;font-family:'Jost','Helvetica Neue',Arial;font-size:11px;color:#a09080;line-height:1.6;">
            Hotel Paraíso Encantado &middot; Xilitla, San Luis Potosí &middot; México
          </p>
          <p style="margin:0;font-family:'Jost','Helvetica Neue',Arial;font-size:10px;color:#b8aa9a;">
            © ${new Date().getFullYear()} Hotel Paraíso Encantado · Todos los derechos reservados
          </p>
        </td></tr>

      </table>
    </td></tr>
  </table>
</div>
</body>
</html>`;
}



const SUITE_IMAGES_EMAIL: Record<string, string> = {
  'Suite Flor de Liz 1': '/images/FLOR DE LIS 1/PORTADA.jpg',
  'Suite Flor de Liz 2': '/images/FLOR DE LIS 2/PORTADA.jpeg',
  'Suite LindaVista': '/images/LINDAVISTA/PORTADA.jpg',
  'Jungla': '/images/JUNGLA/PORTADA.JPG',
  'Suite Lajas': '/images/LAJAS/PORTADA.jpg',
  'Lirios 1': '/images/LIRIOS 1/PORTADA.jpg',
  'Lirios 2': '/images/LIRIOS 2/PORTADA.jpg',
  'Orquídeas 2': '/images/ORQUIDEAS 2/PORTADA.jpg',
  'Orquídeas Doble': '/images/ORQUIDEAS DOBLE/PORTADA.jpg',
  'Orquídeas 3': '/images/ORQUIDEAS 3/PORTADA.jpg',
  'Bromelias': '/images/BROMELIAS 1/PORTADA.jpg',
  'Helechos 1': '/images/HELECHOS 1/PORTADA.jpg',
  'Helechos 2': '/images/HELECHOS 2/PORTADA.jpg',
};
const SUITE_IMAGES_EMAIL_2: Record<string, string> = {
  'Suite Flor de Liz 1': '/images/FLOR DE LIS 1/DSCF1191.jpg',
  'Suite Flor de Liz 2': '/images/FLOR DE LIS 2/Copia de FDL2.jpg',
  'Suite LindaVista': '/images/LINDAVISTA/Copia de DSC09539-HDR.jpg',
  'Jungla': '/images/JUNGLA/DSCF1065.jpg',
  'Suite Lajas': '/images/LAJAS/Copia de DSC09589-HDR.jpg',
  'Lirios 1': '/images/LIRIOS 1/Copia de DSC09524-HDR.jpg',
  'Lirios 2': '/images/LIRIOS 2/Copia de DSC09483-HDR.jpg',
  'Orquídeas 2': '/images/ORQUIDEAS 2/Copia de DSC09568-HDR.jpg',
  'Orquídeas Doble': '/images/ORQUIDEAS DOBLE/Copia de DSC09602-HDR.jpg',
  'Orquídeas 3': '/images/ORQUIDEAS 3/Copia de DSC09567-HDR.jpg',
  'Bromelias': '/images/BROMELIAS 1/Copia de DSC09385-HDR.jpg',
  'Helechos 1': '/images/HELECHOS 1/Copia de DSC09461-HDR 2.jpg',
  'Helechos 2': '/images/HELECHOS 2/Copia de DSC09461-HDR.jpg',
};
const SUITE_IMAGES_EMAIL_3: Record<string, string> = {
  'Suite Flor de Liz 1': '/images/FLOR DE LIS 1/DSCF1312.jpeg',
  'Suite Flor de Liz 2': '/images/FLOR DE LIS 2/DSCF1191.jpg',
  'Suite LindaVista': '/images/LINDAVISTA/Copia de DSC09569.jpg',
  'Jungla': '/images/JUNGLA/DSCF1078.jpg',
  'Suite Lajas': '/images/LAJAS/Copia de DSC09610-HDR.jpg',
  'Lirios 1': '/images/LIRIOS 1/Copia de DSCF1620.jpg',
  'Lirios 2': '/images/LIRIOS 2/Copia de DSC09489-2.jpg',
  'Orquídeas 2': '/images/ORQUIDEAS 2/DSCF1607.jpg',
  'Orquídeas Doble': '/images/ORQUIDEAS DOBLE/Copia de DSCF1607.jpg',
  'Orquídeas 3': '/images/ORQUIDEAS 3/PORTADA.jpg',
  'Bromelias': '/images/BROMELIAS 1/Copia de DSC09419-HDR.jpg',
  'Helechos 1': '/images/HELECHOS 1/Copia de DSC09516-HDR.jpg',
  'Helechos 2': '/images/HELECHOS 2/Copia de DSC09556-HDR.jpg',
};

export function buildEmailHtml(data: {
  customerName: string;
  confirmationNumber: string;
  paymentIntentId?: string;
  checkin?: string;
  checkout?: string;
  nights?: number;
  adults?: number;
  minors?: number;
  guests?: number;
  rooms?: { name: string; guestCount?: number; totalPrice?: number }[];
  total?: number;
  amountPaid?: number;
  amountPending?: number;
  isDeposit?: boolean;
  anticipo?: number;
  notas?: string;
  promoCode?: string;
  promoDiscount?: number;
  extras?: ExtraItem[];
}): string {
  // Venta cruzada: el botón de "Antes de tu llegada" lleva a reservar tours.
  const toursReservarUrl = 'https://www.huasteca-potosina.com/reservar';

  const formatDate = (dateStr?: string) => {
    if (!dateStr) return 'Por confirmar';
    const d = new Date(dateStr + 'T12:00:00');
    const f = d.toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'short' });
    return f.charAt(0).toUpperCase() + f.slice(1);
  };

  const hasAdultsSplit = data.adults !== undefined;
  const adults = Number(data.adults ?? data.guests ?? 0) || 0;
  const minors = Number(data.minors ?? 0) || 0;
  const totalGuests = adults + minors;
  const guestsBreakdown = hasAdultsSplit
    ? `${adults} adulto${adults === 1 ? '' : 's'} · ${minors} menor${minors === 1 ? '' : 'es'}`
    : `${totalGuests} huésped${totalGuests === 1 ? '' : 'es'}`;
  const nights = data.nights || 0;
  const notasCliente = (data.notas || '').trim();
  const promoDiscount = Number(data.promoDiscount || 0);
  const promoCode = (data.promoCode || '').trim();

  const roomsRows = (data.rooms || []).map(room => `
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="border-bottom:1px solid #e4ddd3;">
      <tr>
        <td style="padding:20px 0;vertical-align:top;width:80%;">
          <p style="font-family:'Cormorant Garamond',Georgia,serif;font-size:20px;font-weight:400;color:#2a2218;margin:0 0 4px 0;">${room.name || 'Habitación'}</p>
          <p style="font-size:12px;color:#9a8a74;font-weight:300;margin:0;">${room.guestCount || 1} persona${(room.guestCount || 1) > 1 ? 's' : ''} · ${nights} noche${nights > 1 ? 's' : ''}</p>
        </td>
        <td style="padding:20px 0 20px 20px;text-align:right;vertical-align:top;white-space:nowrap;">
          <p style="font-family:'Cormorant Garamond',Georgia,serif;font-size:20px;font-weight:500;color:#2a2218;margin:0;">$${Number(room.totalPrice || 0).toLocaleString('es-MX')}</p>
        </td>
      </tr>
    </table>`).join('');

  // Desayuno, cancelación flexible, late check-out: renglones propios debajo de
  // las habitaciones, cada uno con su monto (el total ya los incluye).
  const extras = (data.extras || []).filter(e => extraTotal(e) > 0);
  const extrasRows = extras.map(e => `
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="border-bottom:1px solid #e4ddd3;">
      <tr>
        <td style="padding:16px 0;vertical-align:top;width:80%;">
          <p style="font-family:'Cormorant Garamond',Georgia,serif;font-size:18px;font-weight:400;color:#2a2218;margin:0 0 4px 0;">${icono(ICONO_EXTRA[e.tipo] || 'coffee')}${e.nombre}</p>
          <p style="font-size:12px;color:#9a8a74;font-weight:300;margin:0;line-height:1.5;">${e.tipo === 'cancelacion_flexible' ? CANCELACION_FLEX_REGLA : (e.detalle || '')}</p>
          ${e.tipo === 'desayuno' || e.tipo === 'late_checkout' ? `<p style="font-size:12px;color:#9a8a74;font-weight:300;margin:2px 0 0;line-height:1.5;">${e.tipo === 'desayuno' ? DESAYUNO_MENU : LATE_CHECKOUT_REGLA}</p>` : ''}
        </td>
        <td style="padding:16px 0 16px 20px;text-align:right;vertical-align:top;white-space:nowrap;">
          <p style="font-family:'Cormorant Garamond',Georgia,serif;font-size:18px;font-weight:500;color:#2a2218;margin:0;">$${extraTotal(e).toLocaleString('es-MX')}</p>
        </td>
      </tr>
    </table>`).join('');

  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Tu estadía está confirmada — ${data.confirmationNumber}</title>
  <style>
    @import url('https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,300;0,400;0,500;1,300;1,400&family=Jost:wght@300;400;500&display=swap');
    * { margin:0; padding:0; }
    body { font-family:'Jost','Helvetica Neue',Arial,sans-serif; background-color:#f0ebe3; line-height:1.6; }
    table { border-collapse:collapse; }
    img { display:block; max-width:100%; height:auto; }
    a { color:#2a2218; text-decoration:none; }
    .wrapper { background-color:#f0ebe3; padding:20px 0; }
    .container { max-width:620px; margin:0 auto; background-color:#faf8f5; }
    @media only screen and (max-width:640px) {
      .wrapper { padding:0!important; }
      .container,.full-width { width:100%!important; max-width:100%!important; }
      .mobile-padding { padding-left:24px!important; padding-right:24px!important; }
      .mobile-padding-lg { padding:34px 24px!important; }
      .hero-title { font-size:34px!important; line-height:1.15!important; }
      .split-left { border-left:1px solid #e4ddd3!important; }
      .cta-button { width:100%!important; }
    }
  </style>
</head>
<body>
<div class="wrapper">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
    <tr><td style="padding:16px 0;text-align:center;">
      <p style="margin:0;font-family:'Jost','Helvetica Neue',Arial;font-size:11px;letter-spacing:3px;text-transform:uppercase;color:#8a7d6b;">Xilitla &middot; San Luis Potosí &middot; México</p>
    </td></tr>
  </table>

  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
    <tr><td align="center" style="padding:0;">
      <table class="container full-width" role="presentation" width="620" cellspacing="0" cellpadding="0" border="0">

        <!-- HERO -->
        <tr><td class="mobile-padding-lg" style="padding:34px 40px 38px 40px;background-color:#2f281f;">
            <p style="margin:0 0 8px 0;font-family:'Jost','Helvetica Neue',Arial;font-size:11px;letter-spacing:3.5px;text-transform:uppercase;color:rgba(255,255,255,0.72);">Confirmación de Reserva</p>
            <h1 class="hero-title" style="margin:0;font-family:'Cormorant Garamond',Georgia,serif;font-size:46px;font-style:italic;font-weight:300;color:#ffffff;line-height:1.1;">Tu paraíso te espera.</h1>
            <p style="margin:14px 0 0 0;font-family:'Jost','Helvetica Neue',Arial;font-size:14px;font-weight:300;color:rgba(255,255,255,0.8);line-height:1.7;">Tu estancia en Hotel Paraíso Encantado ya está lista. Aquí tienes todos los detalles de tu llegada.</p>
          </td>
        </tr>

        <!-- MAIN CARD -->
        <tr><td class="mobile-padding-lg" style="background-color:#faf8f5;padding:52px 48px;">

          <p style="margin:0 0 8px 0;font-family:'Cormorant Garamond',Georgia,serif;font-size:28px;color:#2a2218;line-height:1.2;">
            Bienvenido/a,<br><span style="font-style:italic;color:#7a6a52;">${data.customerName}</span>
          </p>

          <p style="margin:24px 0 32px 0;font-family:'Jost','Helvetica Neue',Arial;font-size:15px;font-weight:300;color:#4a3f30;line-height:1.85;">
            Todo está listo. Tu reserva ha sido confirmada y el equipo de Paraíso Encantado ya prepara tu llegada. Pronto estarás despertando con el canto de las aves, rodeado de la selva surreal de Xilitla.
          </p>

          <table role="presentation" width="48" cellspacing="0" cellpadding="0" border="0">
            <tr><td style="height:1px;background-color:#c9b99a;"></td></tr>
          </table>

          <!-- CONFIRMATION NUMBER -->
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:32px 0;">
            <tr><td style="border:1px solid #c9b99a;background-color:#fdf9f4;padding:28px 32px;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                <tr>
                  <td>
                    <p style="margin:0 0 10px 0;font-family:'Jost','Helvetica Neue',Arial;font-size:10px;letter-spacing:3px;text-transform:uppercase;color:#9a8a74;">Número de Confirmación</p>
                    <p style="margin:0;font-family:'Cormorant Garamond',Georgia,serif;font-size:30px;font-weight:500;color:#2a2218;letter-spacing:1px;">${data.confirmationNumber}</p>
                  </td>
                  <td style="vertical-align:middle;text-align:right;width:44px;">
                    <table role="presentation" width="44" height="44" cellspacing="0" cellpadding="0" border="0" style="border:1.5px solid #c9b99a;background-color:#2a2218;border-radius:50%;">
                      <tr><td align="center" style="vertical-align:middle;font-size:24px;color:#faf8f5;height:44px;">✓</td></tr>
                    </table>
                  </td>
                </tr>
              </table>
            </td></tr>
          </table>

          <!-- STAY DETAILS -->
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:32px 0;">
            <tr>
              <td style="width:50%;border:1px solid #e4ddd3;background-color:#faf8f5;padding:22px 24px;vertical-align:top;">
                <p style="margin:0 0 12px 0;font-family:'Jost','Helvetica Neue',Arial;font-size:10px;letter-spacing:2.5px;text-transform:uppercase;color:#9a8a74;">Llegada</p>
                <p style="margin:0 0 4px 0;font-family:'Cormorant Garamond',Georgia,serif;font-size:18px;color:#2a2218;">${formatDate(data.checkin)}</p>
                <p style="margin:0;font-family:'Jost','Helvetica Neue',Arial;font-size:11px;color:#9a8a74;">Check-in a partir de las 3:00 PM</p>
              </td>
              <td class="split-left" style="width:50%;border:1px solid #e4ddd3;border-left:none;background-color:#faf8f5;padding:22px 24px;vertical-align:top;">
                <p style="margin:0 0 12px 0;font-family:'Jost','Helvetica Neue',Arial;font-size:10px;letter-spacing:2.5px;text-transform:uppercase;color:#9a8a74;">Salida</p>
                <p style="margin:0 0 4px 0;font-family:'Cormorant Garamond',Georgia,serif;font-size:18px;color:#2a2218;">${formatDate(data.checkout)}</p>
                <p style="margin:0;font-family:'Jost','Helvetica Neue',Arial;font-size:11px;color:#9a8a74;">Check-out antes de las 11:45 AM</p>
              </td>
            </tr>
            <tr>
              <td style="width:50%;border:1px solid #e4ddd3;border-top:none;background-color:#faf8f5;padding:22px 24px;vertical-align:top;">
                <p style="margin:0 0 12px 0;font-family:'Jost','Helvetica Neue',Arial;font-size:10px;letter-spacing:2.5px;text-transform:uppercase;color:#9a8a74;">Duración</p>
                <p style="margin:0;font-family:'Cormorant Garamond',Georgia,serif;font-size:18px;color:#2a2218;">${nights} noche${nights === 1 ? '' : 's'}</p>
              </td>
              <td class="split-left" style="width:50%;border:1px solid #e4ddd3;border-top:none;border-left:none;background-color:#faf8f5;padding:22px 24px;vertical-align:top;">
                <p style="margin:0 0 12px 0;font-family:'Jost','Helvetica Neue',Arial;font-size:10px;letter-spacing:2.5px;text-transform:uppercase;color:#9a8a74;">Huéspedes</p>
                <p style="margin:0;font-family:'Cormorant Garamond',Georgia,serif;font-size:18px;color:#2a2218;">${guestsBreakdown}</p>
              </td>
            </tr>
          </table>

          <!-- ROOMS -->
          <p style="margin:32px 0 20px 0;font-family:'Jost','Helvetica Neue',Arial;font-size:10px;letter-spacing:3.5px;text-transform:uppercase;color:#9a8a74;">Habitaciones Reservadas</p>
          ${roomsRows}
          ${extrasRows ? `
          <p style="margin:28px 0 8px 0;font-family:'Jost','Helvetica Neue',Arial;font-size:10px;letter-spacing:3.5px;text-transform:uppercase;color:#9a8a74;">Servicios Adicionales</p>
          ${extrasRows}` : ''}

          ${notasCliente ? `
          <!-- NOTAS CLIENTE -->
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:24px 0;border:1px solid #e4ddd3;background-color:#fdf9f4;">
            <tr><td style="padding:18px 24px;">
              <p style="margin:0 0 8px 0;font-family:'Jost','Helvetica Neue',Arial;font-size:10px;letter-spacing:2.5px;text-transform:uppercase;color:#9a8a74;">Notas de tu reserva</p>
              <p style="margin:0;font-family:'Jost','Helvetica Neue',Arial;font-size:13px;color:#4a3f30;line-height:1.7;">${notasCliente.replace(/\n/g, '<br>')}</p>
            </td></tr>
          </table>` : ''}

          <!-- TOTAL -->
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#2a2218;margin:32px 0;">
            <tr><td class="mobile-padding" style="padding:24px 48px;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                <tr>
                  <td><p style="margin:0;font-family:'Jost','Helvetica Neue',Arial;font-size:11px;letter-spacing:3px;text-transform:uppercase;color:#c9b99a;">Total Estadía</p></td>
                  <td style="text-align:right;">
                    <p style="margin:0;font-family:'Cormorant Garamond',Georgia,serif;font-size:28px;font-weight:500;color:#faf8f5;">
                      $${Number(data.total || 0).toLocaleString('es-MX')}<span style="font-size:14px;color:#c9b99a;"> MXN</span>
                    </p>
                  </td>
                </tr>
                ${promoDiscount > 0 ? `
                <tr><td colspan="2" style="padding-top:14px;border-top:1px solid rgba(201,185,154,0.25);">
                  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                    <tr>
                      <td><p style="margin:0;font-family:'Jost','Helvetica Neue',Arial;font-size:11px;color:#c9b99a;">✓ Descuento aplicado${promoCode ? ` &middot; <span style="letter-spacing:1px;">${promoCode}</span>` : ''}</p></td>
                      <td style="text-align:right;"><p style="margin:0;font-family:'Jost','Helvetica Neue',Arial;font-size:13px;font-weight:500;color:#7ecf86;">−$${promoDiscount.toLocaleString('es-MX')} MXN</p></td>
                    </tr>
                    <tr>
                      <td colspan="2"><p style="margin:4px 0 0;font-family:'Jost','Helvetica Neue',Arial;font-size:10px;color:#a09080;font-style:italic;">El total mostrado ya incluye tu descuento.</p></td>
                    </tr>
                  </table>
                </td></tr>` : ''}
                ${(data.anticipo || 0) > 0 ? `
                <tr><td colspan="2" style="padding-top:14px;border-top:1px solid rgba(201,185,154,0.25);">
                  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                    <tr>
                      <td><p style="margin:0;font-family:'Jost','Helvetica Neue',Arial;font-size:11px;color:#c9b99a;">— Anticipo recibido</p></td>
                      <td style="text-align:right;"><p style="margin:0;font-family:'Jost','Helvetica Neue',Arial;font-size:13px;font-weight:500;color:#7ecf86;">$${Number(data.anticipo||0).toLocaleString('es-MX')} MXN</p></td>
                    </tr>
                    <tr>
                      <td><p style="margin:6px 0 0;font-family:'Jost','Helvetica Neue',Arial;font-size:11px;color:#f0b97a;">Saldo pendiente</p></td>
                      <td style="text-align:right;"><p style="margin:6px 0 0;font-family:'Jost','Helvetica Neue',Arial;font-size:13px;color:#f0b97a;">$${Math.max(0,Number(data.total||0)-Number(data.anticipo||0)).toLocaleString('es-MX')} MXN</p></td>
                    </tr>
                  </table>
                </td></tr>` : ''}
              ${data.isDeposit && data.amountPaid != null ? `
                <tr><td colspan="2" style="padding-top:16px;border-top:1px solid rgba(201,185,154,0.3);">
                  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                    <tr>
                      <td><p style="margin:0;font-family:'Jost','Helvetica Neue',Arial;font-size:11px;color:#c9b99a;">✓ Cobrado ahora (50%)</p></td>
                      <td style="text-align:right;"><p style="margin:0;font-family:'Jost','Helvetica Neue',Arial;font-size:14px;font-weight:500;color:#e8dcc8;">$${Number(data.amountPaid).toLocaleString('es-MX')} MXN</p></td>
                    </tr>
                    <tr>
                      <td><p style="margin:4px 0 0;font-family:'Jost','Helvetica Neue',Arial;font-size:11px;color:#a09080;">Pendiente al check-in (50%)</p></td>
                      <td style="text-align:right;"><p style="margin:4px 0 0;font-family:'Jost','Helvetica Neue',Arial;font-size:14px;color:#a09080;">$${Number(data.amountPending ?? 0).toLocaleString('es-MX')} MXN</p></td>
                    </tr>
                  </table>
                </td></tr>` : ''}
              </table>
            </td></tr>
          </table>

          <!-- QUOTE -->
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="border-left:2px solid #c9b99a;padding-left:24px;margin:32px 0;">
            <tr><td>
              <p style="margin:0;font-family:'Cormorant Garamond',Georgia,serif;font-size:19px;font-style:italic;font-weight:300;color:#5a4e3c;line-height:1.7;">
                "En Paraíso Encantado, cada amanecer es una obra de arte que la selva pinta para ti. Te esperamos con los brazos abiertos y el corazón lleno."
              </p>
            </td></tr>
          </table>

          <!-- ARRIVAL INFO -->
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#f4f0e8;margin:32px 0 0 0;">
            <tr>
              <td style="width:50%;padding:20px;vertical-align:top;">
                <p style="margin:0 0 8px 0;font-family:'Cormorant Garamond',Georgia,serif;font-size:17px;color:#2a2218;">${icono('map-pin')}Cómo Llegar</p>
                <p style="margin:0;font-family:'Jost','Helvetica Neue',Arial;font-size:12px;color:#4a3f30;line-height:1.5;">A 5 min en auto del centro, sobre el camino a Las Pozas. Paraíso Encantado, Xilitla, SLP 79900.</p>
              </td>
              <td class="split-left" style="width:50%;padding:20px;vertical-align:top;border-left:1px solid #e4ddd3;">
                <p style="margin:0 0 8px 0;font-family:'Cormorant Garamond',Georgia,serif;font-size:17px;color:#2a2218;">${icono('leaf')}Cerca de Ti</p>
                <p style="margin:0;font-family:'Jost','Helvetica Neue',Arial;font-size:12px;color:#4a3f30;line-height:1.5;">A pasos del Jardín Surrealista de Edward James.</p>
              </td>
            </tr>
            <tr>
              <td style="width:50%;padding:20px;vertical-align:top;border-top:1px solid #e4ddd3;">
                <p style="margin:0 0 8px 0;font-family:'Cormorant Garamond',Georgia,serif;font-size:17px;color:#2a2218;">${icono('phone')}Contacto Directo</p>
                <p style="margin:0;font-family:'Jost','Helvetica Neue',Arial;font-size:12px;color:#4a3f30;"><a href="tel:+524891007679" style="color:#2a2218;border-bottom:1px solid #c9b99a;">489-100-7679</a></p>
              </td>
              <td class="split-left" style="width:50%;padding:20px;vertical-align:top;border-top:1px solid #e4ddd3;border-left:1px solid #e4ddd3;">
                <p style="margin:0 0 8px 0;font-family:'Cormorant Garamond',Georgia,serif;font-size:17px;color:#2a2218;">${icono('id-card')}Al Llegar</p>
                <p style="margin:0;font-family:'Jost','Helvetica Neue',Arial;font-size:12px;color:#4a3f30;">Presenta: <strong>${data.confirmationNumber}</strong></p>
              </td>
            </tr>
          </table>

        </td></tr>

        <!-- CTA -->
        <tr><td class="mobile-padding-lg" style="background-color:#f4f0e8;padding:44px 48px;text-align:center;">
          <p style="margin:0 0 12px 0;font-family:'Jost','Helvetica Neue',Arial;font-size:10px;letter-spacing:3px;text-transform:uppercase;color:#9a8a74;">Antes de tu Llegada</p>
          <h2 style="margin:0 0 24px 0;font-family:'Cormorant Garamond',Georgia,serif;font-size:26px;font-style:italic;font-weight:300;color:#2a2218;">Descubre todo lo que puedes vivir en Xilitla.</h2>
          <table class="cta-button" role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:0 auto;">
            <tr><td style="background-color:#2a2218;padding:16px 38px;">
              <a href="${toursReservarUrl}" style="font-family:'Jost','Helvetica Neue',Arial;font-size:11px;letter-spacing:3px;text-transform:uppercase;color:#faf8f5;text-decoration:none;display:block;">Explorar la Huasteca</a>
            </td></tr>
          </table>
        </td></tr>

        <!-- CONTACT -->
        <tr><td class="mobile-padding" style="background-color:#faf8f5;padding:32px 48px;border-top:1px solid #e4ddd3;">
          <p style="margin:0 0 16px 0;font-family:'Jost','Helvetica Neue',Arial;font-size:10px;letter-spacing:3px;text-transform:uppercase;color:#9a8a74;">¿Tienes Preguntas?</p>
          <p style="margin:0 0 8px 0;font-family:'Jost','Helvetica Neue',Arial;font-size:13px;color:#2a2218;">
            ${icono('mail', 16)}<a href="mailto:reservas@paraisoencantado.com" style="color:#2a2218;border-bottom:1px solid #c9b99a;">reservas@paraisoencantado.com</a>
          </p>
          <p style="margin:0 0 12px 0;font-family:'Jost','Helvetica Neue',Arial;font-size:13px;color:#2a2218;">
            ${icono('phone', 16)}<a href="tel:+524891007679" style="color:#2a2218;">489-100-7679</a>
          </p>
          <p style="margin:0;font-family:'Jost','Helvetica Neue',Arial;font-size:12px;color:#9a8a74;">ID de Pago: ${data.paymentIntentId || 'N/A'}</p>
        </td></tr>

        <!-- FOOTER -->
        <tr><td class="mobile-padding-lg" style="background-color:#f0ebe3;padding:44px 48px;text-align:center;">
          <p style="margin:0 0 12px 0;font-family:'Cormorant Garamond',Georgia,serif;font-size:18px;letter-spacing:3px;text-transform:uppercase;color:#8a7d6b;">Paraíso Encantado</p>
          <p style="margin:0 0 16px 0;font-family:'Jost','Helvetica Neue',Arial;font-size:11px;color:#a09080;line-height:1.6;">
            Hotel Paraíso Encantado &middot; Xilitla, San Luis Potosí 79900 &middot; México<br>
            A pasos del Jardín Surrealista de Edward James
          </p>
          <p style="margin:16px 0 0 0;font-family:'Jost','Helvetica Neue',Arial;font-size:10px;color:#b8aa9a;">
            © ${new Date().getFullYear()} Hotel Paraíso Encantado · Todos los derechos reservados
          </p>
        </td></tr>

      </table>
    </td></tr>
  </table>
</div>
</body>
</html>`;
}
