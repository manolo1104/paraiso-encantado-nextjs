import type { Metadata } from 'next';
import { getAllBookings } from '@/lib/admin/sheets-admin';
import { folioDeToken, leerCheckins } from '@/lib/checkin';
import CheckinForm, { type Previo } from './CheckinForm';
import styles from './checkin.module.css';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Tu check-in · Hotel Paraíso Encantado',
  // Página privada de cada reserva: fuera de los buscadores.
  robots: { index: false, follow: false },
};

const WA = 'https://wa.me/524891007679';

function fechaLarga(iso: string): string {
  const d = new Date(`${iso}T12:00:00`);
  if (isNaN(d.getTime())) return iso;
  const s = d.toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long' });
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function LigaQueNoFunciona() {
  return (
    <main className={styles.main}>
      <div className={styles.card}>
        <p className={styles.eyebrow}>Check-in</p>
        <h1 className={styles.title}>Este enlace <em>no funciona</em></h1>
        <p className={styles.body}>
          Puede que esté incompleto o que la reserva ya no esté activa. Escríbenos por WhatsApp y
          hacemos tu check-in contigo.
        </p>
        <a className={styles.primaryBtn} href={WA} target="_blank" rel="noopener noreferrer">Escribir por WhatsApp</a>
      </div>
    </main>
  );
}

/**
 * Abrir esta página NO graba nada: los antivirus de correo abren todas las ligas.
 * Solo cuenta el botón «Enviar» (POST /api/checkin).
 */
export default async function CheckinPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const folio = folioDeToken(token);
  if (!folio) return <LigaQueNoFunciona />;

  const reserva = (await getAllBookings()).find(b => b.confirmacion === folio);
  if (!reserva || reserva.estado === 'CANCELADA') return <LigaQueNoFunciona />;

  const anterior = (await leerCheckins().catch(() => [])).find(c => c.folio === folio);
  const previo: Previo | null = anterior?.completadoEn ? {
    estado: anterior.estado, pais: anterior.pais, ciudad: anterior.ciudad,
    fechaNacimiento: anterior.fechaNacimiento, motivo: anterior.motivo, conQuien: anterior.conQuien,
    horaLlegada: anterior.horaLlegada, primeraVez: anterior.primeraVez,
    comoNosConocio: anterior.comoNosConocio, peticiones: anterior.peticiones,
    aceptaPromos: anterior.aceptaPromos,
  } : null;

  const nombre = reserva.cliente.trim().split(/\s+/)[0] || '';
  const suites = reserva.habitaciones.replace(/\s*\([^)]*\)/g, '');

  return (
    <main className={styles.main}>
      <div className={styles.card} data-clarity-mask="true">
        <p className={styles.eyebrow}>Check-in · 1 minuto</p>
        <h1 className={styles.title}>{nombre ? <>{nombre}, </> : null}<em>te esperamos</em></h1>
        <p className={styles.resumen}>
          Llegada: <strong>{fechaLarga(reserva.checkin)}</strong>, a partir de las 3:00 pm<br />
          {suites}<br />
          Reserva {folio}
        </p>
        <CheckinForm
          token={token}
          pedirFuente={!reserva.comoNosConocio}
          puedePromos={(reserva.email || '').includes('@')}
          previo={previo}
        />
      </div>
    </main>
  );
}
