// Templates HTML para las secuencias de email automatizadas
// Mismo estilo que lib/email.ts: Cormorant Garamond + Jost, hero oscuro, crema

const BASE_URL = 'https://www.paraisoencantado.com';
// Enlace corto de reseña de la ficha real del hotel (verificado por el dueño,
// ago 2026). El `placeid` anterior apuntaba a otra ficha y el huésped acababa
// en una página de Google sin dónde escribir.
const REVIEW_URL = process.env.GOOGLE_MAPS_REVIEW_URL ||
  'https://g.page/r/CY84xO7VaxDbEBM/review';
const WA_NUMBER = '524891007679';
// WhatsApp del equipo de tours (Tours Huasteca Potosina): los tours se organizan ahí.
const TOURS_WA_NUMBER = '524891090388';
// Toda la venta cruzada de tours en los correos antes de llegar aterriza aquí:
// el catálogo de la operadora con precios vigentes y el botón de reservar.
const TOURS_RESERVAR_URL = 'https://www.huasteca-potosina.com/reservar';
const PROMO_CODE = 'REGRESA10';
const PROMO_DISCOUNT = '10%';

const BASE_CSS = `
  @import url('https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,300;0,400;0,500;1,300;1,400&family=Jost:wght@300;400;500&display=swap');
  *{margin:0;padding:0;}
  body{font-family:'Jost','Helvetica Neue',Arial,sans-serif;background-color:#f0ebe3;line-height:1.6;}
  table{border-collapse:collapse;}
  a{color:#2a2218;text-decoration:none;}
  .wrapper{background-color:#f0ebe3;padding:20px 0;}
  .container{max-width:620px;margin:0 auto;background-color:#faf8f5;}
  @media only screen and (max-width:640px){
    .wrapper{padding:0!important;}
    .container{width:100%!important;max-width:100%!important;}
    .mp{padding-left:24px!important;padding-right:24px!important;}
    .mplg{padding:34px 24px!important;}
  }
`;

function formatDateEs(dateStr: string): string {
  if (!dateStr) return '—';
  const d = new Date(dateStr + 'T12:00:00');
  const f = d.toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long' });
  return f.charAt(0).toUpperCase() + f.slice(1);
}

function hero(eyebrow: string, title: string, sub: string, badge?: string) {
  return `
  <tr><td class="mplg" style="padding:34px 40px 38px;background-color:#2f281f;">
    <p style="margin:0 0 8px;font-family:'Jost','Helvetica Neue',Arial;font-size:11px;letter-spacing:3.5px;text-transform:uppercase;color:rgba(255,255,255,0.72);">${eyebrow}</p>
    <h1 style="margin:0;font-family:'Cormorant Garamond',Georgia,serif;font-size:42px;font-style:italic;font-weight:300;color:#fff;line-height:1.1;">${title}</h1>
    <p style="margin:14px 0 0;font-family:'Jost','Helvetica Neue',Arial;font-size:14px;font-weight:300;color:rgba(255,255,255,0.8);line-height:1.7;">${sub}</p>
    ${badge ? `<div style="display:inline-block;margin-top:14px;background:${badge.startsWith('#') ? badge : '#2d7a34'};color:#fff;font-family:'Jost',sans-serif;font-size:10px;letter-spacing:2px;text-transform:uppercase;padding:5px 14px;">${badge.startsWith('#') ? '' : badge}</div>` : ''}
  </td></tr>`;
}

function greeting(name: string) {
  const first = name.trim().split(' ')[0];
  return `<p style="margin:0 0 8px;font-family:'Cormorant Garamond',Georgia,serif;font-size:28px;color:#2a2218;line-height:1.2;">Hola, <span style="font-style:italic;color:#7a6a52;">${first}</span></p>`;
}

function divider() {
  return `<table role="presentation" width="48" cellspacing="0" cellpadding="0" border="0" style="margin:24px 0;"><tr><td style="height:1px;background-color:#c9b99a;"></td></tr></table>`;
}

function ctaButton(text: string, url: string, color = '#2a2218') {
  return `
  <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:32px auto;">
    <tr><td style="background-color:${color};padding:16px 38px;">
      <a href="${url}" style="font-family:'Jost','Helvetica Neue',Arial;font-size:11px;letter-spacing:3px;text-transform:uppercase;color:#faf8f5;text-decoration:none;display:block;">${text}</a>
    </td></tr>
  </table>`;
}

function contact() {
  return `
  <tr><td class="mp" style="background-color:#faf8f5;padding:32px 48px;border-top:1px solid #e4ddd3;">
    <p style="margin:0 0 8px;font-family:'Jost','Helvetica Neue',Arial;font-size:13px;color:#2a2218;">📞 <a href="tel:+524891007679" style="color:#2a2218;">+52 489-100-7679</a></p>
    <p style="margin:0 0 8px;font-family:'Jost','Helvetica Neue',Arial;font-size:13px;color:#2a2218;">📧 <a href="mailto:reservas@paraisoencantado.com" style="color:#2a2218;">reservas@paraisoencantado.com</a></p>
    <p style="margin:0;font-family:'Jost','Helvetica Neue',Arial;font-size:13px;color:#2a2218;">💬 <a href="https://wa.me/${WA_NUMBER}" style="color:#2a2218;">WhatsApp directo</a></p>
  </td></tr>`;
}

function footer() {
  return `
  <tr><td class="mplg" style="background-color:#f0ebe3;padding:44px 48px;text-align:center;">
    <p style="margin:0 0 12px;font-family:'Cormorant Garamond',Georgia,serif;font-size:18px;letter-spacing:3px;text-transform:uppercase;color:#8a7d6b;">Paraíso Encantado</p>
    <p style="margin:0 0 16px;font-family:'Jost','Helvetica Neue',Arial;font-size:11px;color:#a09080;line-height:1.6;">Hotel Paraíso Encantado · Xilitla, San Luis Potosí 79900 · México<br>A pasos del Jardín Surrealista de Edward James</p>
    <p style="margin:0;font-family:'Jost','Helvetica Neue',Arial;font-size:10px;color:#b8aa9a;">© ${new Date().getFullYear()} Hotel Paraíso Encantado · Todos los derechos reservados</p>
  </td></tr>`;
}

function wrap(subject: string, body: string) {
  return `<!DOCTYPE html>
<html lang="es"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${subject}</title>
<style>${BASE_CSS}</style>
</head><body>
<div class="wrapper">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
    <tr><td style="padding:16px 0;text-align:center;">
      <p style="margin:0;font-family:'Jost','Helvetica Neue',Arial;font-size:11px;letter-spacing:3px;text-transform:uppercase;color:#8a7d6b;">Xilitla · San Luis Potosí · México</p>
    </td></tr>
  </table>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
    <tr><td align="center">
      <table class="container" role="presentation" width="620" cellspacing="0" cellpadding="0" border="0">
        ${body}
        ${contact()}
        ${footer()}
      </table>
    </td></tr>
  </table>
</div></body></html>`;
}

// ── Carta: correos que le PIDEN algo al huésped ─────────────────────────────
// 13 nov 2026: la encuesta de prueba cayó en «Promociones» de Gmail y en 15 días
// los correos tuvieron 0% de clics. El diseño de boletín (banda oscura, fuentes de
// Google, ~10 ligas, pie de «derechos reservados») es lo que Gmail manda ahí.
// La encuesta y el check-in van como carta: texto, una o dos ligas, sin imágenes
// ni fondos, firmada por una persona y con versión de solo texto.
const FIRMA_HTML = 'Manolo<br>Paraíso Encantado · Xilitla<br>WhatsApp 489 100 7679';
const FIRMA_TEXTO = 'Manolo\nParaíso Encantado · Xilitla\nWhatsApp 489 100 7679';

function esc(s: string): string {
  return s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] as string));
}

function primerNombre(nombre: string): string {
  return nombre.trim().split(' ')[0] || '';
}

// «lunes 9 de noviembre», para ir a media frase.
function fechaEnFrase(dateStr: string): string {
  return formatDateEs(dateStr).toLowerCase().replace(',', '');
}

function carta(asunto: string, parrafos: string[]): string {
  const ps = parrafos.map(t => `<p style="margin:0 0 16px;">${t}</p>`).join('\n');
  return `<!DOCTYPE html>
<html lang="es"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(asunto)}</title></head>
<body style="margin:0;padding:0;">
<div style="max-width:560px;margin:0 auto;padding:24px 20px;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.6;color:#222222;">
${ps}
<p style="margin:24px 0 0;">${FIRMA_HTML}</p>
</div></body></html>`;
}

function ligaCarta(texto: string, url: string): string {
  return `<a href="${url}" style="color:#1a5fb4;font-weight:bold;">${texto}</a>`;
}

// ── 1. Post-stay +1 día: Encuesta de satisfacción ──────────────────────────
type DatosEncuesta = {
  customerName: string; confirmacion: string;
  checkin: string; checkout: string; habitaciones: string;
};

function urlEncuesta(confirmacion: string): string {
  return `${BASE_URL}/encuesta?conf=${encodeURIComponent(confirmacion)}`;
}

export function surveySubject(customerName: string): string {
  return `${primerNombre(customerName)}, ¿cómo fue tu estancia en Paraíso Encantado?`;
}

export function buildSurveyEmailHtml(data: DatosEncuesta): string {
  // Las estrellas llevan a la encuesta con la calificación ya elegida: el huésped
  // llega con la primera pregunta contestada, que es lo que sostiene la tasa de
  // respuesta. La estrella se guarda al primer toque en la página.
  const encuestaUrl = urlEncuesta(data.confirmacion);
  const estrellas = [1, 2, 3, 4, 5].map(n =>
    `<a href="${encuestaUrl}&r=${n}" style="color:#c99a1e;text-decoration:none;">★</a>`).join(' ');
  return carta(surveySubject(data.customerName), [
    `Hola, ${esc(primerNombre(data.customerName))}:`,
    `Gracias por quedarte con nosotros del ${fechaEnFrase(data.checkin)} al ${fechaEnFrase(data.checkout)}. ¿Qué tal te fue?`,
    `Toca una estrella para calificar tu estancia. Se abre una encuesta de cuatro preguntas (limpieza, atención, desayuno y descanso) que te toma un minuto:`,
    `<span style="font-size:34px;line-height:1.2;letter-spacing:4px;">${estrellas}</span><br><span style="font-size:12px;color:#777777;">1 = mal · 5 = excelente</span>`,
    `Leemos cada respuesta y es lo que usamos para arreglar cosas antes de que le toquen al siguiente huésped. Si prefieres, contesta este correo.`,
  ]);
}

export function surveyEmailText(data: DatosEncuesta): string {
  return [
    `Hola, ${primerNombre(data.customerName)}:`,
    `Gracias por quedarte con nosotros del ${fechaEnFrase(data.checkin)} al ${fechaEnFrase(data.checkout)}. ¿Qué tal te fue?`,
    `Califica tu estancia en esta encuesta de cuatro preguntas (te toma un minuto):\n${urlEncuesta(data.confirmacion)}`,
    `Leemos cada respuesta y es lo que usamos para arreglar cosas antes de que le toquen al siguiente huésped. Si prefieres, contesta este correo.`,
    FIRMA_TEXTO,
  ].join('\n\n');
}

// ── 2. Post-stay +7 días: Invitación Google Maps ───────────────────────────
export function buildReviewEmailHtml(data: {
  customerName: string; confirmacion: string; checkin: string;
}): string {
  const first = data.customerName.trim().split(' ')[0];
  const body = `
    ${hero('Una semana después del paraíso', 'Tu opinión llega más lejos de lo que imaginas.', 'Hace 7 días dejaste Paraíso Encantado. ¿Nos dejas una reseña en Google?')}
    <tr><td class="mplg" style="background-color:#faf8f5;padding:52px 48px;">
      ${greeting(data.customerName)}
      <p style="margin:16px 0 32px;font-family:'Jost','Helvetica Neue',Arial;font-size:15px;font-weight:300;color:#4a3f30;line-height:1.85;">
        Hace una semana te despediste de la selva surreal de Xilitla. Tu opinión en Google ayuda a que otros viajeros encuentren su próximo paraíso — y solo toma 2 minutos. 🙏
      </p>
      ${ctaButton('Dejar mi reseña en Google ★', REVIEW_URL)}
      <p style="font-family:'Cormorant Garamond',Georgia,serif;font-size:17px;font-style:italic;color:#5a4e3c;text-align:center;line-height:1.7;margin:32px 0 0;">
        "Cada reseña es una historia que llega a quienes todavía no han descubierto Xilitla."
      </p>
    </td></tr>`;
  return wrap(`${first}, ¿nos dejas una reseña en Google?`, body);
}

// ── 3. Post-stay +30 días: Oferta de regreso ──────────────────────────────
export function buildReturnOfferEmailHtml(data: {
  customerName: string; confirmacion: string;
  promoExpiry: string;
}): string {
  const first = data.customerName.trim().split(' ')[0];
  const bookingUrl = `${BASE_URL}/reservar?promo=${PROMO_CODE}`;
  const body = `
    ${hero('Una oferta solo para ti', 'Vuelve cuando quieras.', 'El paraíso te recuerda y tiene algo especial reservado para ti.')}
    <tr><td class="mplg" style="background-color:#faf8f5;padding:52px 48px;">
      ${greeting(data.customerName)}
      <p style="margin:16px 0 32px;font-family:'Jost','Helvetica Neue',Arial;font-size:15px;font-weight:300;color:#4a3f30;line-height:1.85;">
        Han pasado 30 días desde que te fuiste y el paraíso todavía te recuerda. Como agradecimiento por haber confiado en nosotros, te ofrecemos <strong>${PROMO_DISCOUNT} de descuento</strong> en tu próxima estancia.
      </p>
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="border:1px solid #c9b99a;background-color:#fdf9f4;margin:0 0 32px;">
        <tr><td style="padding:28px 32px;text-align:center;">
          <p style="margin:0 0 10px;font-family:'Jost','Helvetica Neue',Arial;font-size:10px;letter-spacing:3px;text-transform:uppercase;color:#9a8a74;">Tu código de descuento exclusivo</p>
          <p style="margin:0 0 8px;font-family:'Cormorant Garamond',Georgia,serif;font-size:38px;font-weight:500;color:#2a2218;letter-spacing:4px;">${PROMO_CODE}</p>
          <p style="margin:0;font-family:'Jost','Helvetica Neue',Arial;font-size:12px;color:#9a8a74;">${PROMO_DISCOUNT} de descuento · Válido hasta el ${data.promoExpiry}</p>
        </td></tr>
      </table>
      <p style="font-family:'Jost','Helvetica Neue',Arial;font-size:13px;color:#9a8a74;text-align:center;margin:0 0 8px;">
        Aplica en cualquier suite disponible. Menciona el código al reservar por WhatsApp o úsalo en el motor en línea.
      </p>
      ${ctaButton(`Reservar con ${PROMO_DISCOUNT} de descuento`, bookingUrl)}
    </td></tr>`;
  return wrap(`${first}, tu paraíso te espera — ${PROMO_DISCOUNT} de descuento exclusivo`, body);
}

// ── 4. Pre-llegada -3 días: Restaurante ────────────────────────────────────
export function buildToursEmailHtml(data: {
  customerName: string; confirmacion: string;
  checkin: string; checkinFormatted: string;
}): string {
  const first = data.customerName.trim().split(' ')[0];
  const waText = encodeURIComponent(`Hola, llego el ${data.checkinFormatted} (confirmación ${data.confirmacion}) y quiero apartar un tour.`);
  // Los tours los organiza el equipo de tours (Tours Huasteca Potosina), no la
  // recepción del hotel: el WhatsApp de este correo va a su número.
  const waUrl = `https://wa.me/${TOURS_WA_NUMBER}?text=${waText}`;
  // Los tres que más se reservan. Precios y duraciones vienen de /experiencias:
  // si cambian allá, cámbialos aquí — el correo no debe prometer otra cosa.
  // 2 oct 2026: duraciones alineadas con tours.ts (12 h los de día completo, 8 h la Ruta Surrealista).
  const tours = [
    { name: 'Expedición Tamul', url: TOURS_RESERVAR_URL, desc: 'La cascada más alta de San Luis Potosí, remontando el río en canoa', meta: '12 h · $1,550' },
    { name: 'Ruta Acuática', url: TOURS_RESERVAR_URL, desc: 'Puente de Dios y, a elegir, Hacienda Los Gómez con las siete cascadas o Tamasopo', meta: '12 h · $1,600' },
    { name: 'Ruta Surrealista', url: TOURS_RESERVAR_URL, desc: 'Jardín de Edward James, manantiales y selva — a 5 min del hotel', meta: '8 h · $1,400' },
  ].map(t => `
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="border-bottom:1px solid #e4ddd3;margin-bottom:4px;">
      <tr>
        <td style="padding:16px 0;width:72%;vertical-align:top;">
          <p style="font-family:'Cormorant Garamond',Georgia,serif;font-size:18px;color:#2a2218;margin:0 0 4px;">
            <a href="${t.url}" style="color:#2a2218;text-decoration:none;">${t.name}</a>
          </p>
          <p style="font-family:'Jost','Helvetica Neue',Arial;font-size:12px;color:#9a8a74;margin:0;">${t.desc}</p>
        </td>
        <td style="padding:16px 0 16px 16px;text-align:right;vertical-align:top;white-space:nowrap;">
          <p style="font-family:'Jost','Helvetica Neue',Arial;font-size:12px;color:#5a7a5c;margin:0;">${t.meta}</p>
          <p style="font-family:'Jost','Helvetica Neue',Arial;font-size:10px;color:#9a8a74;margin:2px 0 0;">por persona</p>
        </td>
      </tr>
    </table>`).join('');

  const body = `
    ${hero('Tu viaje empieza en 3 días', '¿Ya elegiste tus tours?', 'Experiencias guiadas · Paraíso Encantado')}
    <tr><td class="mplg" style="background-color:#faf8f5;padding:52px 48px;">
      ${greeting(data.customerName)}
      <p style="margin:16px 0 32px;font-family:'Jost','Helvetica Neue',Arial;font-size:15px;font-weight:300;color:#4a3f30;line-height:1.85;">
        En <strong>3 días</strong> llegas a Paraíso Encantado. Los tours de día completo pasan por ti al hotel,
        y en temporada alta los cupos —sobre todo el de Tamul— se agotan con días de anticipación.
        Vale la pena apartarlos antes de llegar:
      </p>
      ${tours}
      <p style="font-family:'Jost','Helvetica Neue',Arial;font-size:12px;color:#9a8a74;margin:16px 0 0;">
        Traslado desde el hotel, desayuno buffet, entradas y guía certificado incluidos
      </p>
      ${ctaButton('Ver todos los tours', TOURS_RESERVAR_URL, '#2a2218')}
      <p style="font-family:'Jost','Helvetica Neue',Arial;font-size:13px;color:#4a3f30;text-align:center;margin:0 0 6px;">
        ¿Prefieres que te lo armen? <a href="${waUrl}" style="color:#5a7a5c;">Escríbele a nuestro equipo de tours por WhatsApp</a> (+52 489 109 0388)
      </p>
      <p style="font-family:'Jost','Helvetica Neue',Arial;font-size:12px;color:#9a8a74;text-align:center;margin:0;">
        También puedes llamarnos al +52 489-100-7679
      </p>
    </td></tr>`;
  return wrap(`${first}, ¿ya elegiste tus tours en la Huasteca?`, body);
}

// ── 5. Pre-llegada día del checkin: Guía de bienvenida ────────────────────
export function buildWelcomeGuideEmailHtml(data: {
  customerName: string; confirmacion: string;
  checkin: string; habitaciones: string;
}): string {
  const first = data.customerName.trim().split(' ')[0];
  const mapsUrl = 'https://maps.google.com/?q=Hotel+Paraíso+Encantado,+Xilitla,+SLP';

  const body = `
    ${hero('Hoy es el día', 'Tu paraíso, hoy.', '¡El momento que esperabas ha llegado! Aquí todo lo que necesitas saber.')}
    <tr><td class="mplg" style="background-color:#faf8f5;padding:52px 48px;">
      ${greeting(data.customerName)}
      <p style="margin:16px 0 32px;font-family:'Jost','Helvetica Neue',Arial;font-size:15px;font-weight:300;color:#4a3f30;line-height:1.85;">
        ¡Hoy es el día! En unas horas estarás rodeado de la selva surreal de Xilitla. Aquí tu guía de llegada.
      </p>

      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="border:1px solid #c9b99a;background-color:#fdf9f4;margin:0 0 32px;">
        <tr><td style="padding:24px 32px;">
          <p style="margin:0 0 8px;font-family:'Jost','Helvetica Neue',Arial;font-size:10px;letter-spacing:3px;text-transform:uppercase;color:#9a8a74;">Tu confirmación</p>
          <p style="margin:0 0 16px;font-family:'Cormorant Garamond',Georgia,serif;font-size:28px;font-weight:500;color:#2a2218;">${data.confirmacion}</p>
          <p style="margin:0;font-family:'Jost','Helvetica Neue',Arial;font-size:13px;color:#4a3f30;">
            🏠 <strong>${data.habitaciones}</strong><br>
            📅 Check-in a partir de las <strong>3:00 PM</strong><br>
            📅 Check-out antes de las <strong>12:00 PM</strong>
          </p>
        </td></tr>
      </table>

      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#f4f0e8;margin:0 0 32px;">
        <tr>
          <td style="width:50%;padding:20px;vertical-align:top;border-right:1px solid #e4ddd3;border-bottom:1px solid #e4ddd3;">
            <p style="margin:0 0 8px;font-family:'Cormorant Garamond',Georgia,serif;font-size:17px;color:#2a2218;">📍 Cómo llegar</p>
            <p style="margin:0;font-family:'Jost','Helvetica Neue',Arial;font-size:12px;color:#4a3f30;line-height:1.5;">
              Camino a las Pozas 10, Xilitla, SLP 79900<br>
              <a href="${mapsUrl}" style="color:#8a6830;text-decoration:underline;">Ver en Google Maps</a>
            </p>
          </td>
          <td style="width:50%;padding:20px;vertical-align:top;border-bottom:1px solid #e4ddd3;">
            <p style="margin:0 0 8px;font-family:'Cormorant Garamond',Georgia,serif;font-size:17px;color:#2a2218;">🌿 Cerca del hotel</p>
            <p style="margin:0;font-family:'Jost','Helvetica Neue',Arial;font-size:12px;color:#4a3f30;line-height:1.5;">
              Jardín Surrealista de Edward James<br>
              Cascadas · Pozas naturales · Centro histórico
            </p>
          </td>
        </tr>
        <tr>
          <td style="width:50%;padding:20px;vertical-align:top;border-right:1px solid #e4ddd3;">
            <p style="margin:0 0 8px;font-family:'Cormorant Garamond',Georgia,serif;font-size:17px;color:#2a2218;">🌊 Tours disponibles</p>
            <p style="margin:0;font-family:'Jost','Helvetica Neue',Arial;font-size:12px;color:#4a3f30;line-height:1.5;">
              Expedición Tamul · Cascadas del Meco<br>
              Ruta Surrealista · Puente de Dios<br>
              <a href="${TOURS_RESERVAR_URL}" style="color:#8a6830;text-decoration:underline;">Reservar un tour</a>
            </p>
          </td>
          <td style="width:50%;padding:20px;vertical-align:top;">
            <p style="margin:0 0 8px;font-family:'Cormorant Garamond',Georgia,serif;font-size:17px;color:#2a2218;">🍽️ Restaurante</p>
            <p style="margin:0;font-family:'Jost','Helvetica Neue',Arial;font-size:12px;color:#4a3f30;line-height:1.5;">
              El Papán Huasteco<br>
              Horario: 8:00 AM – 8:00 PM<br>
              Cocina típica huasteca
            </p>
          </td>
        </tr>
      </table>

      <p style="font-family:'Cormorant Garamond',Georgia,serif;font-size:19px;font-style:italic;color:#5a4e3c;text-align:center;line-height:1.7;margin:0 0 32px;">
        "Te esperamos con los brazos abiertos y el corazón lleno. 🌿"
      </p>
      ${ctaButton('¿Alguna pregunta? Escríbenos por WhatsApp', `https://wa.me/${WA_NUMBER}`)}
    </td></tr>`;
  return wrap(`¡Hoy es el día, ${first}! — Tu suite te espera`, body);
}

// ── Check-in previo: el día anterior (1) y 3 h antes de la entrada (2) ──────
// Pedido del dueño (13 nov 2026). La liga lleva una firma (lib/checkin.ts): nadie
// puede abrir el check-in de otra reserva cambiando el folio.
// El correo 1 puede salir la misma mañana de la llegada (si reservó tarde), así
// que el asunto no dice «mañana». Van como carta (ver `carta`), no como boletín.
export function checkinSubject(customerName: string, variante: 1 | 2): string {
  const first = primerNombre(customerName);
  return variante === 1
    ? `${first}, tu check-in de 1 minuto antes de llegar`
    : `${first}, te esperamos hoy: haz tu check-in antes de llegar`;
}

type DatosCheckin = { customerName: string; checkin: string; variante: 1 | 2; liga: string };

function parrafosCheckin(d: DatosCheckin, liga: (texto: string) => string): string[] {
  return [
    d.variante === 1
      ? `Tu llegada es el ${fechaEnFrase(d.checkin)}. Para tener tu suite lista, cuéntanos de dónde vienes, a qué hora llegas y el motivo de tu viaje. Te toma un minuto desde el celular:`
      : `Hoy te esperamos a partir de las 3:00 pm y todavía no recibimos tu check-in. Hazlo antes de llegar y te recibimos más rápido; son unas cuantas preguntas:`,
    liga('Hacer mi check-in'),
    `Si nos dices tu cumpleaños, ese día te mandamos un regalo: 20% de descuento en tu próxima reserva.`,
    `${d.variante === 1 ? 'La entrada es a partir de las 3:00 pm. ' : ''}Si llegas antes o muy tarde, contesta este correo o escríbenos por WhatsApp y nos organizamos.`,
  ];
}

export function buildCheckinEmailHtml(data: DatosCheckin): string {
  return carta(checkinSubject(data.customerName, data.variante), [
    `Hola, ${esc(primerNombre(data.customerName))}:`,
    ...parrafosCheckin(data, t => ligaCarta(`${t} →`, data.liga)),
  ]);
}

export function checkinEmailText(data: DatosCheckin): string {
  return [
    `Hola, ${primerNombre(data.customerName)}:`,
    ...parrafosCheckin(data, t => `${t}: ${data.liga}`),
    FIRMA_TEXTO,
  ].join('\n\n');
}

// ── Cumpleaños: felicitación con código de 20% para la próxima reserva ───────
// Solo a quien lo autorizó en el check-in (casilla de promociones). Lleva liga de
// baja: es un correo de promoción.
export function cumpleSubject(nombre: string): string {
  const first = nombre.trim().split(' ')[0];
  return `¡Feliz cumpleaños, ${first}! 🎂 Tu regalo: 20% en tu próxima reserva`;
}

export function buildCumpleEmailHtml(data: {
  nombre: string; codigo: string; venceEl: string; diasAtraso: number; fechaCumple: string; ligaBaja: string;
}): string {
  const reservar = `${BASE_URL}/reservar?promo=${encodeURIComponent(data.codigo)}`;
  const vence = new Date(`${data.venceEl}T12:00:00`).toLocaleDateString('es-MX', { day: 'numeric', month: 'long', year: 'numeric' });
  const cuando = data.diasAtraso === 0
    ? 'Hoy es tu día y en Paraíso Encantado queríamos estar presentes.'
    : `El ${new Date(`${data.fechaCumple}T12:00:00`).toLocaleDateString('es-MX', { day: 'numeric', month: 'long' })} fue tu cumpleaños y no queríamos dejarlo pasar.`;
  const body = `
    ${hero('De parte de todo el hotel', '¡Feliz cumpleaños!', 'Que este año traiga muchas escapadas.')}
    <tr><td class="mplg" style="background-color:#faf8f5;padding:52px 48px;">
      ${greeting(data.nombre)}
      <p style="margin:16px 0 0;font-family:'Jost','Helvetica Neue',Arial;font-size:15px;font-weight:300;color:#4a3f30;line-height:1.85;">
        ${cuando} Como regalo, tienes <strong>20% de descuento en las suites</strong> en tu próxima reserva.
      </p>
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:28px 0 0;">
        <tr><td bgcolor="#f5f0e8" style="background-color:#f5f0e8;border:1px dashed #c9b99a;padding:26px 20px;text-align:center;">
          <p style="margin:0 0 6px;font-family:'Jost','Helvetica Neue',Arial;font-size:10px;letter-spacing:3px;text-transform:uppercase;color:#9a8a74;">Tu código</p>
          <p style="margin:0;font-family:'Jost','Helvetica Neue',Arial,sans-serif;font-size:28px;font-weight:500;letter-spacing:3px;color:#2a2218;">${data.codigo}</p>
          <p style="margin:10px 0 0;font-family:'Jost','Helvetica Neue',Arial;font-size:12px;color:#9a8a74;line-height:1.7;">
            Reserva antes del ${vence}. La estancia puede ser después.<br>Un solo uso · 20% sobre las suites · desayuno y extras a precio normal
          </p>
        </td></tr>
      </table>
      ${ctaButton('Reservar con mi regalo', reservar)}
      <p style="margin:0;font-family:'Jost','Helvetica Neue',Arial;font-size:13px;color:#9a8a74;text-align:center;line-height:1.7;">
        El código se aplica solo al reservar en paraisoencantado.com.
      </p>
    </td></tr>
    <tr><td class="mp" style="background-color:#faf8f5;padding:0 48px 28px;text-align:center;">
      <p style="margin:0;font-family:'Jost','Helvetica Neue',Arial;font-size:11px;color:#b8aa9a;line-height:1.7;">
        Recibes este correo porque en tu check-in aceptaste nuestras promociones.
        <a href="${data.ligaBaja}" style="color:#8a7d6b;text-decoration:underline;">Darme de baja</a>
      </p>
    </td></tr>`;
  return wrap(cumpleSubject(data.nombre), body);
}
