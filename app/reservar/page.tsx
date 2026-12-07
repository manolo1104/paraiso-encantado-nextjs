'use client';

import { useState, useEffect, useRef, Suspense } from 'react';
import Image from 'next/image';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { Wifi, Bath, BedDouble, Sparkles, Droplets, Users, Baby, Plus, Minus, ChevronRight, X, Tag, ShieldCheck, CalendarDays, ChevronLeft, Info, AlertTriangle, Check, Ban, Star, Flame, Clock } from 'lucide-react';
import {
  BOOKING_ROOMS,
  SUITE_ID_TO_ROOM_ID,
  BookingRoom,
  CartItem,
  BookingState,
  FactoresPorFecha,
  PromoCode,
  calcRoomStayTotal,
  calcRoomStayNormal,
  calcNights,
  calcCartSubtotal,
  calcPromoDiscount,
  validatePromo,
  esCodigoCumple,
  normalizarCodigo,
  VALID_PROMO_CODES,
  calcDepositAmount,
  saveBookingState,
  formatMXN,
} from '@/lib/booking';
import { recortarFactores } from '@/lib/precios';
import styles from './reservar.module.css';
import CheckoutProgressBar from '@/components/CheckoutProgressBar';
import TrustBadgesReservar from '@/components/TrustBadgesReservar';
import WhatsAppRecoveryWidget from '@/components/WhatsAppRecoveryWidget';
import RecentBookingsLive, { LiveBookingItem } from '@/components/RecentBookingsLive';
import { getQuoteForRoom, getStripQuotes } from '@/lib/review-quotes';
// Las cifras de la ficha de Google (540 el 13 oct 2026). Módulo normal, sin
// «use client» ni nada de servidor: se puede importar aquí.
import { HOTEL } from '@/lib/seo-hotel';
import { trackEvent } from '@/lib/analytics';
import { getHoldSessionId } from '@/lib/hold-session';
import StayDateField from '@/components/calendario/StayDateField';
import { cargarCalendario, useCalendario } from '@/hooks/useCalendario';
import { alternativas } from '@/lib/calendario';
import EntreSemanaDesde from '@/components/EntreSemanaDesde';

const API = '';
const WA_NUMBER = '524891007679';

// Formato corto para botones: "$2,000" (sin sufijo MXN)
function fmtShort(n: number): string {
  return `$${Math.round(n).toLocaleString('es-MX')}`;
}

// "9:42" para el cronómetro de apartado
function fmtCountdown(totalSeconds: number): string {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

// Por qué una suite no está disponible, y desde qué noche (viene del motor)
type UnavailableDetail = { room: string; date: string };

// "2026-08-15" → "sáb 15 de ago"
function fmtNight(date: string): string {
  const d = new Date(date + 'T12:00:00');
  if (isNaN(d.getTime())) return date;
  return d.toLocaleDateString('es-MX', { weekday: 'short', day: 'numeric', month: 'short' });
}

// "Hoy" en la zona horaria del hotel (no UTC) — evita bloquear reservas del mismo día por la tarde
function hotelToday(): string {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'America/Mexico_City' });
}

/** Fechas válidas de la liga (`?checkin=&checkout=`), de hoy en adelante; si no, null. */
function fechasDeLiga(sp: { get(k: string): string | null }): { checkin: string; checkout: string } | null {
  const ci = sp.get('checkin');
  const co = sp.get('checkout');
  if (!ci || !co || ci < hotelToday() || calcNights(ci, co) <= 0) return null;
  return { checkin: ci, checkout: co };
}

// ── Room Detail Drawer ────────────────────────────────────
function RoomDrawer({
  room,
  onClose,
  onAdd,
  onRemove,
  onBookNow,
  inCart,
  searched,
  guestCount,
  checkin,
  checkout,
  nights,
  factores,
}: {
  room: BookingRoom;
  onClose: () => void;
  onAdd: (room: BookingRoom) => void;
  onRemove: (id: number) => void;
  /** Ir directo al checkout con esta suite (carrito vacío y el grupo cabe). */
  onBookNow?: (room: BookingRoom) => void;
  inCart: boolean;
  searched: boolean;
  guestCount: number;
  checkin: string;
  checkout: string;
  nights: number;
  factores: FactoresPorFecha;
}) {
  const [imgIdx, setImgIdx] = useState(0);
  const total = searched ? calcRoomStayTotal(room, guestCount, checkin, checkout, factores) : null;
  // `normal` es el precio de lista (base x noches). Cuando el precio dinámico
  // BAJA, `total` queda por debajo y reaparecen el precio tachado y la insignia.
  const normal = searched ? calcRoomStayNormal(room, guestCount, checkin, checkout) : null;
  const hasDiscount = normal != null && total != null && normal > total;

  useEffect(() => {
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = ''; };
  }, []);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [onClose]);

  return (
    <div className={styles.drawerOverlay} onClick={onClose}>
      <div className={styles.drawer} onClick={e => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={room.name}>
        <div className={styles.drawerHeader}>
          <h2 className={styles.drawerTitle}>{room.name}</h2>
          <button className={styles.drawerClose} onClick={onClose} aria-label="Cerrar">
            <X size={20} strokeWidth={1.5} />
          </button>
        </div>

        <div className={styles.drawerGallery}>
          <div className={styles.drawerMainImg}>
            <Image
              src={room.images[imgIdx]}
              alt={`${room.name} — foto ${imgIdx + 1}`}
              fill
              sizes="(max-width: 768px) 100vw, 600px"
              className={styles.drawerMainImgEl}
              priority
            />
            {room.images.length > 1 && (
              <>
                <button className={styles.drawerPrev} onClick={() => setImgIdx(i => (i - 1 + room.images.length) % room.images.length)} aria-label="Foto anterior">
                  <ChevronLeft size={20} strokeWidth={2} />
                </button>
                <button className={styles.drawerNext} onClick={() => setImgIdx(i => (i + 1) % room.images.length)} aria-label="Foto siguiente">
                  <ChevronRight size={20} strokeWidth={2} />
                </button>
                <span className={styles.drawerImgCount}>{imgIdx + 1} / {room.images.length}</span>
              </>
            )}
          </div>
          {room.images.length > 1 && (
            <div className={styles.drawerThumbs}>
              {room.images.map((src, i) => (
                <button key={i} className={`${styles.drawerThumb} ${i === imgIdx ? styles.drawerThumbActive : ''}`} onClick={() => setImgIdx(i)} aria-label={`Foto ${i + 1}`}>
                  <Image src={src} alt="" fill sizes="80px" className={styles.drawerThumbImg} />
                </button>
              ))}
            </div>
          )}
        </div>

        <div className={styles.drawerBody}>
          <div className={styles.drawerMeta}>
            <span className={styles.drawerCategory}>{room.category}</span>
            <span className={styles.drawerMaxGuests}><Users size={13} strokeWidth={1.5} /> Hasta {room.maxGuests} personas</span>
          </div>
          <p className={styles.drawerDesc}>{room.description}</p>
          <div className={styles.drawerAttrs}>
            {room.attributes.wifi && <span><Wifi size={14} strokeWidth={1.5} /> WiFi incluido</span>}
            {room.attributes.spaPrivado && <span><Sparkles size={14} strokeWidth={1.5} /> Spa privado</span>}
            {room.attributes.jacuzzi && <span><Droplets size={14} strokeWidth={1.5} /> Tina de hidromasaje</span>}
            {room.attributes.kingBed && <span><BedDouble size={14} strokeWidth={1.5} /> Cama King Size</span>}
            {room.attributes.balcony && <span><Bath size={14} strokeWidth={1.5} /> Terraza / Balcón</span>}
          </div>
          <div className={styles.drawerSection}>
            <h3 className={styles.drawerSectionTitle}>Lo que incluye</h3>
            <ul className={styles.drawerFeatures}>
              {room.features.map(f => <li key={f}>{f}</li>)}
            </ul>
          </div>
          {(() => {
            const q = getQuoteForRoom(room.name, room.id);
            return (
              <blockquote className={styles.drawerQuote}>
                <div className={styles.reviewStars} aria-label={`${q.rating} de 5 estrellas`}>{'★'.repeat(q.rating)}</div>
                <p>“{q.text}”</p>
                {/* Sin «reseña de Google» (17 oct 2026): las de /reviews no tienen enlace a la ficha. */}
                <footer>{q.name} · {q.location}</footer>
              </blockquote>
            );
          })()}
          <div className={styles.drawerPricing}>
            {searched && total !== null ? (
              <>
                {hasDiscount && <span className={styles.drawerPriceNormal}>{formatMXN(normal!)}</span>}
                <span className={styles.drawerPriceMain}>{formatMXN(total)}</span>
                <span className={styles.drawerPriceSub}>{nights} noche{nights !== 1 ? 's' : ''} · {guestCount} adulto{guestCount !== 1 ? 's' : ''}</span>
                {hasDiscount && <span className={styles.drawerPriceSavings}>Ahorro: {formatMXN(normal! - total)} con tarifa entre semana</span>}
              </>
            ) : (
              <>
                <span className={styles.drawerPriceMain}>desde {formatMXN(room.price)}</span>
                <span className={styles.drawerPriceSub}>por noche · 2 personas</span>
              </>
            )}
          </div>
          {onBookNow ? (
            <>
              <button className={styles.drawerCta} onClick={() => onBookNow(room)}>
                Reservar esta suite — {formatMXN(total ?? room.price)}
              </button>
              <button className={styles.drawerSecondary} onClick={() => onAdd(room)}>
                + Agregar y elegir otra suite
              </button>
            </>
          ) : (
            <button
              className={`${styles.drawerCta} ${inCart ? styles.drawerCtaAdded : ''}`}
              onClick={() => inCart ? onRemove(room.id) : onAdd(room)}
              disabled={!searched}
            >
              {!searched ? 'Selecciona fechas para reservar' : inCart ? <><Check size={14} strokeWidth={2} /> Quitar del carrito</> : `Agregar al carrito — ${formatMXN(total ?? room.price)}`}
            </button>
          )}
          {!searched && <p className={styles.drawerCtaNote}>Elige tus fechas arriba y busca disponibilidad</p>}
        </div>
      </div>
    </div>
  );
}

// ── Inner page (needs useSearchParams) ───────────────────
function ReservarPageInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const resultsRef = useRef<HTMLDivElement>(null);
  const sidebarRef = useRef<HTMLDivElement>(null);

  // ── Search state ──────────────────────────────────────
  // Las fechas de la liga se toman desde el PRIMER pintado (también en el
  // servidor): así el buscador ya sale plegado y la lista no brinca ~350 px al
  // regresar la búsqueda (Clarity, nov 2026: CLS 0.075 → 0.63 en celular).
  // El efecto de abajo las vuelve a poner igual; las de sessionStorage solo
  // existen en el navegador y siguen llegando ahí.
  const [checkin, setCheckin] = useState(() => fechasDeLiga(searchParams)?.checkin ?? '');
  const [checkout, setCheckout] = useState(() => fechasDeLiga(searchParams)?.checkout ?? '');
  const [adults, setAdults] = useState(() => {
    const a = parseInt(searchParams.get('adults') || '', 10);
    return Math.max(1, Math.min(12, a || 2));
  });
  const [children, setChildren] = useState(0);
  const [searched, setSearched] = useState(false);
  const [searching, setSearching] = useState(false);
  const [unavailable, setUnavailable] = useState<string[]>([]);
  const [unavailableDetail, setUnavailableDetail] = useState<UnavailableDetail[]>([]);
  const [availabilityDegraded, setAvailabilityDegraded] = useState(false);
  // Calendario de precios dinámicos ('YYYY-MM-DD' → factor). Vacío = precios base.
  const [factores, setFactores] = useState<FactoresPorFecha>({});
  // Calendario de estancia (components/calendario). Se abre solo al entrar sin
  // fechas: antes la página buscaba «hoy → mañana» sin que nadie lo pidiera.
  const [calendarioAbierto, setCalendarioAbierto] = useState(false);
  // Celular: con fechas ya buscadas, el buscador se pliega a un renglón
  // («4 → 6 nov · 2 adultos · Cambiar») y la primera suite sube a la vista.
  const [editarBusqueda, setEditarBusqueda] = useState(false);
  // Cada búsqueda lleva un número; la respuesta de una búsqueda vieja (dos
  // rangos elegidos seguidos) se descarta en vez de pisar a la nueva.
  const searchSeqRef = useRef(0);
  const [autoSelectUnavailable, setAutoSelectUnavailable] = useState<string | null>(null);

  // ── Cart ──────────────────────────────────────────────
  const [cart, setCart] = useState<CartItem[]>([]);

  // ── Promo ─────────────────────────────────────────────
  const [promoInput, setPromoInput] = useState('');
  const [promoCode, setPromoCode] = useState<PromoCode | null>(null);
  const [promoDiscount, setPromoDiscount] = useState(0);
  const [promoError, setPromoError] = useState('');
  const [showPromoInput, setShowPromoInput] = useState(false);
  // Código que llega en la liga (`?promo=`: correo de cumpleaños o de regreso).
  // Se aplica solo en cuanto el huésped tiene una suite en el carrito.
  const promoDeLiga = useRef('');
  // Mientras se revisa el código de la liga, «Reservar» espera: si el huésped toca
  // antes de que termine, el código se perdía al guardar la reserva sin él.
  const [promoPendiente, setPromoPendiente] = useState(false);

  // ── UI ────────────────────────────────────────────────
  const [lightboxRoom, setLightboxRoom] = useState<BookingRoom | null>(null);
  const [lightboxIdx, setLightboxIdx] = useState(0);
  const lbTouchX = useRef<number | null>(null);
  const [detailRoom, setDetailRoom] = useState<BookingRoom | null>(null);

  // ── Apartado temporal REAL (cronómetro de 10 min) ─────
  const holdSessionRef = useRef<string>('');
  const holdHadRef = useRef(false);
  const [holdExpiresAt, setHoldExpiresAt] = useState<number | null>(null);
  const [holdRemaining, setHoldRemaining] = useState<number | null>(null);
  const [holdExpired, setHoldExpired] = useState(false);

  // Sesión de apartado compartida con el checkout (ver lib/hold-session.ts)
  useEffect(() => {
    holdSessionRef.current = getHoldSessionId();
  }, []);

  async function renewHold(currentCart: CartItem[], ci: string, co: string) {
    const sid = holdSessionRef.current || getHoldSessionId();
    holdSessionRef.current = sid;
    if (!sid) return;
    const roomNames = currentCart
      .map(item => BOOKING_ROOMS.find(r => r.id === item.roomId)?.name)
      .filter(Boolean);
    try {
      const res = await fetch(`${API}/api/renew-temporary-block`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ checkin: ci, checkout: co, rooms: roomNames, sessionId: sid }),
      });
      const data = await res.json();
      if (roomNames.length > 0 && data.expiresInSeconds) {
        // El vencimiento se ancla al reloj DEL VISITANTE, no al del servidor:
        // con una hora absoluta, un celular con el reloj adelantado veía el
        // apartado nacer expirado (o con la mitad del tiempo).
        setHoldExpiresAt(Date.now() + Number(data.expiresInSeconds) * 1000);
        setHoldExpired(false);
        holdHadRef.current = true;
      } else if (roomNames.length === 0) {
        setHoldExpiresAt(null);
        setHoldExpired(false);
      }
    } catch { /* sin apartado visible si falla — no bloquea la reserva */ }
  }

  /**
   * Libera el apartado YA (sin debounce). Se llama al cambiar fechas: si el
   * apartado de las fechas viejas sigue vivo cuando el huésped vuelve a buscar,
   * su propia suite le puede aparecer ocupada.
   */
  function releaseHoldNow() {
    const sid = holdSessionRef.current || getHoldSessionId();
    holdSessionRef.current = sid;
    setHoldExpiresAt(null);
    setHoldExpired(false);
    if (!sid || !holdHadRef.current) return;
    holdHadRef.current = false;
    fetch(`${API}/api/renew-temporary-block`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ checkin: '', checkout: '', rooms: [], sessionId: sid }),
      keepalive: true,
    }).catch(() => {});
  }

  // Renovar/liberar el apartado cuando cambia el carrito o las fechas (debounce)
  useEffect(() => {
    if (cart.length === 0) {
      setHoldExpiresAt(null);
      setHoldExpired(false);
      if (holdHadRef.current) {
        holdHadRef.current = false;
        renewHold([], checkin, checkout);
      }
      return;
    }
    const t = setTimeout(() => renewHold(cart, checkin, checkout), 700);
    return () => clearTimeout(t);
  }, [cart, checkin, checkout]); // eslint-disable-line react-hooks/exhaustive-deps

  // Tic del cronómetro
  useEffect(() => {
    if (holdExpiresAt === null) {
      setHoldRemaining(null);
      return;
    }
    const tick = () => {
      const rem = Math.max(0, Math.floor((holdExpiresAt - Date.now()) / 1000));
      setHoldRemaining(rem);
      if (rem <= 0) {
        setHoldExpiresAt(null);
        setHoldExpired(true);
      }
    };
    tick();
    const iv = setInterval(tick, 1000);
    return () => clearInterval(iv);
  }, [holdExpiresAt]);

  // Latido: mientras el huésped siga en la pestaña con suites en el carrito, el
  // apartado se renueva solo. Sin esto, elegir habitación y tomarse 10 min para
  // decidir terminaba en un aviso rojo de "expiró" sin que nada se hubiera perdido.
  useEffect(() => {
    if (cart.length === 0) return;
    const iv = setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      const rem = holdExpiresAt === null ? 0 : holdExpiresAt - Date.now();
      if (rem < 3 * 60 * 1000) renewHold(cart, checkin, checkout);
    }, 30_000);
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return;
      const rem = holdExpiresAt === null ? 0 : holdExpiresAt - Date.now();
      if (rem < 3 * 60 * 1000) renewHold(cart, checkin, checkout);
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(iv);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [cart, checkin, checkout, holdExpiresAt]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Prueba social REAL (reservas anonimizadas + ocupación de la hoja) ──
  const [socialProof, setSocialProof] = useState<{ count30d: number; recent: LiveBookingItem[]; occupancyPct: number | null } | null>(null);
  useEffect(() => {
    fetch(`${API}/api/social-proof`)
      .then(r => r.json())
      .then(d => setSocialProof({ count30d: d.count30d || 0, recent: d.recent || [], occupancyPct: d.occupancyPct ?? null }))
      .catch(() => {});
  }, []);

  const nights = calcNights(checkin, checkout);
  const today = hotelToday();
  // Ocupación y precios por noche para el calendario y las fechas cercanas.
  const { cal } = useCalendario(true);

  // ── Precios dinámicos ─────────────────────────────────
  // Si falla, `factores` se queda vacío y todo cobra el precio base: nunca se
  // deja de poder reservar porque la hoja de precios no respondió.
  useEffect(() => {
    fetch(`${API}/api/precios`)
      .then(r => r.json())
      .then(d => setFactores(d?.activo && d?.factores ? d.factores : {}))
      .catch(() => {});
  }, []);

  // Suite a agregar automáticamente al carrito después de la búsqueda
  const pendingAutoSelectId = useRef<number | null>(null);
  // Carrito completo a restaurar (enlace "Terminar mi reserva" del correo de
  // recuperación): `?rooms=12:4,7:2` → habitación 12 con 4 personas, 7 con 2.
  const pendingRestoreCart = useRef<CartItem[] | null>(null);

  // ── Pre-fill + auto-search from URL params ────────────
  useEffect(() => {
    const ci = searchParams.get('checkin');
    const co = searchParams.get('checkout');
    const a = searchParams.get('adults');
    const suiteSlug = searchParams.get('suiteId');
    const autoselect = searchParams.get('autoselect') === '1';

    // Fechas: las de la liga, o las últimas que eligió en esta visita. Si no
    // hay unas válidas (de hoy en adelante), NO se inventan: se abre el
    // calendario. Hasta oct 2026 se buscaba «hoy → mañana» por omisión y el 53%
    // de las sesiones del motor arrancaba en una noche que nadie eligió.
    const today = hotelToday();
    const validas = (x?: string | null, y?: string | null): x is string =>
      !!x && !!y && x >= today && calcNights(x, y) > 0;
    let saved: { checkin: string; checkout: string; adults: string } | null = null;
    try {
      const raw = sessionStorage.getItem('pe_last_dates');
      if (raw) saved = JSON.parse(raw);
    } catch { /* ignore */ }

    let finalCi = '';
    let finalCo = '';
    if (validas(ci, co)) { finalCi = ci; finalCo = co as string; }
    else if (saved && validas(saved.checkin, saved.checkout)) { finalCi = saved.checkin; finalCo = saved.checkout; }
    const finalA  = a  || saved?.adults  || '2';

    setCheckin(finalCi);
    setCheckout(finalCo);
    setAdults(Math.max(1, Math.min(12, parseInt(finalA, 10) || 2)));

    // Guardar fechas para que las páginas de suite puedan leerlas
    if (finalCi) {
      try {
        sessionStorage.setItem('pe_last_dates', JSON.stringify({ checkin: finalCi, checkout: finalCo, adults: finalA }));
      } catch { /* ignore */ }
    }

    // Si viene con suiteId + autoselect, preparar auto-agregar al carrito
    if (autoselect && suiteSlug && SUITE_ID_TO_ROOM_ID[suiteSlug]) {
      pendingAutoSelectId.current = SUITE_ID_TO_ROOM_ID[suiteSlug];
    }

    // Restaurar el carrito completo desde el correo de recuperación
    const roomsParam = searchParams.get('rooms');
    if (roomsParam) {
      const restored: CartItem[] = [];
      for (const part of roomsParam.split(',').slice(0, 13)) {
        const [rawId, rawGuests] = part.split(':');
        const room = BOOKING_ROOMS.find(r => r.id === Number(rawId));
        if (!room || restored.some(c => c.roomId === room.id)) continue;
        restored.push({
          roomId: room.id,
          guestCount: Math.max(1, Math.min(Number(rawGuests) || 1, room.maxGuests)),
        });
      }
      if (restored.length > 0) pendingRestoreCart.current = restored;
    }

    const promoParam = normalizarCodigo(searchParams.get('promo') || '').slice(0, 20);
    if (promoParam) {
      promoDeLiga.current = promoParam;
      setPromoInput(promoParam);
      setShowPromoInput(true);
      setPromoPendiente(true);
    }

    // Auto-buscar si hay fechas válidas; si no, pedirlas con el calendario.
    if (finalCi && calcNights(finalCi, finalCo) > 0) {
      triggerSearch(finalCi, finalCo);
    } else {
      setCalendarioAbierto(true);
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Señal para que el botón flotante de WhatsApp no tape la barra móvil ──
  useEffect(() => {
    if (cart.length > 0) document.body.dataset.peBookingBar = '1';
    else delete document.body.dataset.peBookingBar;
    return () => { delete document.body.dataset.peBookingBar; };
  }, [cart.length]);

  // ── Analytics tracking ────────────────────────────────
  const startTime = useRef(Date.now());
  const cartAbandonTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const searchedRef = useRef(false);

  useEffect(() => {
    trackEvent('PAGE_VIEW', { path: '/reservar' });
    // Solo disparar BOOKING_START si las fechas iniciales son válidas (no en el pasado)
    const todayStr = hotelToday();
    if (!checkin || checkin >= todayStr) {
      trackEvent('BOOKING_START');
    }
    return () => { if (cartAbandonTimer.current) clearTimeout(cartAbandonTimer.current); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (checkin && checkout && nights > 0) {
      trackEvent('DATES_SELECTED', { checkin, checkout, nights });
    }
  }, [checkin, checkout, nights]);

  useEffect(() => {
    trackEvent('GUEST_COUNT_CHANGED', { guests: adults });
  }, [adults]);

  // ── Core search function ──────────────────────────────
  async function triggerSearch(ci: string, co: string) {
    const n = calcNights(ci, co);
    if (!ci || !co || n <= 0) return;
    const seq = ++searchSeqRef.current;
    setSearching(true);
    setCart([]);
    setPromoCode(null);
    setPromoDiscount(0);
    setAutoSelectUnavailable(null);
    setAvailabilityDegraded(false);
    setUnavailableDetail([]);
    let currentUnavailable: string[] = [];
    let currentDetail: UnavailableDetail[] = [];
    try {
      const roomNames = BOOKING_ROOMS.map(r => r.name);
      // Hasta 3 intentos: un timeout transitorio de Sheets NO debe mostrarse
      // como "hotel lleno" — eso mata reservas reales.
      let degraded = false;
      for (let attempt = 0; attempt < 3; attempt++) {
        const res = await fetch(`${API}/api/check-availability`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ checkin: ci, checkout: co, rooms: roomNames, guests: adults + children, sessionId: holdSessionRef.current || undefined }),
        });
        const data = await res.json();
        currentUnavailable = data.unavailableRooms || [];
        currentDetail = data.unavailableDetail || [];
        degraded = Boolean(data.degraded);
        if (!degraded) break;
        if (attempt < 2) await new Promise(r => setTimeout(r, 1500));
        if (seq !== searchSeqRef.current) return;
      }
      if (seq !== searchSeqRef.current) return;
      setUnavailable(currentUnavailable);
      setUnavailableDetail(degraded ? [] : currentDetail);
      setAvailabilityDegraded(degraded);
    } catch {
      if (seq !== searchSeqRef.current) return;
      setUnavailable([]);
      setUnavailableDetail([]);
    } finally {
      // Una búsqueda más nueva ya está en curso: que ella pinte los resultados.
      if (seq === searchSeqRef.current) finishSearch();
    }

    function finishSearch() {
      setSearching(false);
      setSearched(true);
      // Scroll to results after short delay
      setTimeout(() => {
        resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 150);
      // Restaurar el carrito del correo de recuperación (solo lo que siga libre)
      if (pendingRestoreCart.current) {
        const wanted = pendingRestoreCart.current;
        pendingRestoreCart.current = null;
        const stillFree = wanted.filter(item => {
          const room = BOOKING_ROOMS.find(r => r.id === item.roomId);
          return room && !currentUnavailable.includes(room.name);
        });
        if (stillFree.length > 0) {
          setCart(stillFree);
          trackEvent('CART_RESTORED', { rooms: stillFree.length, source: 'email_recuperacion' });
          setTimeout(() => {
            sidebarRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }, 400);
        }
        if (stillFree.length < wanted.length) {
          const lost = wanted.find(item => !stillFree.some(s => s.roomId === item.roomId));
          const lostRoom = lost && BOOKING_ROOMS.find(r => r.id === lost.roomId);
          if (lostRoom) setAutoSelectUnavailable(lostRoom.name);
        }
      }

      // Auto-agregar suite al carrito si viene de una página de habitación
      if (pendingAutoSelectId.current !== null) {
        const roomId = pendingAutoSelectId.current;
        pendingAutoSelectId.current = null;
        const room = BOOKING_ROOMS.find(r => r.id === roomId);
        if (room) {
          if (currentUnavailable.includes(room.name)) {
            // Suite no disponible para estas fechas — mostrar aviso, no agregar
            setAutoSelectUnavailable(room.name);
            setTimeout(() => {
              resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }, 200);
          } else {
            const guestCount = Math.max(1, Math.min(adults, room.maxGuests));
            setCart([{ roomId: room.id, guestCount }]);
            trackEvent('SUITE_SELECTED', { suite: room.name, guests: guestCount, source: 'suite_page_cta' });
            setTimeout(() => {
              sidebarRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }, 400);
          }
        }
      }
      // Arrancar timer de abandono SOLO después de ver resultados (primera vez)
      if (!searchedRef.current) {
        searchedRef.current = true;
        if (cartAbandonTimer.current) clearTimeout(cartAbandonTimer.current);
        cartAbandonTimer.current = setTimeout(() => {
          trackEvent('CART_ABANDON', {
            timeOnPage: Math.round((Date.now() - startTime.current) / 1000),
            checkin: ci, checkout: co, guests: adults,
          });
        }, 180_000);
      }
    }
  }

  async function handleSearch() {
    setEditarBusqueda(false);
    if (!checkin || !checkout || nights <= 0) {
      setCalendarioAbierto(true);
      return;
    }
    await triggerSearch(checkin, checkout);
  }

  function saveDatesToSession(ci: string, co: string, a: number) {
    try { sessionStorage.setItem('pe_last_dates', JSON.stringify({ checkin: ci, checkout: co, adults: String(a) })); } catch { /* ignore */ }
  }

  /**
   * Rango elegido en el calendario (o en «Fechas cercanas con lugar»): busca
   * solo, sin tener que pulsar otro botón. Cambiar de fechas suelta el apartado
   * y vacía el carrito, igual que antes con los dos campos de fecha.
   */
  function handleRangeChange(v: { checkin: string; checkout: string }) {
    if (!v.checkin || !v.checkout || calcNights(v.checkin, v.checkout) <= 0) return;
    releaseHoldNow();
    setCheckin(v.checkin);
    setCheckout(v.checkout);
    saveDatesToSession(v.checkin, v.checkout, adults);
    setSearched(false);
    setUnavailable([]);
    setUnavailableDetail([]);
    setCart([]);
    setPromoCode(null);
    setPromoDiscount(0);
    triggerSearch(v.checkin, v.checkout);
  }

  // ── Cart helpers ──────────────────────────────────────
  function getRoomGuests(roomId: number): number {
    const room = BOOKING_ROOMS.find(r => r.id === roomId)!;
    return Math.max(1, Math.min(adults, room.maxGuests));
  }

  function addToCart(room: BookingRoom) {
    if (cart.find(c => c.roomId === room.id)) return;
    // Assign remaining unassigned adults to this room
    const assignedSoFar = cart.reduce((sum, item) => sum + item.guestCount, 0);
    const remaining = Math.max(1, adults - assignedSoFar);
    const guestCount = Math.min(remaining, room.maxGuests);
    const next = [...cart, { roomId: room.id, guestCount }];
    setCart(next);
    // Recalcular descuento de promo con el carrito actualizado (consistente con quitar/editar)
    if (promoCode) setPromoDiscount(calcPromoDiscount(promoCode, next, checkin, checkout, nights, factores));
    // Usuario eligió habitación — ya no es abandono
    if (cartAbandonTimer.current) { clearTimeout(cartAbandonTimer.current); cartAbandonTimer.current = null; }
  }

  function updateCartGuestCount(roomId: number, delta: number) {
    const next = cart.map(item => {
      if (item.roomId !== roomId) return item;
      const r = BOOKING_ROOMS.find(r => r.id === roomId)!;
      return { ...item, guestCount: Math.max(1, Math.min(r.maxGuests, item.guestCount + delta)) };
    });
    setCart(next);
    if (promoCode) {
      setPromoDiscount(calcPromoDiscount(promoCode, next, checkin, checkout, nights, factores));
    }
  }

  function removeFromCart(roomId: number) {
    const next = cart.filter(c => c.roomId !== roomId);
    setCart(next);
    if (promoCode) {
      const disc = calcPromoDiscount(promoCode, next, checkin, checkout, nights, factores);
      setPromoDiscount(disc);
    }
  }

  // ── Promo ─────────────────────────────────────────────
  async function applyPromoCode(rawCode: string, source: 'input' | 'suggestion') {
    const code = normalizarCodigo(rawCode);
    const { valid, error } = validatePromo(code, nights, cart.length);
    if (!valid) { setPromoError(error!); return; }
    // El de cumpleaños es de un solo uso y vence: lo confirma el servidor.
    if (esCodigoCumple(code)) {
      try {
        const r = await fetch(`/api/promo?code=${encodeURIComponent(code)}`);
        const body = await r.json().catch(() => ({}));
        if (!body?.valido) { setPromoError(body?.error || '❌ Código inválido. Verifica e intenta de nuevo.'); return; }
      } catch {
        setPromoError('❌ No pudimos revisar el código. Intenta de nuevo.');
        return;
      }
    }
    setPromoCode(code as PromoCode);
    setPromoError('');
    const disc = calcPromoDiscount(code as PromoCode, cart, checkin, checkout, nights, factores);
    setPromoDiscount(disc);
    trackEvent('PROMO_APPLIED', { code, source });
  }

  function applyPromo() {
    void applyPromoCode(promoInput, 'input');
  }

  // El código de la liga se aplica cuando termina la primera búsqueda: cada
  // búsqueda nueva borra la promo (triggerSearch), y quien llega del correo
  // suele tocar «Reservar», que lleva directo al checkout sin pasar por el carrito.
  useEffect(() => {
    if (!promoDeLiga.current || searching || !checkin || !checkout) return;
    const code = promoDeLiga.current;
    promoDeLiga.current = '';
    void (async () => {
      try {
        if (esCodigoCumple(code)) {
          try {
            const r = await fetch(`/api/promo?code=${encodeURIComponent(code)}`);
            const body = await r.json().catch(() => ({}));
            if (!body?.valido) { setPromoError(body?.error || '❌ Código inválido. Verifica e intenta de nuevo.'); return; }
          } catch { return; }
        } else if (!VALID_PROMO_CODES.includes(code as PromoCode)) {
          setPromoError('❌ Código inválido. Verifica e intenta de nuevo.');
          return;
        }
        setPromoCode(code as PromoCode);
        setPromoError('');
        trackEvent('PROMO_APPLIED', { code, source: 'liga' });
      } finally {
        setPromoPendiente(false);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searching, checkin, checkout]);

  // Con la promo puesta, el descuento sigue al carrito (también al que se arma
  // solo desde la liga del correo de recuperación, que no pasa por addToCart).
  useEffect(() => {
    if (promoCode) setPromoDiscount(calcPromoDiscount(promoCode, cart, checkin, checkout, nights, factores));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [promoCode, cart, factores]);

  // ── Totals ────────────────────────────────────────────
  const subtotal = calcCartSubtotal(cart, checkin, checkout, factores);
  const total = Math.max(0, subtotal - promoDiscount);
  // Mismo cálculo que el checkout: 50% hoy si son 2+ noches
  const payToday = calcDepositAmount(total, nights);
  const payLater = Math.max(0, total - payToday);
  const isDeposit = nights >= 2 && cart.length > 0;

  // ── Proceed to checkout ───────────────────────────────
  /**
   * `carrito` permite ir directo al checkout con UNA suite («Reservar esta»),
   * sin pasar por el carrito: la mayoría reserva una sola suite y antes eran
   * dos toques más (Seleccionar → Continuar). La promo se recalcula para ese
   * carrito y se descarta si deja de aplicar.
   */
  function goToCheckout(opciones?: { carrito?: CartItem[]; origen?: 'carrito' | 'reservar_esta' }) {
    const c = opciones?.carrito ?? cart;
    if (c.length === 0 || !checkin || !checkout || searching || promoPendiente) return;
    // Block if any cart room is unavailable for current dates
    const hasUnavailableInCart = c.some(item => {
      const room = BOOKING_ROOMS.find(r => r.id === item.roomId);
      return room && unavailable.includes(room.name);
    });
    if (hasUnavailableInCart) return;
    const capacidad = c.reduce((sum, item) => sum + (BOOKING_ROOMS.find(r => r.id === item.roomId)?.maxGuests ?? 0), 0);
    if (capacidad < adults + children) return;
    let pc = promoCode;
    let pd = promoDiscount;
    if (opciones?.carrito) {
      pc = promoCode && validatePromo(promoCode, nights, c.length).valid ? promoCode : null;
      pd = pc ? calcPromoDiscount(pc, c, checkin, checkout, nights, factores) : 0;
    }
    const state: BookingState = {
      checkin, checkout, nights, adults, children,
      cart: c, promoCode: pc, promoDiscount: pd,
      factores: recortarFactores(factores, checkin, checkout),
    };
    saveBookingState(state);
    trackEvent('CHECKOUT_STEP_1', { rooms: c.length, checkin, checkout, guests: adults, source: opciones?.origen ?? 'carrito' });
    if (cartAbandonTimer.current) clearTimeout(cartAbandonTimer.current);
    router.push('/reservar/checkout');
  }

  function abrirGaleria(room: BookingRoom) {
    if (room.images.length === 0) return;
    setLightboxRoom(room);
    setLightboxIdx(0);
    trackEvent('GALERIA_ABIERTA', { suite: room.name, searched });
  }

  /** «Reservar esta»: solo si el carrito está vacío y todo el grupo cabe en esa suite. */
  function puedeReservarDirecto(room: BookingRoom): boolean {
    return searched && !searching && !promoPendiente && !availabilityDegraded && cart.length === 0
      && !unavailable.includes(room.name) && adults + children <= room.maxGuests;
  }

  function reservarEsta(room: BookingRoom) {
    if (!puedeReservarDirecto(room)) return;
    const guestCount = Math.max(1, Math.min(adults, room.maxGuests));
    trackEvent('SUITE_SELECTED', { suite: room.name, guests: guestCount, source: 'reservar_esta' });
    goToCheckout({ carrito: [{ roomId: room.id, guestCount }], origen: 'reservar_esta' });
  }

  // ── Capacity validation ───────────────────────────────
  // Los menores (0–5 años) SÍ ocupan cupo en la habitación, aunque NO se cobren.
  const totalGuests = adults + children;
  const cartCapacity = cart.reduce((sum, item) => {
    const room = BOOKING_ROOMS.find(r => r.id === item.roomId);
    return sum + (room?.maxGuests ?? 0);
  }, 0);
  const cartHasUnavailable = cart.some(item => {
    const room = BOOKING_ROOMS.find(r => r.id === item.roomId);
    return room && unavailable.includes(room.name);
  });
  // Qué noche exacta choca, para explicárselo al huésped en vez de un "no disponible" seco
  const unavailableCartDetail = cart
    .map(item => {
      const room = BOOKING_ROOMS.find(r => r.id === item.roomId);
      return room ? unavailableDetail.find(d => d.room === room.name) : undefined;
    })
    .filter((d): d is UnavailableDetail => Boolean(d));
  const capacityOk = cart.length === 0 || cartCapacity >= totalGuests;

  // ── Room grid helpers ─────────────────────────────────
  const visibleRooms = BOOKING_ROOMS.filter(r => !r.disabled);
  const isUnavailable = (r: BookingRoom) => unavailable.includes(r.name);
  const inCart = (id: number) => cart.some(c => c.roomId === id);
  // Urgencia honesta: cuántas habitaciones reales ya están agotadas en estas fechas
  const unavailCount = visibleRooms.filter(r => unavailable.includes(r.name)).length;
  const allUnavailable = searched && visibleRooms.length > 0 && unavailCount === visibleRooms.length;
  // Disponibles primero; agotadas al final (orden estable dentro de cada grupo)
  const sortedRooms = searched
    ? [...visibleRooms].sort((a, b) => Number(isUnavailable(a)) - Number(isUnavailable(b)))
    : visibleRooms;

  // Barra «tipos de suite» (7 dic 2026). Clarity 7 nov–6 dic en celular: la
  // mitad no baja del 20% de la página (~4 tarjetas) y las 4 primeras son las de
  // $2,000 de lista; las habitaciones de $1,500 empiezan a ~2,900 px. La portada
  // y el calendario prometen «desde $1,500» / «$1,300»: quien llega por ese
  // precio no lo encontraba. 517 eligieron fechas y solo 83 una suite.
  const tiposConPrecio = (() => {
    if (!searched || nights <= 0) return [];
    const caben = sortedRooms.filter(r => !isUnavailable(r) && totalGuests <= r.maxGuests);
    const libres = caben.length > 0 ? caben : sortedRooms.filter(r => !isUnavailable(r));
    const grupos = new Map<TipoSuite, { desde: number; primera: number; n: number }>();
    for (const r of libres) {
      const t = tipoDeSuite(r);
      const noche = Math.round(calcRoomStayTotal(r, getRoomGuests(r.id), checkin, checkout, factores) / nights);
      const g = grupos.get(t);
      if (!g) grupos.set(t, { desde: noche, primera: r.id, n: 1 });
      else { g.n++; if (noche < g.desde) g.desde = noche; }
    }
    return [...grupos.entries()]
      .map(([tipo, g]) => ({ tipo, ...g }))
      .sort((a, b) => a.desde - b.desde);
  })();

  function irATipo(tipo: TipoSuite, primera: number) {
    const el = document.getElementById(`suite-${primera}`);
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    trackEvent('TIPO_SUITE_SALTO', { tipo, checkin, checkout });
  }

  // Fechas cercanas con lugar para el aviso de «Estamos llenos».
  const alternativasCerca = allUnavailable && cal && nights > 0
    ? alternativas(cal, checkin, nights, { adultos: adults, menores: children }, today)
    : [];

  // Al chocar con «Estamos llenos», refrescar el calendario: si la búsqueda
  // contradice lo que tenía en caché, las fechas cercanas salen de datos al día.
  useEffect(() => {
    if (allUnavailable) cargarCalendario(true);
  }, [allUnavailable]);

  // WhatsApp de rescate cuando no hay disponibilidad
  const waFullMsg = `Hola, quiero reservar en Paraíso Encantado del ${checkin} al ${checkout} para ${adults} adulto${adults !== 1 ? 's' : ''}${children > 0 ? ` y ${children} menor${children !== 1 ? 'es' : ''}` : ''}, pero el sitio marca todo ocupado. ¿Tienen alguna opción o lista de espera?`;
  const waFullHref = `https://wa.me/${WA_NUMBER}?text=${encodeURIComponent(waFullMsg)}`;

  // Continuar desde la barra móvil: si hay advertencias, llevar al resumen para que se vean
  function handleMobileContinue() {
    if (!capacityOk || cartHasUnavailable) {
      sidebarRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    goToCheckout();
  }

  // Plegado en cuanto hay fechas, sin esperar a que regrese la búsqueda: antes
  // dependía de `searched` y el buscador se cerraba solo, segundos después.
  const buscadorCompacto = !!checkin && !!checkout && calcNights(checkin, checkout) > 0 && !editarBusqueda;
  const fmtCorta = (f: string) => new Date(`${f}T12:00:00`).toLocaleDateString('es-MX', { weekday: 'short', day: 'numeric', month: 'short' });

  return (
    <main className={styles.main}>
      {/* En celular (28 oct 2026, Clarity): antes de la primera suite había
          cabecera, barra de progreso, 4 insignias, franja de demanda y el
          formulario otra vez; el 50% no bajaba de la mitad de la página. Lo
          que no decide nada se va al final o solo a escritorio. */}
      <div className={styles.pageHeader}>
        <p className={`${styles.eyebrow} ${styles.soloEscritorio}`}>Reserva Directa · Sin Comisiones</p>
        <h1>Reserva tu <em>Suite</em></h1>
        <p className={`${styles.headerSub} ${styles.soloEscritorio}`}>
          Sin intermediarios · Confirmación instantánea · Reembolso 100% hasta 7 días antes
        </p>
      </div>

      <CheckoutProgressBar currentStep={1} />
      <div className={styles.soloEscritorio}><TrustBadgesReservar /></div>

      {socialProof !== null && (socialProof.count30d >= 5 || (socialProof.occupancyPct !== null && socialProof.occupancyPct >= 50)) && (
        <div className={`${styles.demandStrip} ${styles.soloEscritorio}`} role="status">
          <Flame size={14} strokeWidth={2} />
          <span>
            {socialProof.occupancyPct !== null && socialProof.occupancyPct >= 50 && (
              <><strong>{socialProof.occupancyPct}% de ocupación</strong> en los próximos 30 días — quedan pocas fechas</>
            )}
            {socialProof.occupancyPct !== null && socialProof.occupancyPct >= 50 && socialProof.count30d >= 5 && ' · '}
            {socialProof.count30d >= 5 && (
              <><strong>{socialProof.count30d} reservas confirmadas</strong> este mes</>
            )}
          </span>
        </div>
      )}

      {buscadorCompacto && (
        <div className={`${styles.resumenBusqueda} ${styles.soloMovil}`}>
          <span>
            <strong>{fmtCorta(checkin)} → {fmtCorta(checkout)}</strong>
            {' '}· {nights} {nights === 1 ? 'noche' : 'noches'} · {adults} {adults === 1 ? 'adulto' : 'adultos'}
            {children > 0 ? ` · ${children} ${children === 1 ? 'menor' : 'menores'}` : ''}
          </span>
          <button type="button" onClick={() => { setEditarBusqueda(true); trackEvent('BUSQUEDA_EDITAR', { checkin, checkout }); }}>
            Cambiar
          </button>
        </div>
      )}

      {/* ── Search bar (selectores) ── */}
      <div className={`${styles.searchBar} ${buscadorCompacto ? styles.searchBarPlegada : ''}`}>
        <div className={styles.searchFields}>
          {/* Llegada y Salida abren el calendario propio: cada noche dice si
              hay lugar y desde cuánto (components/calendario). */}
          <StayDateField
            valor={{ checkin, checkout }}
            onChange={handleRangeChange}
            grupo={{
              adultos: adults,
              menores: children,
              // Viene de la página de una suite sin fechas: el calendario
              // enseña la ocupación y el precio de ESA suite.
              suiteId: !checkin && pendingAutoSelectId.current ? pendingAutoSelectId.current : undefined,
            }}
            abierto={calendarioAbierto}
            onAbiertoChange={setCalendarioAbierto}
            icono={<CalendarDays size={18} strokeWidth={1.5} />}
            etiquetas={{ vacio: 'Elegir fecha' }}
            clases={{
              contenedor: styles.datePair,
              campo: `${styles.fieldCell} ${styles.dateBtn}`,
              icono: styles.fieldIcon,
              texto: styles.fieldText,
              etiqueta: styles.fieldLabel,
              valor: styles.dateValue,
              vacio: styles.dateValueEmpty,
            }}
          />

          <div className={styles.fieldCell}>
            <span className={styles.fieldIcon}><Users size={18} strokeWidth={1.5} /></span>
            <span className={styles.fieldText}>
              <span className={styles.fieldLabel}>Adultos</span>
              <div className={styles.counter} role="group" aria-label="Número de adultos">
                <button type="button" onClick={() => setAdults(a => Math.max(1, a - 1))} disabled={adults <= 1} aria-label="Quitar un adulto"><Minus size={15} strokeWidth={2} /></button>
                <span aria-live="polite">{adults}</span>
                <button type="button" onClick={() => setAdults(a => Math.min(12, a + 1))} disabled={adults >= 12} aria-label="Agregar un adulto"><Plus size={15} strokeWidth={2} /></button>
              </div>
            </span>
          </div>

          <div className={styles.fieldCell}>
            <span className={styles.fieldIcon}><Baby size={18} strokeWidth={1.5} /></span>
            <span className={styles.fieldText}>
              <span className={styles.fieldLabel}>Menores <em className={styles.fieldHint}>0&ndash;5 años</em></span>
              <div className={styles.counter} role="group" aria-label="Número de menores de 6 años">
                <button type="button" onClick={() => setChildren(c => Math.max(0, c - 1))} disabled={children <= 0} aria-label="Quitar un menor"><Minus size={15} strokeWidth={2} /></button>
                <span aria-live="polite">{children}</span>
                <button type="button" onClick={() => setChildren(c => Math.min(10, c + 1))} disabled={children >= 10} aria-label="Agregar un menor"><Plus size={15} strokeWidth={2} /></button>
              </div>
            </span>
          </div>
        </div>
        <button
          className={styles.searchBtn}
          onClick={handleSearch}
          disabled={searching}
          aria-busy={searching}
        >
          {searching ? 'Verificando…' : !checkin || !checkout ? 'Elegir fechas' : searched ? 'Actualizar' : 'Ver disponibilidad'}
        </button>
      </div>

      {/* Precio real de lunes a jueves contra viernes y sábado, del mismo
          calendario (components/EntreSemanaDesde); el botón abre el
          calendario. Solo mientras no hay fechas: a quien ya eligió un fin de
          semana no se le ofrece cambiarlo por uno más barato. Tampoco a quien
          viene de la ficha de una suite: su calendario enseña ESA suite y el
          «desde» del hotel (otra suite) lo confundiría.
          Tampoco con el calendario abierto (17 oct 2026): al llegar sin fechas se abre
          solo, la vitrina aparecía debajo cuando respondía /api/calendario y empujaba
          los resultados sin que nadie tocara nada (salto de diseño, CLS). Con el
          calendario cerrado aparece justo después del clic, y ese salto no cuenta. */}
      {!checkin && !checkout && !pendingAutoSelectId.current && !calendarioAbierto && (
        <EntreSemanaDesde
          origen="reservar"
          grupo={{ adultos: adults, menores: children }}
          onVerFechas={() => setCalendarioAbierto(true)}
        />
      )}

      {/* ── Date summary + blocked warning ── */}
      {nights > 0 && checkin && checkout && (
        <div className={`${styles.dateSummaryRow} ${styles.soloEscritorio}`}>
          <p className={styles.nightsSummary}>
            <CalendarDays size={14} strokeWidth={1.5} />
            {' '}{nights} noche{nights !== 1 ? 's' : ''} · {new Date(`${checkin}T12:00:00`).toLocaleDateString('es-MX', { day: 'numeric', month: 'short' })} → {new Date(`${checkout}T12:00:00`).toLocaleDateString('es-MX', { day: 'numeric', month: 'short' })}
          </p>
        </div>
      )}

      <div className={styles.layout} ref={resultsRef}>
        {/* ── Room grid ── */}
        <div className={styles.roomGrid}>
          {/* Solo sin fechas: con fechas en la liga aparecía un instante y se
              cambiaba por el de «consultando», empujando las suites dos veces. */}
          {!checkin && !searched && !searching && (
            <div className={styles.promptBanner}>
              <CalendarDays size={20} strokeWidth={1.5} />
              <span>
                Elige tus fechas en el calendario: cada noche te dice si hay lugar y desde cuánto.{' '}
                <button type="button" className={styles.promptLink} onClick={() => setCalendarioAbierto(true)}>
                  Abrir calendario
                </button>
              </span>
            </div>
          )}
          {searching && (
            <div className={styles.searchingBanner} role="status" aria-live="polite">
              <div className={styles.searchSpinner} />
              <span>Consultando disponibilidad en tiempo real…</span>
            </div>
          )}

          {autoSelectUnavailable && (
            <div className={styles.autoSelectWarning} role="alert">
              <AlertTriangle size={15} strokeWidth={2} />
              <span>
                <strong>{autoSelectUnavailable}</strong> no está disponible para las fechas seleccionadas.
                Cambia las fechas o elige otra suite.
              </span>
            </div>
          )}

          {availabilityDegraded && !searching && (
            <div className={styles.degradedBanner} role="alert">
              <AlertTriangle size={15} strokeWidth={2} />
              <span>
                No pudimos verificar la disponibilidad en este momento (no significa que estemos llenos).
              </span>
              <button className={styles.degradedRetry} onClick={handleSearch}>Reintentar</button>
              <a
                href={waFullHref}
                target="_blank"
                rel="noopener noreferrer"
                className={styles.degradedWa}
                data-wa-medido="1"
                onClick={() => trackEvent('WHATSAPP_CLICK_CON_FECHAS', { action: 'availability_degraded', checkin, checkout })}
              >
                Reservar por WhatsApp
              </a>
            </div>
          )}

          {allUnavailable && !searching && !availabilityDegraded && (
            <div className={styles.noAvailability}>
              <h3>Estamos llenos en esas fechas</h3>
              <p>
                Las {visibleRooms.length} habitaciones ya están reservadas del{' '}
                {new Date(`${checkin}T12:00:00`).toLocaleDateString('es-MX', { day: 'numeric', month: 'long' })} al{' '}
                {new Date(`${checkout}T12:00:00`).toLocaleDateString('es-MX', { day: 'numeric', month: 'long' })}.
                Prueba otras fechas, o escríbenos: a veces se libera espacio por cambios de última hora.
              </p>
              {/* Fechas cercanas con lugar, del mismo largo. El 12 oct 2026, las
                  20 sesiones que nunca vieron un cuarto libre tenían noches
                  libres a 3 días o menos, y este aviso no se las enseñaba. */}
              {alternativasCerca.length > 0 && (
                <div className={styles.altDates}>
                  <p className={styles.altDatesTitle}>Fechas cercanas con lugar</p>
                  <div className={styles.altDatesList}>
                    {alternativasCerca.map(alt => (
                      <button
                        key={alt.checkin}
                        type="button"
                        className={styles.altDateBtn}
                        onClick={() => {
                          trackEvent('ALTERNATIVE_DATES_CLICK', { from: checkin, to: alt.checkin, nights });
                          handleRangeChange({ checkin: alt.checkin, checkout: alt.checkout });
                        }}
                      >
                        <span className={styles.altDateRange}>{fmtNight(alt.checkin)} → {fmtNight(alt.checkout)}</span>
                        {alt.desde ? <span className={styles.altDatePrice}>desde {fmtShort(alt.desde)}</span> : null}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              <div className={styles.noAvailActions}>
                <a
                  href={waFullHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={styles.noAvailWa}
                  data-wa-medido="1"
                  onClick={() => trackEvent('WHATSAPP_CLICK_CON_FECHAS', { action: 'no_availability', checkin, checkout })}
                >
                  Preguntar por WhatsApp
                </a>
                <button
                  className={styles.noAvailDates}
                  onClick={() => setCalendarioAbierto(true)}
                >
                  Ver calendario
                </button>
              </div>
            </div>
          )}

          {searched && !searching && !allUnavailable && !availabilityDegraded && unavailCount > 0 && (
            <div className={`${styles.urgencyBanner} ${styles.soloEscritorio}`} role="status">
              <Flame size={15} strokeWidth={2} />
              <span>
                <strong>{unavailCount} de {visibleRooms.length} habitaciones</strong> ya están reservadas en tus fechas — asegura la tuya.
              </span>
            </div>
          )}

          {tiposConPrecio.length >= 2 && !allUnavailable && (
            <nav className={styles.tiposBarra} aria-label="Tipos de suite">
              <span className={styles.tiposTitulo}>{tiposConPrecio.reduce((n, t) => n + t.n, 0)} libres en tus fechas · por noche</span>
              <div className={styles.tiposLista}>
                {tiposConPrecio.map(t => (
                  <button key={t.tipo} type="button" className={styles.tipoChip} onClick={() => irATipo(t.tipo, t.primera)}>
                    <span className={styles.tipoNombre}>{TIPO_SUITE_TEXTO[t.tipo]} <em>({t.n})</em></span>
                    <span className={styles.tipoPrecio}>desde <strong>{formatMXN(t.desde)}</strong></span>
                  </button>
                ))}
              </div>
            </nav>
          )}

          {sortedRooms.map(room => {
            const unavail = isUnavailable(room);
            const added = inCart(room.id);
            const guestCount = getRoomGuests(room.id);
            const total_room = searched ? calcRoomStayTotal(room, guestCount, checkin, checkout, factores) : null;
            const normal_room = searched ? calcRoomStayNormal(room, guestCount, checkin, checkout) : null;
            const hasDiscount = normal_room != null && total_room != null && normal_room > total_room;
            const discPct = hasDiscount ? Math.round(((normal_room! - total_room!) / normal_room!) * 100) : 0;

            return (
              <article
                key={room.id}
                id={`suite-${room.id}`}
                className={`${styles.roomCard} ${unavail ? styles.unavailable : ''} ${added ? styles.inCart : ''}`}
                onClick={() => setDetailRoom(room)}
                style={{ cursor: 'pointer' }}
              >
                {/* Image */}
                {/* Tocar la foto abre la galería. Antes este clic se tragaba
                    (stopPropagation sin acción): 13 de los 32 clics «muertos»
                    del motor en celular eran aquí (Clarity, 6-12 oct 2026). */}
                <div
                  className={`${styles.roomImageWrap} ${room.images.length > 0 ? styles.roomImageZoom : ''}`}
                  onClick={e => {
                    e.stopPropagation();
                    abrirGaleria(room);
                  }}
                >
                  <Image
                    src={room.image}
                    alt={room.name}
                    fill
                    sizes="(max-width: 768px) 100vw, 50vw"
                    className={styles.roomImage}
                  />
                  <div className={styles.roomBadges}>
                    <span className={styles.categoryBadge}>{room.category}</span>
                    {room.occupancy === 'HIGH' && <span className={styles.hotBadge}>Alta demanda</span>}
                    {hasDiscount && <span className={styles.discountBadge}>−{discPct}%</span>}
                    {searched && !unavail && (
                      <span className={styles.lastOneBadge}>Solo queda 1 — suite única</span>
                    )}
                  </div>
                  <button
                    className={styles.photoBtn}
                    onClick={e => { e.stopPropagation(); abrirGaleria(room); }}
                    aria-label={`Ver galería de ${room.name}`}
                  >
                    Ver fotos ({room.images.length})
                  </button>
                  {unavail && (() => {
                    const d = unavailableDetail.find(x => x.room === room.name);
                    return (
                      <div className={styles.unavailOverlay}>
                        <span><Ban size={14} strokeWidth={2} /> No disponible</span>
                        <span className={styles.unavailSub}>
                          {d ? `Ocupada desde la noche del ${fmtNight(d.date)}` : 'Agotada en estas fechas'}
                        </span>
                      </div>
                    );
                  })()}
                  {added && <div className={styles.addedOverlay}><span><Check size={14} strokeWidth={2} /> Agregada al carrito</span></div>}
                  {!unavail && !added && totalGuests > room.maxGuests && (
                    <div className={styles.overCapacityBadge}>
                      <Users size={12} strokeWidth={2} /> Máx. {room.maxGuests} personas
                    </div>
                  )}
                </div>

                {/* Content */}
                <div className={styles.roomContent}>
                  <div className={styles.roomTop}>
                    <div className={styles.roomNameRow}>
                      <h3 className={styles.roomName}>{room.name}</h3>
                      <button className={styles.detailBtn} onClick={e => { e.stopPropagation(); setDetailRoom(room); }} aria-label={`Ver detalles de ${room.name}`} title="Ver detalles">
                        <Info size={15} strokeWidth={1.5} />
                      </button>
                    </div>
                    <p className={styles.roomDesc}>{room.description}</p>
                    <div className={styles.roomFeatures}>
                      {room.features.slice(0, 4).map(f => (
                        <span key={f} className={styles.featureTag}>{f}</span>
                      ))}
                      {room.features.length > 4 && (
                        <button className={styles.moreFeatures} onClick={() => setDetailRoom(room)}>
                          +{room.features.length - 4} más
                        </button>
                      )}
                    </div>
                    <div className={styles.roomAttrs}>
                      {room.attributes.wifi && <span title="WiFi"><Wifi size={14} strokeWidth={1.5} /> WiFi</span>}
                      {room.attributes.spaPrivado && <span title="Spa privado"><Sparkles size={14} strokeWidth={1.5} /> Spa privado</span>}
                      {room.attributes.jacuzzi && <span title="Tina de hidromasaje"><Droplets size={14} strokeWidth={1.5} /> Hidromasaje</span>}
                      {room.attributes.kingBed && <span title="Cama King"><BedDouble size={14} strokeWidth={1.5} /> King</span>}
                      {room.attributes.balcony && <span title="Terraza"><Bath size={14} strokeWidth={1.5} /> Terraza</span>}
                      <span title={`Hasta ${room.maxGuests} personas`}><Users size={14} strokeWidth={1.5} /> Hasta {room.maxGuests}</span>
                    </div>
                  </div>

                  <div className={styles.roomFooter}>
                    <div className={styles.priceBlock}>
                      {searched && hasDiscount && (
                        <span className={styles.priceNormal}>{formatMXN(normal_room!)}</span>
                      )}
                      <span className={styles.priceMain}>
                        {searched ? formatMXN(total_room!) : formatMXN(room.price)}
                      </span>
                      <span className={styles.priceSub}>
                        {searched
                          ? `total · ${nights} noche${nights !== 1 ? 's' : ''} · ${guestCount} pax`
                          : 'por noche · 2 personas'}
                      </span>
                      {searched && (
                        <span className={styles.pricePerNight}>
                          {formatMXN(Math.round(total_room! / nights))}/noche
                        </span>
                      )}
                    </div>

                    {unavail ? (
                      <span className={styles.unavailTag}>Agotada</span>
                    ) : puedeReservarDirecto(room) ? (
                      <div className={styles.cardActions}>
                        <button
                          className={styles.bookNowBtn}
                          onClick={e => { e.stopPropagation(); reservarEsta(room); }}
                        >
                          Reservar
                        </button>
                        <button
                          className={styles.addAnotherBtn}
                          onClick={e => { e.stopPropagation(); addToCart(room); }}
                        >
                          + Agregar otra suite
                        </button>
                      </div>
                    ) : searched ? (
                      <button
                        className={`${styles.addBtn} ${added ? styles.addBtnAdded : ''}`}
                        onClick={e => { e.stopPropagation(); added ? removeFromCart(room.id) : addToCart(room); }}
                      >
                        {added ? <><Check size={13} strokeWidth={2} /> Quitar</> : 'Seleccionar'}
                      </button>
                    ) : (
                      <button className={styles.detailCta} onClick={e => { e.stopPropagation(); setDetailRoom(room); }}>
                        Ver detalles
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}

          {/* ── Reseñas (de /reviews) ──
              17 oct 2026: la calificación sale de lib/seo-hotel.ts (decía 523 «verificadas»;
              Google no comprueba estancias) y las citas ya no se firman «Google»: las 25 de
              /reviews no tienen enlace a la ficha (app/reviews/page.tsx). */}
          <div className={styles.reviewsStrip}>
            <div className={styles.reviewsStripHeader}>
              <span className={styles.ratingStars} aria-hidden="true">
                <Star size={15} strokeWidth={0} fill="currentColor" />
              </span>
              <span><strong>{HOTEL.rating}/5</strong> · {HOTEL.reviewCount} reseñas en Google</span>
            </div>
            <div className={styles.reviewsStripGrid}>
              {getStripQuotes().map(q => (
                <blockquote key={q.name} className={styles.reviewCard}>
                  <div className={styles.reviewStars} aria-label={`${q.rating} de 5 estrellas`}>{'★'.repeat(q.rating)}</div>
                  <p>“{q.text}”</p>
                  <footer>{q.name} · {q.location}</footer>
                </blockquote>
              ))}
            </div>
            <Link href="/reviews" className={styles.reviewsLink}>Leer las {HOTEL.reviewCount} reseñas →</Link>
          </div>
        </div>

        {/* ── Cart sidebar ── */}
        <aside className={styles.sidebar} ref={sidebarRef}>
          <div className={styles.sidebarInner}>
            <h2 className={styles.sidebarTitle}>Tu Reserva</h2>

            {checkin && checkout ? (
              <div className={styles.sidebarDates}>
                <div><span>Llegada</span><strong>{new Date(`${checkin}T12:00:00`).toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric' })}</strong></div>
                <div><span>Salida</span><strong>{new Date(`${checkout}T12:00:00`).toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric' })}</strong></div>
                <div><span>Noches</span><strong>{nights}</strong></div>
                <div><span>Adultos</span><strong>{adults}</strong></div>
                {children > 0 && <div><span>Menores</span><strong>{children}</strong></div>}
              </div>
            ) : (
              <p className={styles.sidebarEmpty}>Selecciona fechas para comenzar</p>
            )}

            {cart.length === 0 && (
              <>
                <div className={styles.depositNote}>
                  <ShieldCheck size={13} strokeWidth={1.5} />
                  <span>2 noches o más: solo pagas el 50% ahora. El resto al llegar.</span>
                </div>
              </>
            )}

            {cart.length > 0 && (
              <div className={styles.cartItems}>
                {cart.map(item => {
                  const room = BOOKING_ROOMS.find(r => r.id === item.roomId)!;
                  const roomTotal = calcRoomStayTotal(room, item.guestCount, checkin, checkout, factores);
                  return (
                    <div key={item.roomId} className={styles.cartItem}>
                      <div className={styles.cartItemHeader}>
                        <span className={styles.cartItemName}>{room.name}</span>
                        <button className={styles.cartRemove} onClick={() => removeFromCart(item.roomId)} aria-label="Quitar">
                          <X size={12} />
                        </button>
                      </div>
                      <div className={styles.cartItemGuests}>
                        <button onClick={() => updateCartGuestCount(item.roomId, -1)} aria-label="Menos adultos" disabled={item.guestCount <= 1}><Minus size={11} /></button>
                        <span>{item.guestCount} adulto{item.guestCount !== 1 ? 's' : ''}</span>
                        <button onClick={() => updateCartGuestCount(item.roomId, 1)} aria-label="Más adultos" disabled={item.guestCount >= room.maxGuests}><Plus size={11} /></button>
                        {children > 0 && <span className={styles.cartMinors}>· {children} menor{children > 1 ? 'es' : ''}</span>}
                      </div>
                      <div className={styles.cartItemPrice}>{formatMXN(roomTotal)}</div>
                    </div>
                  );
                })}
                {cart.length > 1 && (() => {
                  const assigned = cart.reduce((s, i) => s + i.guestCount, 0);
                  return (
                    <div className={styles.guestDistNote}>
                      <Users size={11} strokeWidth={1.5} />
                      <span>{assigned} de {adults} adulto{adults !== 1 ? 's' : ''} asignado{assigned !== 1 ? 's' : ''}</span>
                    </div>
                  );
                })()}
              </div>
            )}

            {cart.length === 0 && searched && (
              <p className={styles.sidebarEmpty}>Selecciona una habitación disponible</p>
            )}

            {cart.length > 0 && (
              <div className={styles.promoBlock}>
                {promoCode ? (
                  <div className={styles.promoApplied}>
                    <Tag size={13} strokeWidth={1.5} />
                    <span>Código <strong>{promoCode}</strong> aplicado — ahorraste {formatMXN(promoDiscount)}</span>
                    <button onClick={() => { setPromoCode(null); setPromoDiscount(0); setPromoInput(''); }} aria-label="Quitar código">
                      <X size={12} />
                    </button>
                  </div>
                ) : showPromoInput ? (
                  <div className={styles.promoInput}>
                    <input
                      type="text"
                      placeholder="Código de descuento"
                      aria-label="Código de descuento"
                      value={promoInput}
                      autoFocus
                      onChange={e => { setPromoInput(e.target.value); setPromoError(''); }}
                      onKeyDown={e => e.key === 'Enter' && applyPromo()}
                    />
                    <button onClick={applyPromo}>Aplicar</button>
                  </div>
                ) : (
                  <button className={styles.promoToggle} onClick={() => setShowPromoInput(true)}>
                    ¿Tienes un código de descuento?
                  </button>
                )}
                {promoError && <p className={styles.promoError} role="alert">{promoError}</p>}
              </div>
            )}

            {cart.length > 0 && (
              <div className={styles.totals}>
                <div className={styles.totalRow}>
                  <span>Subtotal</span>
                  <span>{formatMXN(subtotal)}</span>
                </div>
                {promoDiscount > 0 && (
                  <div className={`${styles.totalRow} ${styles.discount}`}>
                    <span>Descuento</span>
                    <span>−{formatMXN(promoDiscount)}</span>
                  </div>
                )}
                <div className={`${styles.totalRow} ${styles.grandTotal}`}>
                  <span>Total</span>
                  <span>{formatMXN(total)}</span>
                </div>
                {isDeposit && (
                  <div className={styles.depositSplit}>
                    <div className={`${styles.totalRow} ${styles.payTodayRow}`}>
                      <span>Pagas hoy (50%)</span>
                      <span>{formatMXN(payToday)}</span>
                    </div>
                    <div className={`${styles.totalRow} ${styles.payLaterRow}`}>
                      <span>Al llegar al hotel</span>
                      <span>{formatMXN(payLater)}</span>
                    </div>
                  </div>
                )}
              </div>
            )}

            {!capacityOk && cart.length > 0 && (
              <div className={styles.capacityWarning} role="alert">
                <AlertTriangle size={14} strokeWidth={2} />
                <span>
                  {totalGuests} huésped{totalGuests !== 1 ? 'es' : ''} ({adults} adulto{adults !== 1 ? 's' : ''}{children > 0 ? ` + ${children} menor${children !== 1 ? 'es' : ''}` : ''}) pero la capacidad del carrito es {cartCapacity}.
                  Agrega otra habitación o elige Helechos 1 ó 2 (hasta 6 personas).
                </span>
              </div>
            )}

            {cartHasUnavailable && cart.length > 0 && (
              <div className={styles.capacityWarning} role="alert">
                <AlertTriangle size={14} strokeWidth={2} />
                <span>
                  {unavailableCartDetail.length > 0 ? (
                    <>
                      {unavailableCartDetail.map(d => (
                        <span key={d.room}>
                          <strong>{d.room}</strong> ya está ocupada la noche del <strong>{fmtNight(d.date)}</strong>.{' '}
                        </span>
                      ))}
                      Ajusta las fechas o elige otra suite.
                    </>
                  ) : (
                    <>Una o más habitaciones del carrito no están disponibles para estas fechas. Cámbialas o elige otras fechas.</>
                  )}
                </span>
              </div>
            )}

            {holdRemaining !== null && cart.length > 0 && (
              <div className={styles.holdChip} role="status">
                <Clock size={14} strokeWidth={2} />
                <span>Tu selección está <strong>apartada</strong> por <strong className={styles.holdTime}>{fmtCountdown(holdRemaining)}</strong> min</span>
              </div>
            )}

            {holdExpired && cart.length > 0 && (
              <div className={styles.holdExpiredNote} role="alert">
                <AlertTriangle size={14} strokeWidth={2} />
                <span>Tu apartado de 10 min terminó. Tu selección sigue aquí; puedes reactivarlo.</span>
                <button onClick={() => renewHold(cart, checkin, checkout)}>Renovar apartado</button>
              </div>
            )}

            <button
              className={styles.checkoutBtn}
              disabled={cart.length === 0 || !checkin || !checkout || !capacityOk || cartHasUnavailable || promoPendiente}
              onClick={() => goToCheckout()}
            >
              {cart.length === 0
                ? 'Elige tu habitación'
                : isDeposit
                  ? `Continuar — ${fmtShort(payToday)} hoy`
                  : `Continuar — ${fmtShort(total)}`}
              {' '}<ChevronRight size={16} strokeWidth={2} />
            </button>

            <div className={styles.guarantees}>
              <span><ShieldCheck size={12} strokeWidth={1.5} /> Pago seguro con Stripe</span>
              <span><ShieldCheck size={12} strokeWidth={1.5} /> Reembolso 100% hasta 7 días antes</span>
              <span><ShieldCheck size={12} strokeWidth={1.5} /> Precio final — sin cargos ocultos</span>
            </div>

            <div className={styles.socialProofLine}>
              <span className={styles.ratingStars} aria-hidden="true">
                <Star size={13} strokeWidth={0} fill="currentColor" />
              </span>
              <span><strong>{HOTEL.rating}/5</strong> · {HOTEL.reviewCount} reseñas en Google</span>
            </div>

            <blockquote className={styles.sidebarQuote}>
              <p>“{getStripQuotes()[0].text}”</p>
              <footer>— {getStripQuotes()[0].name}</footer>
            </blockquote>

            <div className={styles.payMethods} aria-label="Métodos de pago aceptados">
              <span>Visa</span><span>Mastercard</span><span>Amex</span><span>Apple Pay</span><span>Google Pay</span>
            </div>

            {/* ── Incluido en tu reserva ── */}
            <div className={styles.includesBlock}>
              <h3 className={styles.includesTitle}>Incluido en tu reserva</h3>
              <ul className={styles.includesList}>
                {/* Room-specific amenities */}
                {cart.map(item => {
                  const room = BOOKING_ROOMS.find(r => r.id === item.roomId)!;
                  return (
                    <li key={`suite-${item.roomId}`} className={styles.includesItem}>
                      <BedDouble size={13} strokeWidth={1.5} />
                      <span>{room.name} — suite completa</span>
                    </li>
                  );
                })}
                {cart.some(item => BOOKING_ROOMS.find(r => r.id === item.roomId)?.attributes.spaPrivado) && (
                  <li className={`${styles.includesItem} ${styles.includesHighlight}`}>
                    <Sparkles size={13} strokeWidth={1.5} />
                    <span>Piscina spa privada en tu suite</span>
                  </li>
                )}
                {cart.some(item => BOOKING_ROOMS.find(r => r.id === item.roomId)?.attributes.jacuzzi) && (
                  <li className={`${styles.includesItem} ${styles.includesHighlight}`}>
                    <Droplets size={13} strokeWidth={1.5} />
                    <span>Tina de hidromasaje privada</span>
                  </li>
                )}
                {cart.some(item => BOOKING_ROOMS.find(r => r.id === item.roomId)?.attributes.kingBed) && (
                  <li className={styles.includesItem}>
                    <BedDouble size={13} strokeWidth={1.5} />
                    <span>Cama King Size</span>
                  </li>
                )}
                {cart.some(item => BOOKING_ROOMS.find(r => r.id === item.roomId)?.attributes.balcony) && (
                  <li className={styles.includesItem}>
                    <Users size={13} strokeWidth={1.5} />
                    <span>Terraza o balcón privado</span>
                  </li>
                )}
                {/* Always included */}
                <li className={styles.includesItem}>
                  <Wifi size={13} strokeWidth={1.5} />
                  <span>WiFi de alta velocidad gratuito</span>
                </li>
                <li className={styles.includesItem}>
                  <ShieldCheck size={13} strokeWidth={1.5} />
                  <span>Estacionamiento privado gratuito</span>
                </li>
                <li className={styles.includesItem}>
                  <Check size={13} strokeWidth={2} />
                  <span>Toallas y amenidades de baño premium</span>
                </li>
                <li className={styles.includesItem}>
                  <Droplets size={13} strokeWidth={1.5} />
                  <span>Acceso a piscinas y áreas comunes</span>
                </li>
                <li className={styles.includesItem}>
                  <Check size={13} strokeWidth={2} />
                  <span>Servicio de limpieza diario</span>
                </li>
                <li className={styles.includesItem}>
                  <Check size={13} strokeWidth={2} />
                  <span>A 5 min del Jardín de Edward James</span>
                </li>
              </ul>
            </div>
          </div>
        </aside>
      </div>

      {/* ── Sticky mobile booking bar ── */}
      {cart.length > 0 && (
        <div className={styles.mobileBar}>
          <button
            className={styles.mobileBarInfo}
            onClick={() => sidebarRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
            aria-label="Ver resumen de tu reserva"
          >
            <span className={styles.mobileBarTotal}>{formatMXN(total)}</span>
            <span className={styles.mobileBarSub}>
              {holdRemaining !== null ? `Apartada ${fmtCountdown(holdRemaining)} · ` : ''}
              {isDeposit
                ? `hoy solo ${fmtShort(payToday)}`
                : `${nights} noche${nights !== 1 ? 's' : ''} · ${cart.length} hab.`}
            </span>
          </button>
          <button className={styles.mobileBarCta} onClick={handleMobileContinue}>
            Continuar <ChevronRight size={16} strokeWidth={2} />
          </button>
        </div>
      )}

      {/* ── Room Detail Drawer ── */}
      {detailRoom && (
        <RoomDrawer
          room={detailRoom}
          onClose={() => setDetailRoom(null)}
          onAdd={(r) => { addToCart(r); setDetailRoom(null); }}
          onRemove={(id) => { removeFromCart(id); setDetailRoom(null); }}
          onBookNow={puedeReservarDirecto(detailRoom) ? (r) => { setDetailRoom(null); reservarEsta(r); } : undefined}
          inCart={inCart(detailRoom.id)}
          searched={searched}
          guestCount={getRoomGuests(detailRoom.id)}
          checkin={checkin}
          checkout={checkout}
          nights={nights}
          factores={factores}
        />
      )}

      {/* Las insignias de confianza, en celular, después de las suites. */}
      <div className={styles.soloMovil}><TrustBadgesReservar /></div>

      {/* ── Lightbox ── */}
      {/* Pie con precio y salida a reservar (28 oct 2026, Clarity): la galería
          era donde terminaban 11 de 13 visitas al motor en celular (474 de
          1,783 toques eran «›» y «Reservar» tenía 3) porque aquí no había ni
          precio ni botón. También se pasa de foto deslizando. */}
      {lightboxRoom && (() => {
        const n = lightboxRoom.images.length;
        const huespedesLb = Math.max(1, Math.min(adults || 1, lightboxRoom.maxGuests));
        const totalLb = searched && checkin && checkout ? calcRoomStayTotal(lightboxRoom, huespedesLb, checkin, checkout, factores) : null;
        const agotadaLb = isUnavailable(lightboxRoom);
        const directoLb = puedeReservarDirecto(lightboxRoom);
        const enCarritoLb = inCart(lightboxRoom.id);
        const siguiente = (dir: 1 | -1) => setLightboxIdx(i => (i + dir + n) % n);
        return (
          <div className={styles.lightbox} onClick={() => setLightboxRoom(null)} role="dialog" aria-modal="true" aria-label={`Galería de ${lightboxRoom.name}`}>
            <button className={styles.lbClose} onClick={() => setLightboxRoom(null)} aria-label="Cerrar galería">✕</button>
            <button className={styles.lbPrev} onClick={e => { e.stopPropagation(); siguiente(-1); }} aria-label="Foto anterior">‹</button>
            <div
              className={styles.lbImg}
              onClick={e => e.stopPropagation()}
              onTouchStart={e => { lbTouchX.current = e.touches[0]?.clientX ?? null; }}
              onTouchEnd={e => {
                const x0 = lbTouchX.current;
                lbTouchX.current = null;
                if (x0 == null) return;
                const dx = (e.changedTouches[0]?.clientX ?? x0) - x0;
                if (Math.abs(dx) >= 40) siguiente(dx < 0 ? 1 : -1);
              }}
            >
              <Image src={lightboxRoom.images[lightboxIdx]} alt={lightboxRoom.name} fill sizes="100vw" className={styles.lbImage} priority />
            </div>
            <button className={styles.lbNext} onClick={e => { e.stopPropagation(); siguiente(1); }} aria-label="Foto siguiente">›</button>
            <div className={styles.lbFooter} onClick={e => e.stopPropagation()}>
              <div className={styles.lbInfo}>
                <strong>{lightboxRoom.name}</strong>
                <span>
                  {lightboxIdx + 1}/{n}
                  {agotadaLb
                    ? ' · Agotada en tus fechas'
                    : totalLb != null
                      ? <> · <b>{formatMXN(totalLb)}</b> por {nights} {nights === 1 ? 'noche' : 'noches'}</>
                      : <> · desde <b>{formatMXN(lightboxRoom.price)}</b>/noche</>}
                </span>
              </div>
              {agotadaLb ? null : directoLb ? (
                <button
                  className={styles.lbCta}
                  onClick={() => { trackEvent('GALERIA_RESERVAR', { suite: lightboxRoom.name, action: 'reservar' }); setLightboxRoom(null); reservarEsta(lightboxRoom); }}
                >
                  Reservar esta suite
                </button>
              ) : searched ? (
                <button
                  className={styles.lbCta}
                  onClick={() => { trackEvent('GALERIA_RESERVAR', { suite: lightboxRoom.name, action: enCarritoLb ? 'ya_en_carrito' : 'seleccionar' }); if (!enCarritoLb) addToCart(lightboxRoom); setLightboxRoom(null); }}
                >
                  {enCarritoLb ? 'Ya está en tu reserva' : 'Seleccionar esta suite'}
                </button>
              ) : (
                <button
                  className={styles.lbCta}
                  onClick={() => { trackEvent('GALERIA_RESERVAR', { suite: lightboxRoom.name, action: 'ver_fechas' }); setLightboxRoom(null); setCalendarioAbierto(true); }}
                >
                  Ver fechas y precio
                </button>
              )}
            </div>
          </div>
        );
      })()}
      <RecentBookingsLive items={socialProof?.recent ?? []} />
      <WhatsAppRecoveryWidget />
    </main>
  );
}

/** Tipo de suite para la barra de saltos de /reservar (7 dic 2026). */
type TipoSuite = 'habitacion' | 'amplia' | 'hidromasaje' | 'spa';
const TIPO_SUITE_TEXTO: Record<TipoSuite, string> = {
  habitacion: 'Habitaciones',
  amplia: 'Suites amplias y familiares',
  hidromasaje: 'Suite con hidromasaje',
  spa: 'Suites con spa privado',
};
function tipoDeSuite(r: BookingRoom): TipoSuite {
  const c = r.category.toLowerCase();
  if (c.includes('spa')) return 'spa';
  if (c.includes('hidromasaje')) return 'hidromasaje';
  if (c.startsWith('suite')) return 'amplia';
  return 'habitacion';
}

export default function ReservarPage() {
  return (
    <Suspense fallback={null}>
      <ReservarPageInner />
    </Suspense>
  );
}
