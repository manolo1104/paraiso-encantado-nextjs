/**
 * GET /api/admin/checkin — respuestas del check-in previo, por folio.
 * Protegida por middleware.ts (cookie del panel), como todo /api/admin.
 */
import { NextResponse } from 'next/server';
import { leerCheckins } from '@/lib/checkin';
import { CON_QUIEN, FUENTES, HORAS_LLEGADA, MOTIVOS, OTRO_PAIS, textoDe } from '@/lib/checkin-reglas';

export const dynamic = 'force-dynamic';

export interface CheckinPanel {
  completadoEn: string;
  procedencia: string;
  cumpleanos: string;
  motivo: string;
  conQuien: string;
  horaLlegada: string;
  primeraVez: string;
  comoNosConocio: string;
  peticiones: string;
  aceptaPromos: boolean;
}

export async function GET() {
  try {
    const out: Record<string, CheckinPanel> = {};
    for (const c of await leerCheckins()) {
      if (!c.completadoEn) continue;
      const lugar = c.estado === OTRO_PAIS ? c.pais : c.estado;
      out[c.folio] = {
        completadoEn: c.completadoEn,
        procedencia: [c.ciudad, lugar].filter(Boolean).join(', '),
        cumpleanos: c.fechaNacimiento,
        motivo: textoDe(MOTIVOS, c.motivo),
        conQuien: textoDe(CON_QUIEN, c.conQuien),
        horaLlegada: textoDe(HORAS_LLEGADA, c.horaLlegada),
        primeraVez: c.primeraVez === 'si' ? 'Sí' : c.primeraVez === 'no' ? 'No' : '',
        comoNosConocio: c.comoNosConocio ? textoDe(FUENTES, c.comoNosConocio) : '',
        peticiones: c.peticiones,
        aceptaPromos: c.aceptaPromos && !c.bajaEn,
      };
    }
    return NextResponse.json({ checkins: out });
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || 'No se pudo leer la hoja' }, { status: 500 });
  }
}
