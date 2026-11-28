/**
 * Mensaje que el comprador firma con su wallet para ver "Mis compras".
 * Lo arman igual el navegador (para firmarlo) y el servidor (para verificarlo).
 * Firmar un mensaje no mueve dinero ni autoriza pagos: solo demuestra que la
 * wallet es de quien la está usando.
 */

/** Una firma sirve durante 5 minutos (evita reutilizarla más tarde). */
export const PURCHASES_SIGNATURE_MAX_AGE_MS = 5 * 60 * 1000;

export function buildPurchasesMessage({
  address,
  host,
  issuedAt,
}: {
  address: string;
  host: string;
  issuedAt: string;
}): string {
  return [
    'EMPRENDECHAIN: confirma que esta billetera es tuya para ver tus compras.',
    '',
    `Billetera: ${address}`,
    `Sitio: ${host}`,
    `Fecha: ${issuedAt}`,
    '',
    'Firmar este mensaje no mueve dinero ni autoriza ningún pago.',
  ].join('\n');
}
