/**
 * una-a-la-vez.ts — evita que dos corridas del mismo cron se encimen.
 *
 * Un cron lento, un curl a mano o el traslape de un despliegue leerían el mismo
 * «ya enviados» y mandarían el mismo correo dos veces. Si una corrida lleva más de
 * `maxMs` se da por colgada (p. ej. una llamada a Google que nunca contestó) y deja
 * entrar a la siguiente: sin esto, una corrida atorada pararía el cron para siempre.
 */
export function unaALaVez(maxMs = 10 * 60_000) {
  let desde = 0;
  return async function correrUna<T>(fn: () => Promise<T>): Promise<T | 'ocupado'> {
    if (desde && Date.now() - desde < maxMs) return 'ocupado';
    const mio = Date.now();
    desde = mio;
    try { return await fn(); } finally { if (desde === mio) desde = 0; }
  };
}
