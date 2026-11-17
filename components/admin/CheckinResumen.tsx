'use client';

/**
 * Respuestas del check-in previo dentro del detalle de una reserva.
 * Si el huésped no lo ha hecho, lo dice: recepción sabe que hay que preguntarle al llegar.
 */
import { useEffect, useState } from 'react';
import type { CheckinPanel } from '@/app/api/admin/checkin/route';
import styles from './Modal.module.css';

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

function cumple(fecha: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(fecha);
  return m ? `${Number(m[3])} ${MESES[Number(m[2]) - 1]} ${m[1]}` : '';
}

export default function CheckinResumen({ folio }: { folio: string }) {
  const [datos, setDatos] = useState<CheckinPanel | null | undefined>(undefined);

  useEffect(() => {
    let vivo = true;
    fetch('/api/admin/checkin')
      .then(r => (r.ok ? r.json() : Promise.reject()))
      .then(b => { if (vivo) setDatos(b?.checkins?.[folio] ?? null); })
      .catch(() => { if (vivo) setDatos(null); });
    return () => { vivo = false; };
  }, [folio]);

  if (datos === undefined) return null;
  if (datos === null) {
    return <p className={styles.checkinVacio}>Check-in previo: todavía no lo hace.</p>;
  }
  const filas: [string, string][] = [
    ['Viene de', datos.procedencia],
    ['Llega', datos.horaLlegada],
    ['Motivo', datos.motivo],
    ['Viaja', datos.conQuien],
    ['Primera vez en la Huasteca', datos.primeraVez],
    ['Cumpleaños', cumple(datos.cumpleanos)],
    ['Nos conoció por', datos.comoNosConocio],
    ['Peticiones', datos.peticiones],
  ].filter(([, v]) => v) as [string, string][];
  return (
    <section className={styles.checkinBox} aria-label="Check-in previo">
      <p className={styles.checkinTitulo}>
        ✓ Check-in hecho el {new Date(datos.completadoEn).toLocaleDateString('es-MX', { day: 'numeric', month: 'short', timeZone: 'America/Mexico_City' })}
        {datos.aceptaPromos ? ' · acepta promociones' : ''}
      </p>
      <dl className={styles.checkinLista}>
        {filas.map(([k, v]) => (
          <div key={k}><dt>{k}</dt><dd>{v}</dd></div>
        ))}
      </dl>
    </section>
  );
}
