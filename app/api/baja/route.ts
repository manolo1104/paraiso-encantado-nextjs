/**
 * /api/baja?e=correo&f=firma — «Darme de baja» de las promociones (cumpleaños y ofertas).
 *
 * GET  → solo muestra una página con el botón «Confirmar». NO cambia nada: los
 *        antivirus de correo (Outlook Safe Links, etc.) abren todas las ligas y
 *        darían de baja a la gente sin que lo pida.
 * POST → da la baja. Lo usa ese botón y también el «Cancelar suscripción» de un clic
 *        de Gmail/Outlook (cabecera List-Unsubscribe-Post del correo de cumpleaños).
 *
 * La firma (lib/checkin.ts) evita que alguien dé de baja a otro. Apaga el permiso de
 * promociones de todos los check-ins de ese correo.
 */
import { NextRequest, NextResponse } from 'next/server';
import { bajaValida, darDeBaja } from '@/lib/checkin';
import { excedeLimite, ipDe } from '@/lib/limite';

export const dynamic = 'force-dynamic';

function pagina(titulo: string, texto: string, status = 200, extra = '') {
  const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${titulo} · Paraíso Encantado</title></head>
<body style="margin:0;background:#f0ebe3;font-family:'Helvetica Neue',Arial,sans-serif;color:#2a2218">
<main style="max-width:480px;margin:0 auto;padding:64px 20px;text-align:center">
<p style="font-size:11px;letter-spacing:3px;text-transform:uppercase;color:#8a7d6b">Paraíso Encantado</p>
<h1 style="font-family:Georgia,serif;font-weight:300;font-size:30px;margin:12px 0">${titulo}</h1>
<p style="font-size:15px;line-height:1.7;color:#5a4e3c">${texto}</p>
${extra}
<p style="margin-top:28px"><a href="https://www.paraisoencantado.com" style="color:#2a2218">Ir al sitio</a></p>
</main></body></html>`;
  return new NextResponse(html, { status, headers: { 'content-type': 'text/html; charset=utf-8' } });
}

const SIN_ENLACE = 'Este enlace no funciona. Si quieres dejar de recibir promociones, responde cualquiera de nuestros correos y lo hacemos por ti.';

function datos(req: NextRequest): { e: string; f: string; valido: boolean } {
  const e = (req.nextUrl.searchParams.get('e') || '').trim().toLowerCase();
  const f = req.nextUrl.searchParams.get('f') || '';
  return { e, f, valido: e.includes('@') && bajaValida(e, f) };
}

export async function GET(req: NextRequest) {
  const { valido } = datos(req);
  if (!valido) return pagina('Enlace no válido', SIN_ENLACE, 400);
  // El formulario vuelve a esta misma ruta (mismos e y f) con POST.
  const boton = `<form method="POST" action="/api/baja${req.nextUrl.search.replace(/"/g, '&quot;')}" style="margin-top:24px">
<button type="submit" style="background:#2a2218;color:#faf8f5;border:0;padding:14px 32px;font-size:12px;letter-spacing:2px;text-transform:uppercase;cursor:pointer">Confirmar baja</button></form>`;
  return pagina(
    '¿Quieres dejar de recibir promociones?',
    'No te enviaremos más felicitaciones de cumpleaños ni ofertas. Seguirás recibiendo los correos de tus reservas (confirmación y avisos de llegada).',
    200, boton,
  );
}

export async function POST(req: NextRequest) {
  if (excedeLimite(`baja:${ipDe(req)}`, 20, 10 * 60_000)) {
    return pagina('Demasiados intentos', 'Espera unos minutos e inténtalo de nuevo.', 429);
  }
  const { e, valido } = datos(req);
  if (!valido) return pagina('Enlace no válido', SIN_ENLACE, 400);
  try {
    await darDeBaja(e);
  } catch (err: any) {
    console.error('[baja] no se pudo guardar:', err?.message || err);
    return pagina('No se pudo completar', 'Intenta de nuevo en unos minutos o responde cualquiera de nuestros correos y lo hacemos por ti.', 500);
  }
  return pagina('Listo, ya no te enviaremos promociones', 'Seguirás recibiendo solo los correos de tus reservas (confirmación y avisos de llegada).');
}
