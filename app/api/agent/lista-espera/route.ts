import { NextRequest, NextResponse } from 'next/server';
import { isAgentRequest } from '@/lib/agent-auth';
import { getSheetsClient, sheetsCall } from '@/lib/sheets';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const TAB = 'ListaEspera';
const ENCABEZADOS = ['Fecha', 'Nombre', 'WhatsApp', 'Correo', 'Llegada', 'Salida', 'Personas', 'Suite deseada', 'Notas', 'Estado'];
const texto = (v: unknown) => { const s = String(v ?? '').slice(0, 200); return /^[=+\-@]/.test(s) ? `'${s}` : s; };

/** Camila anota a un cliente que no encontró lugar («avísame si se libera»). Solo con token. */
export async function POST(req: NextRequest) {
  if (!isAgentRequest(req)) return NextResponse.json({ error: 'agent_token_required' }, { status: 401 });
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const ymd = /^\d{4}-\d{2}-\d{2}$/;
  if (!b || !ymd.test(String(b.checkin)) || !ymd.test(String(b.checkout))) {
    return NextResponse.json({ error: 'fechas inválidas' }, { status: 400 });
  }
  const client = await getSheetsClient();
  const sid = process.env.GOOGLE_SHEET_ID;
  if (!client || !sid) return NextResponse.json({ error: 'Sheets no configurado' }, { status: 503 });
  const fila = [
    new Date().toLocaleString('es-MX', { timeZone: 'America/Mexico_City' }),
    texto(b.nombre), texto(String(b.whatsapp || '').replace(/[^\d]/g, '')), texto(b.correo),
    String(b.checkin), String(b.checkout), Number(b.personas) || '', texto(b.suite), texto(b.notas), 'ESPERANDO',
  ];
  const append = () => sheetsCall(() => client.spreadsheets.values.append({
    spreadsheetId: sid, range: `${TAB}!A:J`, valueInputOption: 'RAW', requestBody: { values: [fila] },
  }));
  try {
    await append();
  } catch (e: any) {
    if (!/parse range|Unable to|notFound|404/i.test(String(e?.message))) {
      return NextResponse.json({ error: e.message }, { status: 502 });
    }
    await sheetsCall(() => client.spreadsheets.batchUpdate({
      spreadsheetId: sid, requestBody: { requests: [{ addSheet: { properties: { title: TAB } } }] },
    })).catch(() => {});
    await sheetsCall(() => client.spreadsheets.values.update({
      spreadsheetId: sid, range: `${TAB}!A1`, valueInputOption: 'RAW', requestBody: { values: [ENCABEZADOS] },
    })).catch(() => {});
    await append();
  }
  return NextResponse.json({ ok: true });
}
