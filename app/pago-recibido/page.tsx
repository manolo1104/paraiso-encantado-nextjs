import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Pago recibido · Hotel Paraíso Encantado',
  robots: { index: false, follow: false },
};

type Props = { searchParams: Promise<{ folio?: string; cancelado?: string; vencida?: string }> };

/** A esta página regresa Stripe después de pagar (o cancelar) una liga de WhatsApp. */
export default async function PagoRecibido({ searchParams }: Props) {
  const { folio, cancelado, vencida } = await searchParams;
  const limpio = typeof folio === 'string' && /^WA-[A-Z0-9]{4,20}$/.test(folio) ? folio : null;
  const wa = 'https://wa.me/524891007679';
  return (
    <main style={{ minHeight: '70vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '48px 20px', background: '#f7f4ec' }}>
      <div style={{ maxWidth: 480, width: '100%', background: '#fff', borderRadius: 16, padding: '36px 28px', textAlign: 'center', boxShadow: '0 8px 30px rgba(0,0,0,.06)' }}>
        {vencida ? (
          <>
            <h1 style={{ fontSize: 26, margin: '0 0 12px', color: '#1f3b2c' }}>Esta liga ya no está activa</h1>
            <p style={{ color: '#444', lineHeight: 1.6, margin: 0 }}>
              Las ligas de pago duran unas horas y se apagan si la cotización cambia. Escríbenos por WhatsApp y Camila te manda una nueva al momento. No se hizo ningún cargo.
            </p>
          </>
        ) : cancelado ? (
          <>
            <h1 style={{ fontSize: 26, margin: '0 0 12px', color: '#1f3b2c' }}>No se hizo ningún cargo</h1>
            <p style={{ color: '#444', lineHeight: 1.6, margin: 0 }}>
              Tu liga de pago sigue activa{limpio ? <> para el folio <strong>{limpio}</strong></> : null}.
              Puedes volver a abrirla desde WhatsApp cuando quieras.
            </p>
          </>
        ) : (
          <>
            <div style={{ fontSize: 44, marginBottom: 8 }} aria-hidden>🌿</div>
            <h1 style={{ fontSize: 26, margin: '0 0 12px', color: '#1f3b2c' }}>¡Recibimos tu pago!</h1>
            <p style={{ color: '#444', lineHeight: 1.6, margin: 0 }}>
              {limpio ? <>Folio <strong>{limpio}</strong>. </> : null}
              En unos minutos Camila te manda por WhatsApp y por correo la confirmación de tu reserva, con lo pagado, el saldo y la información de llegada.
            </p>
          </>
        )}
        <a href={wa} style={{ display: 'inline-block', marginTop: 24, padding: '12px 22px', borderRadius: 999, background: '#1f3b2c', color: '#fff', textDecoration: 'none', fontWeight: 600 }}>
          Volver a WhatsApp
        </a>
      </div>
    </main>
  );
}
