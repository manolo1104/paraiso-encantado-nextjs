/**
 * checkin-scheduler.ts
 * Dispara /api/cron/checkin cada 30 min, en el mismo proceso del servidor (mismo
 * patrón y misma razón que lib/recovery-scheduler.ts: un cron externo ya nos
 * falló en silencio). Las ventanas y la deduplicación viven en la ruta, así que un
 * disparo de más no reenvía nada.
 *
 * Cada 30 min porque el segundo correo es «3 horas antes» de la entrada (12:00):
 * con media hora de resolución sale entre las 12:00 y las 12:30.
 */

const CHECK_INTERVAL_MS = 30 * 60 * 1000;
const FIRST_DELAY_MS = 2 * 60 * 1000; // 2 min tras el arranque (después de los otros dos)

let started = false;

async function tick(): Promise<void> {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    console.warn('[checkin-scheduler] CRON_SECRET no configurado — no se dispara');
    return;
  }
  try {
    const port = process.env.PORT || '3000';
    const res = await fetch(`http://127.0.0.1:${port}/api/cron/checkin`, {
      headers: { authorization: `Bearer ${secret}` },
      // Una corrida colgada no debe quedarse esperando para siempre (la ruta ya
      // rechaza corridas encimadas con 409, pero así el programador también avisa).
      signal: AbortSignal.timeout(5 * 60_000),
    });
    const body: any = await res.json().catch(() => ({}));
    if (!res.ok || body?.enviados || body?.errores) {
      console.log(`[checkin-scheduler] HTTP ${res.status} — enviados:${body?.enviados} errores:${body?.errores}`);
    }
  } catch (e: any) {
    console.error('[checkin-scheduler] fallo al disparar:', e?.message || e);
  }
}

export function startCheckinScheduler(): void {
  if (started) return; // evita doble arranque (hot-reload en desarrollo)
  const enabled = process.env.NODE_ENV === 'production' || process.env.CHECKIN_SCHEDULER_DEV === '1';
  if (!enabled) {
    console.log('[checkin-scheduler] deshabilitado fuera de producción (usa CHECKIN_SCHEDULER_DEV=1)');
    return;
  }
  started = true;
  console.log(`[checkin-scheduler] iniciado — revisa cada ${CHECK_INTERVAL_MS / 60000} min`);
  setTimeout(() => {
    void tick();
    setInterval(() => void tick(), CHECK_INTERVAL_MS);
  }, FIRST_DELAY_MS);
}
