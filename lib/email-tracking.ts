import { getSheetsClient, sheetsCall } from '@/lib/sheets';

const SHEET_ID = process.env.GOOGLE_SHEET_ID!;
const TAB_SENT  = 'EmailsEnviados';
// Para probar en local sin escribir en la pestaña real: FEEDBACK_TAB=FeedbackPrueba.
const TAB_FB    = process.env.FEEDBACK_TAB || 'Feedback';

export type EmailSequenceType =
  | 'post_day1'    // +1 día después checkout: encuesta
  | 'post_day7'    // +7 días: invitación Google Maps
  | 'post_day30'   // +30 días: oferta de regreso
  | 'pre_day3'     // -3 días antes checkin: restaurante
  | 'pre_checkin'  // día del checkin: guía de bienvenida
  | 'checkin_1'    // check-in previo: el día anterior
  | 'checkin_2'    // check-in previo: 3 h antes de la entrada (si no lo hizo)
  | `cumple_${number}`; // felicitación de cumpleaños de ese año (la clave es el correo, no un folio)

export interface SentEmailRecord {
  confirmacion: string;
  emailType: EmailSequenceType;
  enviadoAt: string;
  emailDestino: string;
  resendId: string;
}

async function ensureTab(client: NonNullable<Awaited<ReturnType<typeof getSheetsClient>>>, title: string, headers: string[]) {
  try {
    const res = await client.spreadsheets.values.get({ spreadsheetId: SHEET_ID, range: `${title}!1:1` });
    const actuales = (res.data.values?.[0] || []) as string[];
    // La pestaña ya existía con menos columnas de las que ahora escribimos (pasó
    // al agregar la encuesta a Feedback): se completa el encabezado o los datos
    // nuevos quedan en columnas sin nombre.
    if (actuales.length < headers.length) {
      await client.spreadsheets.values.update({
        spreadsheetId: SHEET_ID,
        range: `${title}!A1`,
        valueInputOption: 'RAW',
        requestBody: { values: [headers] },
      });
    }
  } catch {
    await client.spreadsheets.batchUpdate({
      spreadsheetId: SHEET_ID,
      requestBody: { requests: [{ addSheet: { properties: { title } } }] },
    });
    await client.spreadsheets.values.update({
      spreadsheetId: SHEET_ID,
      range: `${title}!A1`,
      valueInputOption: 'RAW',
      requestBody: { values: [headers] },
    });
  }
}

export async function getEmailsSent(): Promise<Set<string>> {
  const client = await getSheetsClient();
  if (!client) return new Set();
  await ensureTab(client, TAB_SENT, ['Confirmacion', 'EmailType', 'EnviadoAt', 'EmailDestino', 'ResendId']);
  // Si la lectura falla NO se devuelve vacío: «nadie ha recibido nada» haría que cada
  // vuelta reenvíe todo. Quien llama aborta la corrida y se reintenta en la siguiente.
  const res = await sheetsCall(() => client.spreadsheets.values.get({ spreadsheetId: SHEET_ID, range: `${TAB_SENT}!A:B` }));
  const rows = (res.data.values || []).slice(1);
  return new Set(rows.filter(r => r[0] && r[1]).map(r => `${r[0]}:${r[1]}`));
}

/** Igual que getEmailsSent, pero con la fecha de envío (`folio:tipo` → ISO). */
export async function getEmailsSentConFecha(): Promise<Map<string, string>> {
  const client = await getSheetsClient();
  if (!client) return new Map();
  await ensureTab(client, TAB_SENT, ['Confirmacion', 'EmailType', 'EnviadoAt', 'EmailDestino', 'ResendId']);
  // Igual que arriba: si la lectura falla, se lanza el error (no se devuelve vacío).
  const res = await sheetsCall(() => client.spreadsheets.values.get({ spreadsheetId: SHEET_ID, range: `${TAB_SENT}!A:C` }));
  const rows = (res.data.values || []).slice(1);
  return new Map(rows.filter(r => r[0] && r[1]).map(r => [`${r[0]}:${r[1]}`, String(r[2] || '')]));
}

export async function markEmailSent(record: SentEmailRecord): Promise<void> {
  const client = await getSheetsClient();
  if (!client) return;
  await ensureTab(client, TAB_SENT, ['Confirmacion', 'EmailType', 'EnviadoAt', 'EmailDestino', 'ResendId']);
  await client.spreadsheets.values.append({
    spreadsheetId: SHEET_ID,
    range: `${TAB_SENT}!A:E`,
    valueInputOption: 'USER_ENTERED',
    requestBody: { values: [[record.confirmacion, record.emailType, record.enviadoAt, record.emailDestino, record.resendId]] },
  });
}

/** Respuestas de la encuesta de 1 minuto (ver app/encuesta/preguntas.ts). */
export interface FeedbackDetalle {
  limpieza?: number;
  agua?: number;
  descanso?: number;
  desayuno?: number;
  atencion?: number;
  spa?: number;
  /** 'Sin problema' | 'Un poco' | 'Me perdí' */
  llegada?: string;
  /** 'sí' | 'no' */
  tour?: string;
  /** Calificación del guía, solo si tomó tour */
  guia?: number;
  /** NPS 0-10 */
  nps?: number;
}

export async function saveFeedback(
  confirmacion: string, rating: number, comment: string, ip: string,
  detalle?: FeedbackDetalle,
  parcial = false,
): Promise<void> {
  const client = await getSheetsClient();
  if (!client) return;
  await ensureTab(client, TAB_FB, [
    'Fecha', 'Confirmacion', 'Rating', 'Comentario', 'IP',
    'Limpieza', 'AguaCaliente', 'Descanso', 'Desayuno', 'Atencion',
    'SpaPrivado', 'Llegada', 'TomoTour', 'Guia', 'NPS',
  ]);
  const fila = [
    new Date().toISOString(), confirmacion, rating, comment, ip,
    detalle?.limpieza ?? '', detalle?.agua ?? '', detalle?.descanso ?? '',
    detalle?.desayuno ?? '', detalle?.atencion ?? '', detalle?.spa ?? '',
    detalle?.llegada ?? '', detalle?.tour ?? '', detalle?.guia ?? '',
    detalle?.nps ?? '',
  ];
  // Una fila por folio: la estrella se guarda al primer toque en /encuesta y la
  // encuesta completa REEMPLAZA esa fila (antes cada envío agregaba una nueva y,
  // si el huésped no terminaba, no quedaba nada). Sin folio siempre se agrega.
  let filaExistente = -1;
  if (confirmacion && confirmacion !== '(sin folio)') {
    try {
      const r = await client.spreadsheets.values.get({ spreadsheetId: SHEET_ID, range: `${TAB_FB}!B:B` });
      const col = (r.data.values || []) as string[][];
      for (let i = col.length - 1; i >= 1; i--) if ((col[i]?.[0] || '') === confirmacion) { filaExistente = i + 1; break; }
    } catch { /* si no se puede leer, se agrega */ }
  }
  // RAW y no USER_ENTERED: un comentario que empiece con "=" o "+" se guardaría
  // como fórmula rota (#ERROR!) y perderíamos lo que dijo el huésped.
  if (filaExistente > 0 && parcial) {
    // Una estrella suelta nunca pisa una encuesta ya contestada (puede llegar
    // después del envío completo si salieron casi al mismo tiempo).
    try {
      const r = await client.spreadsheets.values.get({ spreadsheetId: SHEET_ID, range: `${TAB_FB}!D${filaExistente}:O${filaExistente}` });
      // D = comentario, E = IP (la trae también la estrella suelta), F…O = respuestas.
      const celdas = (r.data.values?.[0] || []) as string[];
      if (celdas.some((v, i) => i !== 1 && String(v ?? '').trim() !== '')) return;
    } catch { return; }
  }
  if (filaExistente > 0) {
    await client.spreadsheets.values.update({
      spreadsheetId: SHEET_ID,
      range: `${TAB_FB}!A${filaExistente}:O${filaExistente}`,
      valueInputOption: 'RAW',
      requestBody: { values: [fila] },
    });
  } else {
    await client.spreadsheets.values.append({
      spreadsheetId: SHEET_ID,
      range: `${TAB_FB}!A:O`,
      valueInputOption: 'RAW',
      requestBody: { values: [fila] },
    });
  }
}
