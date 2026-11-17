'use client';

/**
 * Formulario del check-in previo. Reglas de diseño (las mismas de la encuesta):
 * se contesta con el pulgar, una columna, toques de 44px y nada de zoom en iOS
 * (campos de 16px). Las opciones y la validación salen de lib/checkin-reglas.ts,
 * la misma que vuelve a validar el servidor.
 */
import { useMemo, useState } from 'react';
import {
  CON_QUIEN, ESTADOS_MX, FUENTES, HORAS_LLEGADA, MOTIVOS, OTRO_PAIS,
  fechaNacimientoValida,
} from '@/lib/checkin-reglas';
import styles from './checkin.module.css';

const WA = 'https://wa.me/524891007679';
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

export interface Previo {
  estado: string; pais: string; ciudad: string; fechaNacimiento: string; motivo: string;
  conQuien: string; horaLlegada: string; primeraVez: '' | 'si' | 'no'; comoNosConocio: string;
  peticiones: string; aceptaPromos: boolean;
}

function hoyLocal(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function Chips({ opciones, valor, onChange, nombre }: {
  opciones: readonly { valor: string; texto: string }[]; valor: string; onChange: (v: string) => void; nombre: string;
}) {
  return (
    <div className={styles.chips} role="radiogroup" aria-label={nombre}>
      {opciones.map(o => (
        <button
          key={o.valor} type="button" role="radio" aria-checked={valor === o.valor}
          className={`${styles.chip} ${valor === o.valor ? styles.chipOn : ''}`}
          onClick={() => onChange(o.valor)}
        >{o.texto}</button>
      ))}
    </div>
  );
}

export default function CheckinForm({ token, pedirFuente, puedePromos, previo }: {
  token: string; pedirFuente: boolean; puedePromos: boolean; previo: Previo | null;
}) {
  const [estado, setEstado] = useState(previo?.estado || '');
  const [pais, setPais] = useState(previo?.pais || '');
  const [ciudad, setCiudad] = useState(previo?.ciudad || '');
  const [motivo, setMotivo] = useState(previo?.motivo || '');
  const [conQuien, setConQuien] = useState(previo?.conQuien || '');
  const [horaLlegada, setHoraLlegada] = useState(previo?.horaLlegada || '');
  const [primeraVez, setPrimeraVez] = useState<'' | 'si' | 'no'>(previo?.primeraVez || '');
  const [comoNosConocio, setComo] = useState(previo?.comoNosConocio || '');
  const [peticiones, setPeticiones] = useState(previo?.peticiones || '');
  const [fn] = useState(() => (previo?.fechaNacimiento || '').split('-'));
  const [anio, setAnio] = useState(fn[0] || '');
  const [mes, setMes] = useState(fn[1] || '');
  const [dia, setDia] = useState(fn[2] || '');
  // Si ya lo había enviado, ya aceptó el aviso: no se le vuelve a pedir la casilla.
  const [aceptaAviso, setAceptaAviso] = useState(Boolean(previo));
  const [aceptaPromos, setAceptaPromos] = useState(previo?.aceptaPromos ?? false);
  const [sitio, setSitio] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [listo, setListo] = useState(false);
  const [error, setError] = useState('');

  const anioActual = new Date().getFullYear();
  const anios = useMemo(() => Array.from({ length: 96 }, (_, i) => String(anioActual - 5 - i)), [anioActual]);
  // Con el año aún vacío se usa uno bisiesto, para que el 29 de febrero se pueda elegir.
  const diasDelMes = mes ? new Date(Number(anio || 2000), Number(mes), 0).getDate() : 31;

  function cambiarMesOAnio(nuevoMes: string, nuevoAnio: string) {
    setMes(nuevoMes); setAnio(nuevoAnio);
    const max = nuevoMes ? new Date(Number(nuevoAnio || 2000), Number(nuevoMes), 0).getDate() : 31;
    if (Number(dia) > max) setDia('');
  }

  const algoDeFecha = Boolean(dia || mes || anio);
  const fechaCompleta = dia && mes && anio ? `${anio}-${mes}-${dia}` : '';

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    const faltan: string[] = [];
    if (!estado) faltan.push('de qué estado nos visitas');
    if (estado === OTRO_PAIS && !pais.trim()) faltan.push('de qué país nos visitas');
    if (!motivo) faltan.push('el motivo del viaje');
    if (!conQuien) faltan.push('con quién viajas');
    if (!horaLlegada) faltan.push('a qué hora llegas');
    if (!primeraVez) faltan.push('si es tu primera vez en la Huasteca');
    if (pedirFuente && !comoNosConocio) faltan.push('cómo nos conociste');
    if (faltan.length) { setError(`Te falta contestar: ${faltan.join(', ')}.`); return; }
    if (algoDeFecha && !fechaCompleta) { setError('Completa tu fecha de cumpleaños (día, mes y año) o déjala vacía.'); return; }
    if (fechaCompleta && !fechaNacimientoValida(fechaCompleta, hoyLocal())) { setError('Esa fecha de cumpleaños no existe. Revísala.'); return; }
    if (!aceptaAviso) { setError('Para guardar tus datos necesitamos que aceptes el aviso de privacidad.'); return; }

    setEnviando(true);
    setError('');
    try {
      const res = await fetch('/api/checkin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token, sitio, estado, pais, ciudad, fechaNacimiento: fechaCompleta, motivo, conQuien,
          horaLlegada, primeraVez, comoNosConocio, peticiones, aceptaAviso,
          aceptaPromos: puedePromos && aceptaPromos,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body?.error || 'No se pudo enviar.');
      setListo(true);
      window.scrollTo({ top: 0 });
    } catch (err: any) {
      setError(`${err?.message || 'No se pudo enviar.'} Si sigue fallando, escríbenos por WhatsApp.`);
      setEnviando(false);
    }
  }

  if (listo) {
    return (
      <div>
        <h2 className={styles.title}>Listo, <em>check-in hecho</em></h2>
        <p className={styles.body}>
          Gracias. Con esto tenemos tu llegada lista. Si cambia tu hora o necesitas algo, escríbenos
          por WhatsApp.
          {fechaCompleta && puedePromos && aceptaPromos ? ' Y el día de tu cumpleaños te llega tu regalo.' : ''}
        </p>
        <a className={styles.primaryBtn} href={WA} target="_blank" rel="noopener noreferrer">Escribir por WhatsApp</a>
      </div>
    );
  }

  return (
    <form
      onSubmit={enviar}
      noValidate
      // En cuanto corrige algo, el aviso rojo viejo estorba: se quita (y vuelve si al enviar sigue faltando).
      onChangeCapture={() => { if (error) setError(''); }}
      onClickCapture={e => { if (error && !(e.target as HTMLElement).closest('button[type="submit"]')) setError(''); }}
    >
      <p className={styles.body}>
        {previo
          ? 'Ya tenemos tu check-in. Si algo cambió, corrígelo y vuelve a enviarlo.'
          : 'Unas preguntas rápidas para tener todo listo cuando llegues.'}
      </p>

      <fieldset className={styles.field}>
        <label className={styles.legend} htmlFor="ci-estado">¿De qué estado nos visitas?</label>
        <select id="ci-estado" className={styles.select} value={estado} onChange={e => setEstado(e.target.value)}>
          <option value="">Elige tu estado</option>
          {ESTADOS_MX.map(s => <option key={s} value={s}>{s}</option>)}
          <option value={OTRO_PAIS}>Vengo de otro país</option>
        </select>
        {estado === OTRO_PAIS && (
          <input
            id="ci-pais" className={`${styles.input} ${styles.espacio}`} value={pais} maxLength={60}
            onChange={e => setPais(e.target.value)} placeholder="¿De qué país?" autoComplete="country-name" aria-label="País"
          />
        )}
        <input
          id="ci-ciudad" className={`${styles.input} ${styles.espacio}`} value={ciudad} maxLength={80}
          onChange={e => setCiudad(e.target.value)} placeholder="Ciudad (opcional)" autoComplete="address-level2" aria-label="Ciudad (opcional)"
        />
      </fieldset>

      <fieldset className={styles.field}>
        <legend className={styles.legend}>¿Cuál es el motivo de tu viaje?</legend>
        <Chips nombre="Motivo del viaje" opciones={MOTIVOS} valor={motivo} onChange={setMotivo} />
      </fieldset>

      <fieldset className={styles.field}>
        <legend className={styles.legend}>¿Con quién viajas?</legend>
        <Chips nombre="Con quién viajas" opciones={CON_QUIEN} valor={conQuien} onChange={setConQuien} />
      </fieldset>

      <fieldset className={styles.field}>
        <legend className={styles.legend}>¿A qué hora crees que llegas?</legend>
        <p className={styles.hint}>La entrada es a partir de las 3:00 pm.</p>
        <Chips nombre="Hora de llegada" opciones={HORAS_LLEGADA} valor={horaLlegada} onChange={setHoraLlegada} />
      </fieldset>

      <fieldset className={styles.field}>
        <legend className={styles.legend}>¿Es tu primera vez en la Huasteca Potosina?</legend>
        <Chips
          nombre="Primera vez en la Huasteca"
          opciones={[{ valor: 'si', texto: 'Sí, primera vez' }, { valor: 'no', texto: 'No, ya había venido' }]}
          valor={primeraVez} onChange={v => setPrimeraVez(v as 'si' | 'no')}
        />
      </fieldset>

      {pedirFuente && (
        <fieldset className={styles.field}>
          <legend className={styles.legend}>¿Cómo nos conociste?</legend>
          <Chips nombre="Cómo nos conociste" opciones={FUENTES} valor={comoNosConocio} onChange={setComo} />
        </fieldset>
      )}

      <fieldset className={styles.field}>
        <legend className={styles.legend}>¿Cuándo es tu cumpleaños? <span className={styles.opt}>(opcional)</span></legend>
        <p className={styles.hint}>Ese día te mandamos un regalo: 20% de descuento en tu próxima reserva.</p>
        <div className={styles.fila}>
          <select className={styles.select} aria-label="Día" value={dia} onChange={e => setDia(e.target.value)}>
            <option value="">Día</option>
            {Array.from({ length: diasDelMes }, (_, i) => String(i + 1).padStart(2, '0')).map(d => (
              <option key={d} value={d}>{Number(d)}</option>
            ))}
          </select>
          <select className={styles.select} aria-label="Mes" value={mes} onChange={e => cambiarMesOAnio(e.target.value, anio)}>
            <option value="">Mes</option>
            {MESES.map((m, i) => <option key={m} value={String(i + 1).padStart(2, '0')}>{m}</option>)}
          </select>
          <select className={styles.select} aria-label="Año" value={anio} onChange={e => cambiarMesOAnio(mes, e.target.value)}>
            <option value="">Año</option>
            {anios.map(a => <option key={a} value={a}>{a}</option>)}
          </select>
        </div>
      </fieldset>

      <fieldset className={styles.field}>
        <label className={styles.legend} htmlFor="ci-peticiones">
          ¿Alergias, celebración o algo que debamos saber? <span className={styles.opt}>(opcional)</span>
        </label>
        <textarea
          id="ci-peticiones" className={styles.textarea} value={peticiones} maxLength={500}
          onChange={e => setPeticiones(e.target.value)}
          placeholder="Ej. llegamos con un bebé, es nuestro aniversario, alergia a la nuez…"
        />
        <p className={styles.hint}>
          Si nos cuentas una alergia u otra condición de salud, al enviar aceptas que la usemos solo para atenderte durante tu estancia.
        </p>
      </fieldset>

      {/* Trampa para robots: invisible para las personas. */}
      <div className={styles.trampa} aria-hidden="true">
        <label>No llenar <input tabIndex={-1} autoComplete="off" value={sitio} onChange={e => setSitio(e.target.value)} /></label>
      </div>

      <p className={styles.aviso}>
        Hotel Paraíso Encantado, en Xilitla, S.L.P., usará estos datos para preparar tu llegada y para
        estadísticas internas que nos ayudan a mejorar. Si marcas la segunda casilla, también para
        felicitarte en tu cumpleaños y mandarte promociones; puedes darte de baja cuando quieras.
      </p>
      <label className={styles.casilla}>
        <input type="checkbox" checked={aceptaAviso} onChange={e => setAceptaAviso(e.target.checked)} />
        <span>
          Leí el <a href="/politica-privacidad" target="_blank" rel="noopener noreferrer">aviso de privacidad</a> y
          acepto que usen mis datos para preparar mi llegada.
        </span>
      </label>
      {puedePromos && (
        <label className={styles.casilla}>
          <input type="checkbox" checked={aceptaPromos} onChange={e => setAceptaPromos(e.target.checked)} />
          <span>Quiero mi regalo de cumpleaños y recibir promociones por correo <span className={styles.opt}>(opcional)</span></span>
        </label>
      )}
      {puedePromos && fechaCompleta && !aceptaPromos && (
        <p className={styles.hint}>Para mandarte el regalo de cumpleaños necesitamos que marques esta casilla.</p>
      )}

      {error && <p className={styles.error} role="alert">{error}</p>}
      <button type="submit" className={styles.primaryBtn} disabled={enviando}>
        {enviando ? 'Enviando…' : previo ? 'Guardar cambios' : 'Enviar mi check-in'}
      </button>
      <a className={styles.secondaryLink} href={WA} target="_blank" rel="noopener noreferrer">¿Dudas? Escríbenos por WhatsApp</a>
    </form>
  );
}
