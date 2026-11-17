import Link from 'next/link';
import type { Metadata } from 'next';
import styles from '../legal.module.css';

export const metadata: Metadata = {
  title: 'Política de Privacidad | Hotel Paraíso Encantado · Xilitla',
  alternates: { canonical: 'https://www.paraisoencantado.com/politica-privacidad' },
  robots: { index: false, follow: true },
};

export default function PoliticaPrivacidad() {
  return (
    <main className={styles.main}>
      <nav className={styles.breadcrumb}>
        <Link href="/">Inicio</Link>
        <span> / </span>
        <span>Política de Privacidad</span>
      </nav>
      <div className={styles.content}>
        <h1>Política de Privacidad</h1>
        <p className={styles.subtitle}>Hotel Paraíso Encantado · Xilitla, San Luis Potosí</p>

        <section>
          <h2>Información que Recopilamos</h2>
          <p>Recopilamos únicamente la información necesaria para procesar su reservación: nombre completo, correo electrónico, número de teléfono y datos de pago. Los datos de pago son procesados de forma segura por Stripe y no son almacenados en nuestros servidores.</p>
          <p><strong>Check-in previo (opcional).</strong> Antes de su llegada le enviamos un formulario por correo. Si lo llena, guardamos lo que usted nos cuente: estado o país y ciudad de procedencia, motivo del viaje, con quién viaja, hora aproximada de llegada, si es su primera visita a la Huasteca, cómo nos conoció, fecha de nacimiento (opcional) y peticiones especiales (opcional).</p>
          <p><strong>Datos de salud.</strong> El campo de peticiones es de texto libre. Si usted decide contarnos ahí una alergia u otra condición de salud (dato personal sensible), la usamos únicamente para atenderle durante su estancia. Al enviar el formulario nos da su consentimiento expreso para ello; puede pedirnos que lo borremos escribiendo a reservas@paraisoencantado.com.</p>
        </section>

        <section>
          <h2>Uso de la Información</h2>
          <p>Su información se utiliza exclusivamente para:</p>
          <ul>
            <li>Confirmar y gestionar su reservación</li>
            <li>Comunicarnos con usted respecto a su estadía</li>
            <li>Enviar confirmaciones y facturas</li>
            <li>Preparar su llegada con lo que nos cuente en el check-in previo</li>
            <li>Mejorar nuestros servicios (datos anónimos y agregados)</li>
          </ul>
          <p><strong>Finalidad secundaria, solo con su autorización:</strong> felicitarle en su cumpleaños con un beneficio (un código de descuento para su próxima reserva) y enviarle promociones del hotel. Solo lo hacemos si marca la casilla correspondiente en el check-in. Puede negarse dejándola sin marcar, o darse de baja en cualquier momento con el enlace «Darme de baja» que incluye cada correo de promoción, sin que eso afecte su reservación.</p>
        </section>

        <section>
          <h2>Compartición de Datos</h2>
          <p>No vendemos, cedemos ni compartimos su información personal con terceros, excepto cuando sea requerido por ley o sea estrictamente necesario para procesar su reservación (e.g., procesador de pagos). Para operar usamos proveedores que tratan los datos por cuenta del hotel: Stripe (pagos), Google (almacenamiento de reservas y respuestas), Resend (envío de correos) y Railway (alojamiento del sitio).</p>
        </section>

        <section>
          <h2>Cookies y Analíticas</h2>
          <p>Utilizamos Google Tag Manager para analíticas de uso del sitio web (datos anónimos).</p>
          <p>También utilizamos <strong>Microsoft Clarity</strong>, que registra de forma automática cómo se navega por el sitio: páginas visitadas, clics, desplazamiento y movimientos del cursor. Esa información se reproduce después como una grabación anónima de la visita y como mapas de calor, y nos sirve para detectar qué partes del sitio confunden o estorban.</p>
          <p>Estas grabaciones <strong>no incluyen sus datos personales</strong>: los campos de los formularios (nombre, correo, teléfono, peticiones especiales) y los datos que aparecen en pantalla durante la reserva se transmiten ocultos, y los datos de su tarjeta nunca son visibles porque se capturan directamente en el entorno seguro de nuestro procesador de pagos. Tampoco se graba el panel interno de administración del hotel.</p>
          <p>Puede desactivar las cookies en la configuración de su navegador, o bloquear la medición mediante la <a href="https://privacy.microsoft.com/es-mx/privacystatement" target="_blank" rel="noopener noreferrer">declaración de privacidad de Microsoft</a>, que explica cómo trata esta información.</p>
        </section>

        <section>
          <h2>Sus Derechos</h2>
          <p>Conforme a la Ley Federal de Protección de Datos Personales en Posesión de los Particulares (LFPDPPP), usted tiene derecho de Acceso, Rectificación, Cancelación y Oposición (ARCO) sobre sus datos personales. Contáctenos en <a href="mailto:reservas@paraisoencantado.com">reservas@paraisoencantado.com</a>.</p>
        </section>

        {/* Cambiar junto con AVISO_VERSION de lib/checkin-reglas.ts: se guarda con cada check-in. */}
        <p className={styles.lastUpdate}>Última actualización: 16 de noviembre de 2026</p>
        <Link href="/" className={styles.backBtn}>← Volver al inicio</Link>
      </div>
    </main>
  );
}
