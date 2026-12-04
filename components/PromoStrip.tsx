import EntreSemanaDesde from './EntreSemanaDesde';
import styles from './PromoStrip.module.css';

/**
 * 🔴 INTERRUPTOR (17 oct 2026), APAGADO: el aviso «De lunes a jueves desde $X
 * · Viernes y sábado desde $Y» dentro de esta franja.
 *
 * El componente ya está hecho y probado (lee el precio real del calendario y
 * se esconde solo si entre semana no sale más barato). Está apagado porque el
 * revisor de negocio del 13 oct pidió no poner la tarifa de entre semana en la
 * portada (recibe los anuncios, la ven los clientes de WhatsApp y Booking, y
 * la marca no se vende por precio) y dejarla en el calendario, que ya la
 * enseña, hasta que se sepa cuántos BLOQUEADO de lunes a jueves son ventas.
 * Para encenderlo, `true` y desplegar; nada más cambia.
 *
 * Constante local de un Server Component: no viaja a ningún archivo «use
 * client», así que no hay riesgo de [object Object].
 */
const ENTRE_SEMANA_EN_PORTADA = false;

/**
 * La oferta «3ª Noche Gratis» (XILITLA3MX) que vivía en esta franja se quitó el
 * 2 dic 2026 por decisión de Manolo. Sin el aviso de entre semana encendido, la
 * franja no pinta nada.
 */
export default function PromoStrip() {
  if (!ENTRE_SEMANA_EN_PORTADA) return null;
  return (
    <aside className={styles.strip} aria-label="Precio entre semana">
      {/* Precio real de lunes a jueves contra viernes y sábado (16 oct 2026).
          Sale del motor, no está escrito a mano, y si entre semana no sale
          más barato no se pinta. Apagado por ahora: ver el interruptor arriba. */}
      <EntreSemanaDesde variante="franja" origen="portada" diferido />
    </aside>
  );
}
