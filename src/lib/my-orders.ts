/**
 * "Mis pedidos" en este dispositivo: lista de pedidos guardada en el navegador
 * (localStorage). No se envía a ningún servidor ni identifica al comprador.
 * Se pierde si se borran los datos del navegador o se cambia de dispositivo:
 * el respaldo permanente es el enlace del comprobante (/pedido/<id>).
 */

export interface SavedOrder {
  orderId: string;
  storeName: string;
  storeSlug: string;
  totalUsdc: string;
  currency: 'USDC' | 'SOL';
  createdAt: string;
}

const STORAGE_KEY = 'emprendechain:mis-pedidos';
const MAX_ORDERS = 50;
const CHANGE_EVENT = 'emprendechain:mis-pedidos-change';

function isSavedOrder(value: unknown): value is SavedOrder {
  if (!value || typeof value !== 'object') return false;
  const o = value as Record<string, unknown>;
  return (
    typeof o.orderId === 'string' &&
    /^[0-9a-f-]{36}$/i.test(o.orderId) &&
    typeof o.storeName === 'string' &&
    typeof o.storeSlug === 'string' &&
    typeof o.totalUsdc === 'string' &&
    (o.currency === 'USDC' || o.currency === 'SOL') &&
    typeof o.createdAt === 'string'
  );
}

/** Pedidos guardados, del más nuevo al más viejo. Nunca lanza. */
export function readSavedOrders(): SavedOrder[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter(isSavedOrder) : [];
  } catch {
    return []; // modo privado, almacenamiento bloqueado o datos corruptos
  }
}

/** Agrega (o actualiza) un pedido. Devuelve false si el navegador no permite guardar. */
export function saveOrder(order: SavedOrder): boolean {
  try {
    const others = readSavedOrders().filter((o) => o.orderId !== order.orderId);
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify([order, ...others].slice(0, MAX_ORDERS)));
    window.dispatchEvent(new Event(CHANGE_EVENT));
    return true;
  } catch {
    return false;
  }
}

export function removeSavedOrder(orderId: string): void {
  try {
    const remaining = readSavedOrders().filter((o) => o.orderId !== orderId);
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(remaining));
    window.dispatchEvent(new Event(CHANGE_EVENT));
  } catch {
    // sin almacenamiento: no hay nada que quitar
  }
}

/** Suscripción para useSyncExternalStore: cambios en esta pestaña y en otras. */
export function subscribeSavedOrders(onChange: () => void): () => void {
  const onStorage = (e: StorageEvent) => {
    if (e.key === STORAGE_KEY) onChange();
  };
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener('storage', onStorage);
  };
}

/** Snapshot estable para useSyncExternalStore (mismo string = mismo valor). */
export function savedOrdersSnapshot(): string {
  try {
    return window.localStorage.getItem(STORAGE_KEY) ?? '[]';
  } catch {
    return '[]';
  }
}
