/**
 * Seudónimo legible de un cliente a partir de su customer_ref, p. ej. "Cliente #A3F9C2".
 * Se puede usar en servidor y cliente: no revela nada que no revele ya la huella.
 */
export function customerAlias(customerRef: string): string {
  return `Cliente #${customerRef.slice(0, 6).toUpperCase()}`;
}
