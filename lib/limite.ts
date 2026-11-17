/**
 * limite.ts — límite de peticiones por IP, en memoria del proceso.
 * Alcanza porque Railway corre una sola réplica (ver lib/email-scheduler.ts);
 * con varias, cada una contaría por su lado.
 */
const golpes = new Map<string, number[]>();

/** true si esa IP ya hizo `max` peticiones en la ventana; si no, cuenta esta. */
export function excedeLimite(clave: string, max: number, ventanaMs: number): boolean {
  const ahora = Date.now();
  const recientes = (golpes.get(clave) || []).filter(t => ahora - t < ventanaMs);
  if (recientes.length >= max) { golpes.set(clave, recientes); return true; }
  recientes.push(ahora);
  golpes.set(clave, recientes);
  if (golpes.size > 5000) golpes.clear(); // no crecer sin fin
  return false;
}

// Direcciones internas: si el proxy agrega saltos propios después del cliente no deben
// confundirse con él (todos los visitantes compartirían un solo contador).
const PRIVADA = /^(10\.|127\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|169\.254\.|::1$|f[cd][0-9a-f]{2}:)/i;

/**
 * IP del visitante. El cliente puede escribir su propio `x-forwarded-for`, y el
 * proxy AGREGA la IP real al final: por eso se toma la última pública, no la primera
 * (con la primera, quien cambiara ese encabezado se saltaba cualquier límite).
 */
export function ipDe(req: Request): string {
  const cadena = (req.headers.get('x-forwarded-for') || '').split(',').map(x => x.trim()).filter(Boolean);
  for (let i = cadena.length - 1; i >= 0; i--) if (!PRIVADA.test(cadena[i])) return cadena[i];
  return cadena[0] || 'sin-ip';
}
