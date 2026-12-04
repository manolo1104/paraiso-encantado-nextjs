// ============================================================
// BOOKING ENGINE — types, room data, pricing logic
// Mirrors the JS logic in hotel-paraiso-encantado-reservas.html
// ============================================================
import { FactoresPorFecha, aplicarFactor, factorSeguro } from './precios';

export type { FactoresPorFecha };

export interface RoomAttributes {
  wifi: boolean;
  kingBed: boolean;
  balcony: boolean;
  jacuzzi: boolean;      // tina de hidromasaje (LindaVista)
  spaPrivado: boolean;   // piscina spa privada (Jungla, Flor de Liz 1 & 2)
}

export interface BookingRoom {
  id: number;
  name: string;
  description: string;
  price: number;
  priceTiers: Record<number, number>;
  categoryGroup: string;
  category: string;
  image: string;
  images: string[];
  features: string[];
  attributes: RoomAttributes;
  maxGuests: number;
  occupancy: 'HIGH' | 'MEDIUM' | 'LOW';
  disabled?: boolean;
}

// Maps suite page id → BOOKING_ROOM id (for auto-select from /habitaciones/[id])
export const SUITE_ID_TO_ROOM_ID: Record<string, number> = {
  'flor-de-liz-1':  1,
  'flor-de-liz-2':  2,
  'lindavista':     3,
  'jungla':         4,
  'lajas':          5,
  'lirios-1':       6,
  'lirios-2':       7,
  'orquideas-2':    8,
  'orquideas-doble':9,
  'orquideas-3':   10,
  'bromelias':     11,
  'helechos-1':    12,
  'helechos-2':    13,
};

// ── Categorías por VISTA (3 grupos) ──────────────────────
// El grupo (categoryGroup) define la vista; el spa/tipo es un distintivo aparte.
export const VIEW_MONTANAS = 'Vista a las Montañas';
export const VIEW_JARDINES = 'Vista a los Jardines';
export const VIEW_PISCINA  = 'Vista a la Piscina';
export const VIEW_ORDER = [VIEW_MONTANAS, VIEW_JARDINES, VIEW_PISCINA];

export const BOOKING_ROOMS: BookingRoom[] = [
  {
    id: 1,
    name: 'Suite Flor de Liz 1',
    description: 'Vistas panorámicas a la montaña y spa privado al aire libre para detener el tiempo.',
    price: 2000,
    priceTiers: { 2: 2000, 3: 2500, 4: 2500 },
    categoryGroup: VIEW_MONTANAS,
    category: 'Suite con spa privado',
    image: '/images/FLOR DE LIS 1/PORTADA.jpg',
    images: ['/images/FLOR DE LIS 1/PORTADA.jpg', '/images/FLOR DE LIS 1/DSCF1191.jpg', '/images/FLOR DE LIS 1/DSCF1312.jpeg', '/images/FLOR DE LIS 1/Copia de DSC09450-2.jpg', '/images/FLOR DE LIS 1/Copia de DSC09677-HDR.jpg'],
    features: ['2 Camas matrimoniales', 'Baño completo', 'WiFi', 'Terraza con vista', 'Spa privado', 'Aire acondicionado'],
    attributes: { wifi: true, kingBed: false, balcony: true,  jacuzzi: false, spaPrivado: true  },
    maxGuests: 4,
    occupancy: 'MEDIUM',
  },
  {
    id: 2,
    name: 'Suite Flor de Liz 2',
    description: 'Relajación profunda con tu propio spa privado y atardeceres incomparables sobre el pueblo.',
    price: 2000,
    priceTiers: { 2: 2000, 3: 2500, 4: 2500 },
    categoryGroup: VIEW_MONTANAS,
    category: 'Suite con spa privado',
    image: '/images/FLOR DE LIS 2/PORTADA.jpeg',
    images: ['/images/FLOR DE LIS 2/PORTADA.jpeg', '/images/FLOR DE LIS 2/Copia de FDL2.jpg', '/images/FLOR DE LIS 2/DSCF1191.jpg', '/images/FLOR DE LIS 2/Copia de DSC09450-2.jpg', '/images/FLOR DE LIS 2/Copia de DSC09677-HDR.jpg'],
    features: ['2 Camas matrimoniales', 'Baño completo', 'WiFi', 'Terraza con vista', 'Spa privado', 'Aire acondicionado'],
    attributes: { wifi: true, kingBed: false, balcony: true,  jacuzzi: false, spaPrivado: true  },
    maxGuests: 4,
    occupancy: 'HIGH',
  },
  {
    id: 3,
    name: 'Suite LindaVista',
    description: 'Inmersión total en el bosque con tina de hidromasaje y vistas ininterrumpidas desde las alturas.',
    price: 2000,
    priceTiers: { 2: 2000, 3: 2500, 4: 2500 },
    categoryGroup: VIEW_MONTANAS,
    category: 'Suite con hidromasaje',
    image: '/images/LINDAVISTA/PORTADA.jpg',
    images: ['/images/LINDAVISTA/PORTADA.jpg', '/images/LINDAVISTA/Copia de DSC09539-HDR.jpg', '/images/LINDAVISTA/Copia de DSC09569.jpg', '/images/LINDAVISTA/Copia de DSC09576.jpg', '/images/LINDAVISTA/Copia de IMG_0531.jpg'],
    features: ['1 Cama kingsize', '1 Cama matrimonial', 'Tina de hidromasaje', 'Terraza privada', 'WiFi', 'Vista montaña', 'Aire acondicionado'],
    attributes: { wifi: true, kingBed: true,  balcony: true,  jacuzzi: true,  spaPrivado: false },
    maxGuests: 4,
    occupancy: 'LOW',
  },
  {
    id: 4,
    name: 'Jungla',
    description: 'Un santuario inmerso en la selva con spa privado de inmersión y exclusividad total.',
    price: 2000,
    priceTiers: { 2: 2000, 3: 2500, 4: 2500 },
    categoryGroup: VIEW_MONTANAS,
    category: 'Suite con spa privado',
    image: '/images/JUNGLA/PORTADA.JPG',
    images: ['/images/JUNGLA/PORTADA.JPG', '/images/JUNGLA/DSCF1065.jpg', '/images/JUNGLA/DSCF1078.jpg', '/images/JUNGLA/DSCF1094.jpg', '/images/JUNGLA/Copia de DSCF1085.jpg', '/images/JUNGLA/Copia de DSCF1088.jpg'],
    features: ['1 Cama kingsize', '1 Cama matrimonial', 'Terraza privada', 'Spa privado', 'Vista montaña', 'WiFi', 'Aire acondicionado'],
    attributes: { wifi: true, kingBed: true,  balcony: true,  jacuzzi: false, spaPrivado: true  },
    maxGuests: 4,
    occupancy: 'MEDIUM',
  },
  {
    id: 5,
    name: 'Suite Lajas',
    description: 'Amplitud elegante con sala de estar y terraza frente al majestuoso paisaje de Xilitla.',
    price: 1900,
    priceTiers: { 2: 1900, 3: 2400, 4: 2400 },
    categoryGroup: VIEW_MONTANAS,
    category: 'Suite amplia',
    image: '/images/LAJAS/PORTADA.jpg',
    images: ['/images/LAJAS/PORTADA.jpg', '/images/LAJAS/Copia de DSC09589-HDR.jpg', '/images/LAJAS/Copia de DSC09610-HDR.jpg', '/images/LAJAS/Copia de DSC09615.jpg', '/images/LAJAS/Copia de DSC09622-2.jpg'],
    features: ['2 Camas matrimoniales', 'Sala de estar', '2 Baños completos', 'Terraza privada', 'WiFi', 'Aire acondicionado'],
    attributes: { wifi: true, kingBed: false, balcony: true,  jacuzzi: false, spaPrivado: false },
    maxGuests: 4,
    occupancy: 'LOW',
  },
  {
    id: 6,
    name: 'Lirios 1',
    description: 'Desconexión total y descanso reparador en un espacio abrazado por la vegetación.',
    price: 1500,
    priceTiers: { 2: 1500, 3: 1900, 4: 1900 },
    categoryGroup: VIEW_JARDINES,
    category: 'Habitación',
    image: '/images/LIRIOS 1/PORTADA.jpg',
    images: ['/images/LIRIOS 1/PORTADA.jpg', '/images/LIRIOS 1/Copia de DSC09524-HDR.jpg', '/images/LIRIOS 1/Copia de DSCF1620.jpg', '/images/LIRIOS 1/Copia de DSCF1622.jpg'],
    features: ['2 Camas matrimoniales', 'Vista jardín y selva', 'Baño completo', 'Aire acondicionado', 'WiFi'],
    attributes: { wifi: true, kingBed: false, balcony: false, jacuzzi: false, spaPrivado: false },
    maxGuests: 4,
    occupancy: 'LOW',
  },
  {
    id: 7,
    name: 'Lirios 2',
    description: 'Un rincón de paz y silencio absoluto con balcón privado hacia los jardines.',
    price: 1500,
    priceTiers: { 2: 1500, 3: 1900, 4: 1900 },
    categoryGroup: VIEW_JARDINES,
    category: 'Habitación',
    image: '/images/LIRIOS 2/PORTADA.jpg',
    images: ['/images/LIRIOS 2/PORTADA.jpg', '/images/LIRIOS 2/Copia de DSC09483-HDR.jpg', '/images/LIRIOS 2/Copia de DSC09489-2.jpg'],
    features: ['Balcón privado con vista jardines', '2 Camas matrimoniales', 'Baño completo', 'Aire acondicionado', 'WiFi'],
    attributes: { wifi: true, kingBed: false, balcony: true,  jacuzzi: false, spaPrivado: false },
    maxGuests: 4,
    occupancy: 'MEDIUM',
  },
  {
    id: 8,
    name: 'Orquídeas 2',
    description: 'Confort superior en cama King Size con perspectiva elevada de la selva.',
    price: 1500,
    priceTiers: { 2: 1500 },
    categoryGroup: VIEW_PISCINA,
    category: 'Habitación King',
    image: '/images/ORQUIDEAS 2/PORTADA.jpg',
    images: ['/images/ORQUIDEAS 2/PORTADA.jpg', '/images/ORQUIDEAS 2/Copia de DSC09568-HDR.jpg', '/images/ORQUIDEAS 2/DSCF1607.jpg'],
    features: ['Cama kingsize', 'Terraza con vista a piscina', 'Baño completo', 'Aire acondicionado', 'WiFi'],
    attributes: { wifi: true, kingBed: true,  balcony: true,  jacuzzi: false, spaPrivado: false },
    maxGuests: 2,
    occupancy: 'MEDIUM',
  },
  {
    id: 9,
    name: 'Orquídeas Doble',
    description: 'Amplitud para cuatro personas con terraza y vistas a la piscina.',
    price: 1500,
    priceTiers: { 2: 1500, 3: 1900, 4: 1900 },
    categoryGroup: VIEW_PISCINA,
    category: 'Habitación',
    image: '/images/ORQUIDEAS DOBLE/PORTADA.jpg',
    images: ['/images/ORQUIDEAS DOBLE/PORTADA.jpg', '/images/ORQUIDEAS DOBLE/Copia de DSC09602-HDR.jpg', '/images/ORQUIDEAS DOBLE/Copia de DSCF1607.jpg', '/images/ORQUIDEAS DOBLE/Copia de DSCF1616.jpg', '/images/ORQUIDEAS DOBLE/Copia de DSCF1617.jpg', '/images/ORQUIDEAS DOBLE/DSCF1607.jpg'],
    features: ['2 Camas matrimoniales', 'Terraza con vista a piscina', 'Baño completo', 'Aire acondicionado', 'WiFi'],
    attributes: { wifi: true, kingBed: false, balcony: true,  jacuzzi: false, spaPrivado: false },
    maxGuests: 4,
    occupancy: 'HIGH',
  },
  {
    id: 10,
    name: 'Orquídeas 3',
    description: 'Vista elevada de la selva desde King Size, paz absoluta y acceso a piscina.',
    price: 1500,
    priceTiers: { 2: 1500 },
    categoryGroup: VIEW_PISCINA,
    category: 'Habitación King',
    image: '/images/ORQUIDEAS 3/PORTADA.jpg',
    images: ['/images/ORQUIDEAS 3/ORQUIDEAS_3_HERO.jpg', '/images/ORQUIDEAS 3/PORTADA.jpg', '/images/ORQUIDEAS 3/Copia de DSC09567-HDR.jpg', '/images/ORQUIDEAS 3/Copia de DSC09568-HDR.jpg', '/images/ORQUIDEAS 3/DSCF1607.jpg', '/images/ORQUIDEAS 3/DSCF1612.jpg'],
    features: ['Cama kingsize', 'Terraza con vista a piscina', 'Baño completo', 'Aire acondicionado', 'WiFi'],
    attributes: { wifi: true, kingBed: true,  balcony: true,  jacuzzi: false, spaPrivado: false },
    maxGuests: 2,
    occupancy: 'HIGH',
  },
  {
    id: 11,
    name: 'Bromelias',
    description: 'Diseño contemporáneo en planta baja con acceso fluido a la piscina.',
    price: 1500,
    priceTiers: { 2: 1500, 3: 1900, 4: 1900 },
    categoryGroup: VIEW_PISCINA,
    category: 'Habitación',
    image: '/images/BROMELIAS 1/PORTADA.jpg',
    images: ['/images/BROMELIAS 1/PORTADA.jpg', '/images/BROMELIAS 1/Copia de DSC09385-HDR.jpg', '/images/BROMELIAS 1/Copia de DSC09419-HDR.jpg', '/images/BROMELIAS 1/Copia de DSC09431.jpg'],
    features: ['2 Camas matrimoniales', 'Planta baja', 'Acceso directo piscina', 'Baño completo', 'Aire acondicionado', 'WiFi'],
    attributes: { wifi: true, kingBed: false, balcony: false, jacuzzi: false, spaPrivado: false },
    maxGuests: 4,
    occupancy: 'LOW',
  },
  {
    id: 12,
    name: 'Helechos 1',
    description: 'El espacio perfecto para la familia con tres camas matrimoniales y acceso a la piscina.',
    price: 1900,
    priceTiers: { 2: 1900, 3: 2400, 4: 2400, 5: 2700, 6: 3000 },
    categoryGroup: VIEW_PISCINA,
    category: 'Suite familiar',
    image: '/images/HELECHOS 1/PORTADA.jpg',
    images: ['/images/HELECHOS 1/PORTADA.jpg', '/images/HELECHOS 1/Copia de DSC09461-HDR 2.jpg', '/images/HELECHOS 1/Copia de DSC09516-HDR.jpg', '/images/HELECHOS 1/Copia de DSC09517-HDR.jpg', '/images/HELECHOS 1/Copia de DSC09526-HDR.jpg'],
    features: ['3 Camas matrimoniales', 'Terraza con vista a piscina', 'Baño completo', 'Aire acondicionado', 'WiFi'],
    attributes: { wifi: true, kingBed: false, balcony: false, jacuzzi: false, spaPrivado: false },
    maxGuests: 6,
    occupancy: 'MEDIUM',
  },
  {
    id: 13,
    name: 'Helechos 2',
    description: 'El refugio ideal para grupos: cuatro camas matrimoniales y vistas a la naturaleza.',
    price: 1900,
    priceTiers: { 2: 1900, 3: 2400, 4: 2400, 5: 2700, 6: 3000 },
    categoryGroup: VIEW_PISCINA,
    category: 'Suite familiar',
    image: '/images/HELECHOS 2/PORTADA.jpg',
    images: ['/images/HELECHOS 2/PORTADA.jpg', '/images/HELECHOS 2/Copia de DSC09461-HDR.jpg', '/images/HELECHOS 2/Copia de DSC09556-HDR.jpg'],
    features: ['4 Camas matrimoniales', 'Terraza con vista a piscina', 'Baño completo', 'Aire acondicionado', 'WiFi'],
    attributes: { wifi: true, kingBed: false, balcony: false, jacuzzi: false, spaPrivado: false },
    maxGuests: 6,
    occupancy: 'HIGH',
  },
];

// ── Pricing ──────────────────────────────────────────────
export function getRoomBasePrice(room: BookingRoom, guests: number): number {
  const tiers = room.priceTiers;
  const g = Math.max(1, Math.min(guests, room.maxGuests));
  // Try exact match first, then fall back to nearest lower tier
  if (tiers[g] !== undefined) return tiers[g];
  for (let i = g - 1; i >= 1; i--) {
    if (tiers[i] !== undefined) return tiers[i];
  }
  return room.price;
}

/**
 * Precio de UNA noche. Único punto del código donde el precio depende de la fecha.
 *
 * `factores` es el calendario de precios dinámicos ('YYYY-MM-DD' → factor) que
 * sirve /api/precios. Sin ese parámetro devuelve el precio base de siempre, así
 * que todo lo que no lo pase sigue funcionando igual que antes.
 *
 * (Histórico: aquí vivía el descuento de -$300 de lunes a jueves, apagado para
 * toda fecha posterior al 15 jun 2026 — o sea, muerto. Lo reemplaza esta capa.)
 */
export function getRoomNightPrice(
  room: BookingRoom,
  guests: number,
  dateStr: string,
  factores?: FactoresPorFecha,
): number {
  const base = getRoomBasePrice(room, guests);
  if (!factores) return base;
  const factor = factorSeguro(factores[dateStr]);
  if (factor === 1) return base;
  // `aplicarFactor` es LA definición de "precio final de una noche". Antes este
  // cuerpo la duplicaba inline y había dos versiones de la misma cuenta.
  return aplicarFactor(base, factor);
}

export function calcRoomStayTotal(room: BookingRoom, guests: number, checkin: string, checkout: string, factores?: FactoresPorFecha): number {
  const start = new Date(`${checkin}T12:00:00`);
  const end = new Date(`${checkout}T12:00:00`);
  if (isNaN(start.getTime()) || isNaN(end.getTime()) || end <= start) {
    return getRoomBasePrice(room, guests);
  }
  let total = 0;
  const cursor = new Date(start);
  while (cursor < end) {
    const y = cursor.getFullYear();
    const m = String(cursor.getMonth() + 1).padStart(2, '0');
    const d = String(cursor.getDate()).padStart(2, '0');
    total += getRoomNightPrice(room, guests, `${y}-${m}-${d}`, factores);
    cursor.setDate(cursor.getDate() + 1);
  }
  return total;
}

export function calcRoomStayNormal(room: BookingRoom, guests: number, checkin: string, checkout: string): number {
  const start = new Date(`${checkin}T12:00:00`);
  const end = new Date(`${checkout}T12:00:00`);
  const nights = isNaN(start.getTime()) || isNaN(end.getTime()) || end <= start
    ? 1
    : Math.max(1, Math.round((end.getTime() - start.getTime()) / 86400000));
  return getRoomBasePrice(room, guests) * nights;
}

export function calcNights(checkin: string, checkout: string): number {
  const start = new Date(`${checkin}T12:00:00`);
  const end = new Date(`${checkout}T12:00:00`);
  if (isNaN(start.getTime()) || isNaN(end.getTime()) || end <= start) return 0;
  return Math.round((end.getTime() - start.getTime()) / 86400000);
}

// ── Cart types ───────────────────────────────────────────
export interface CartItem {
  roomId: number;
  guestCount: number; // adults assigned to this room
}

// ── Coupon logic ─────────────────────────────────────────
/** Códigos fijos: los conoce el código y cualquiera puede usarlos. */
export type PromoFijo = 'XILITLA50' | 'XILITLA3MX' | 'XILITLA2026PE' | 'REGRESA10';
/**
 * Además de los fijos, los de cumpleaños (`CUMPLE-XXXXX`): uno por huésped, de un
 * solo uso y con fecha límite. Esas reglas viven en la hoja `CodigosCumple`, así que
 * el navegador solo reconoce el formato: quien dice si sigue vigente es el servidor
 * (`/api/promo` al aplicarlo, `create-payment-intent` y `guest-info` al cobrar).
 */
export type PromoCode = PromoFijo | `CUMPLE-${string}`;

// REGRESA10 es el que promete el correo de +30 días (lib/email-sequences.ts).
// Estuvo fuera de esta lista hasta el 13 nov 2026: a quien lo usaba, /reservar le
// contestaba «Código inválido».
// XILITLA3MX (3.ª noche gratis) se quitó el 2 dic 2026 por decisión de Manolo: ya no
// se anuncia y el servidor ya no lo cobra. Su cálculo sigue en calcPromoDiscount por
// si se vuelve a encender (basta con regresarlo a esta lista y a la portada).
export const VALID_PROMO_CODES: PromoCode[] = ['XILITLA50', 'XILITLA2026PE', 'REGRESA10'];

/** Porcentaje del código de cumpleaños sobre las habitaciones (decisión del dueño, 13 nov 2026). */
export const PCT_CUMPLE = 20;

/** Sin 0/O, 1/I/L: se dictan por teléfono sin confusión. */
export const ALFABETO_CUMPLE = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const CODIGO_CUMPLE_RE = /^CUMPLE-[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{5}$/;

/** Mayúsculas y sin espacios: «cumple- ab3 cd» → «CUMPLE-AB3CD». */
export function normalizarCodigo(code: string): string {
  return String(code || '').toUpperCase().replace(/\s+/g, '');
}

export function esCodigoCumple(code: string): boolean {
  return CODIGO_CUMPLE_RE.test(normalizarCodigo(code));
}

export interface PromoValidation {
  valid: boolean;
  error?: string;
}

export function validatePromo(code: string, nights: number, cartLength: number): PromoValidation {
  const upper = normalizarCodigo(code) as PromoCode;
  // El de cumpleaños: aquí solo el formato; si existe y sigue vigente lo dice /api/promo.
  if (!VALID_PROMO_CODES.includes(upper) && !esCodigoCumple(upper)) return { valid: false, error: '❌ Código inválido. Verifica e intenta de nuevo.' };
  if (cartLength === 0) return { valid: false, error: '❌ Agrega al menos una habitación primero.' };
  if (upper === 'XILITLA50' && nights < 3) return { valid: false, error: '❌ XILITLA50 aplica solo para reservas de 3 noches o más.' };
  if (upper === 'XILITLA3MX' && nights !== 3) return { valid: false, error: '❌ XILITLA3MX aplica únicamente para reservas de exactamente 3 noches.' };
  return { valid: true };
}

function getNightByIndex(checkin: string, checkout: string, idx: number): string | null {
  const start = new Date(`${checkin}T12:00:00`);
  const end = new Date(`${checkout}T12:00:00`);
  if (isNaN(start.getTime()) || isNaN(end.getTime()) || end <= start) return null;
  const cursor = new Date(start);
  cursor.setDate(cursor.getDate() + idx);
  if (cursor >= end) return null;
  const y = cursor.getFullYear();
  const m = String(cursor.getMonth() + 1).padStart(2, '0');
  const d = String(cursor.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function calcPromoDiscount(
  code: PromoCode,
  cart: CartItem[],
  checkin: string,
  checkout: string,
  nights: number,
  factores?: FactoresPorFecha,
): number {
  const subtotal = cart.reduce((sum, item) => {
    const room = BOOKING_ROOMS.find(r => r.id === item.roomId)!;
    return sum + calcRoomStayTotal(room, item.guestCount, checkin, checkout, factores);
  }, 0);

  if (code === 'XILITLA50') {
    // 50% of 3rd night value
    const thirdNightDate = getNightByIndex(checkin, checkout, 2);
    if (!thirdNightDate || nights !== 3) return 0;
    return cart.reduce((sum, item) => {
      const room = BOOKING_ROOMS.find(r => r.id === item.roomId)!;
      return sum + getRoomNightPrice(room, item.guestCount, thirdNightDate, factores) * 0.5;
    }, 0);
  }
  if (code === 'XILITLA3MX') {
    // 3rd night free
    const thirdNightDate = getNightByIndex(checkin, checkout, 2);
    if (!thirdNightDate || nights !== 3) return 0;
    return cart.reduce((sum, item) => {
      const room = BOOKING_ROOMS.find(r => r.id === item.roomId)!;
      return sum + getRoomNightPrice(room, item.guestCount, thirdNightDate, factores);
    }, 0);
  }
  if (code === 'XILITLA2026PE') return Math.round(subtotal * 0.10);
  if (code === 'REGRESA10') return Math.round(subtotal * 0.10);
  // Cumpleaños: 20% de las habitaciones al precio que ve el huésped, o sea DESPUÉS
  // del precio dinámico (se suma a la rebaja de entre semana: un martes de $1,700
  // queda en $1,360). Desayuno y extras no llevan descuento (calcAddonTotals).
  if (esCodigoCumple(code)) return Math.round(subtotal * PCT_CUMPLE / 100);
  return 0;
}

// ── Add-ons del checkout ─────────────────────────────────
// Desayuno americano: precio por persona por noche (adultos + menores). El mismo
// precio se usa en el motor web y en las reservas que se capturan en el panel.
export const DESAYUNO_PRECIO = 250;
export const DESAYUNO_MENU = 'A elegir: huevos, enchiladas huastecas o chilaquiles con huevo. Incluye café o agua de frutas frescas y fruta.';
// Late check-out de 2 h: por habitación y UNA SOLA VEZ, no por noche
// (decisión de Manolo, 15 sep 2026: en el motor web el huésped ve el precio
// antes de pagar y $750 por dos horas espantaba la reserva).
export const LATE_CHECKOUT_PRECIO = 250;
export const LATE_CHECKOUT_REGLA = 'Deja tu habitación a las 2:00 PM en lugar de las 12:00 PM.';
// Cancelación flexible: porcentaje sobre el total de la estancia (habitaciones
// con descuento + desayunos).
export const CANCELACION_FLEX_PCT = 0.10;
// Qué compra el huésped con la cancelación flexible. Se muestra en el checkout y
// en el correo: si cambia la regla, cambia solo aquí.
export const CANCELACION_FLEX_REGLA = 'Cancela hasta 24 horas antes de tu llegada y te devolvemos el 100% de lo pagado.';
export const CANCELACION_FLEX_CORTO = 'Reembolso 100% hasta 24 h antes';

export interface BookingAddons {
  desayuno: boolean;
  cancelacionFlexible: boolean;
  lateCheckout?: boolean;
}

export interface AddonTotals {
  desayunoPersonas: number;
  desayuno: number;
  lateCheckoutHabitaciones: number;
  lateCheckout: number;
  cancelacionFlexible: number;
  total: number;
}

/**
 * Montos de los add-ons. `stayBase` = habitaciones − descuento. La cancelación
 * flexible se calcula AL FINAL porque cubre todo lo pagado (desayuno y late
 * check-out incluidos).
 * El servidor usa esta misma función para cobrar: el cliente solo la usa para mostrar.
 */
export function calcAddonTotals(
  addons: BookingAddons | undefined,
  personas: number,
  nights: number,
  stayBase: number,
  habitaciones: number,
): AddonTotals {
  const p = Math.max(0, Math.round(personas));
  const n = Math.max(0, Math.round(nights));
  const h = Math.max(0, Math.round(habitaciones));
  const desayuno = addons?.desayuno ? DESAYUNO_PRECIO * p * n : 0;
  const lateCheckout = addons?.lateCheckout ? LATE_CHECKOUT_PRECIO * h : 0;
  const cancelacionFlexible = addons?.cancelacionFlexible
    ? Math.round((Math.max(0, stayBase) + desayuno + lateCheckout) * CANCELACION_FLEX_PCT)
    : 0;
  return {
    desayunoPersonas: addons?.desayuno ? p : 0, desayuno,
    lateCheckoutHabitaciones: addons?.lateCheckout ? h : 0, lateCheckout,
    cancelacionFlexible,
    total: desayuno + lateCheckout + cancelacionFlexible,
  };
}

// ── Booking state (persisted to sessionStorage) ──────────
export interface BookingState {
  checkin: string;
  checkout: string;
  nights: number;
  adults: number;
  children: number;
  cart: CartItem[];
  promoCode: PromoCode | null;
  promoDiscount: number;
  addons?: BookingAddons;
  /**
   * Factores de precio dinámico que vio el huésped al armar su carrito. Viajan
   * con él en sessionStorage a checkout/pago/confirmación para que el número no
   * cambie entre pantallas, y el servidor los compara con los suyos antes de
   * cobrar (nunca se cobra más de lo mostrado).
   */
  factores?: FactoresPorFecha;
  // Deposit info (50% for 2+ nights)
  amountTotal?: number;
  amountPaid?: number;
  amountPending?: number;
  isDeposit?: boolean;
}

/** Returns how much to charge now: 50% for 2+ nights, 100% for 1 night */
export function calcDepositAmount(total: number, nights: number): number {
  return nights >= 2 ? Math.round(total * 0.5) : Math.round(total);
}

export const BOOKING_STATE_KEY = 'pe_booking_state';

export function saveBookingState(state: BookingState): void {
  if (typeof window !== 'undefined') {
    sessionStorage.setItem(BOOKING_STATE_KEY, JSON.stringify(state));
  }
}

export function loadBookingState(): BookingState | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = sessionStorage.getItem(BOOKING_STATE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as BookingState;
  } catch {
    return null;
  }
}

export function calcCartSubtotal(cart: CartItem[], checkin: string, checkout: string, factores?: FactoresPorFecha): number {
  return cart.reduce((sum, item) => {
    const room = BOOKING_ROOMS.find(r => r.id === item.roomId);
    if (!room) return sum;
    return sum + calcRoomStayTotal(room, item.guestCount, checkin, checkout, factores);
  }, 0);
}

export interface StayTotals {
  subtotal: number;      // habitaciones
  discount: number;
  addons: AddonTotals;
  total: number;         // lo que cuesta la estancia completa
  deposit: number;       // lo que se cobra hoy
  pending: number;
  isDeposit: boolean;
}

/** Totales de la reserva en el navegador (checkout, pago, resumen y confirmación). */
export function calcStayTotals(state: BookingState): StayTotals {
  const subtotal = calcCartSubtotal(state.cart, state.checkin, state.checkout, state.factores);
  const discount = state.promoDiscount || 0;
  const base = Math.max(0, subtotal - discount);
  const addons = calcAddonTotals(state.addons, state.adults + state.children, state.nights, base, state.cart.length);
  const total = base + addons.total;
  const deposit = calcDepositAmount(total, state.nights);
  return { subtotal, discount, addons, total, deposit, pending: total - deposit, isDeposit: state.nights >= 2 };
}

export function formatMXN(n: number): string {
  return `$${Math.round(n).toLocaleString('es-MX')} MXN`;
}
