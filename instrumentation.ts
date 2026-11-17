/**
 * instrumentation.ts
 * Next ejecuta `register()` una sola vez al iniciar el servidor. Lo usamos para
 * arrancar los temporizadores en-proceso.
 *
 * Los imports van DENTRO del guard `NEXT_RUNTIME === 'nodejs'` (patrón oficial de
 * Next): así webpack excluye googleapis del bundle del runtime edge, donde no
 * existe el módulo `http` y rompería la compilación.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    // Cada programador arranca por su cuenta: si uno falla al cargar, los demás siguen
    // (antes, un solo error saltaba todos los que venían después).
    const arrancar = async (nombre: string, cargar: () => Promise<void>) => {
      try { await cargar(); }
      catch (e: any) { console.error(`[instrumentation] no arrancó ${nombre}:`, e?.message || e); }
    };

    // Disparo diario de las secuencias de email (antes dependía de un cron
    // externo de Railway que murió en silencio). Ver lib/email-scheduler.ts.
    await arrancar('email-scheduler', async () => {
      const { startEmailScheduler } = await import('@/lib/email-scheduler');
      startEmailScheduler();
    });

    // Correos de recuperación de reservas incompletas (cada 30 min).
    // Ver lib/recovery-scheduler.ts.
    await arrancar('recovery-scheduler', async () => {
      const { startRecoveryScheduler } = await import('@/lib/recovery-scheduler');
      startRecoveryScheduler();
    });

    // Precios dinámicos: reglas + análisis de demanda, 1x/día a las 6:00 MX.
    // Ver lib/precios-scheduler.ts.
    await arrancar('precios-scheduler', async () => {
      const { startPreciosScheduler } = await import('@/lib/precios-scheduler');
      startPreciosScheduler();
    });

    // Correos de check-in previo (día anterior y 3 h antes de la entrada), cada 30 min.
    // Ver lib/checkin-scheduler.ts.
    await arrancar('checkin-scheduler', async () => {
      const { startCheckinScheduler } = await import('@/lib/checkin-scheduler');
      startCheckinScheduler();
    });
  }
}
