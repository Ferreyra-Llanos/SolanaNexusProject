import type { OrderItem } from '@/types/database';

export type VerifiableSale = {
  id: string;
  paid_at: string;
  total_usdc: number;
  items: OrderItem[];
  order_hash: string;
  tx_signature: string;
  transaction_url: string;
  receipt_address: string | null;
  receipt_signature: string | null;
};

function csvCell(value: string | number): string {
  return `"${String(value).replaceAll('"', '""')}"`;
}

/** CSV descargable con datos auditables de cada orden pagada del período. */
export function serializeVerifiableSalesCsv(sales: VerifiableSale[], currency: string): string {
  const header = [
    'order_id',
    'paid_at_utc',
    'total_amount',
    'currency',
    'items_json',
    'order_hash_sha256',
    'tx_signature',
    'transaction_url',
    'receipt_address',
    'receipt_signature',
  ];
  const rows = sales.map((sale) => [
    sale.id,
    new Date(sale.paid_at).toISOString(),
    sale.total_usdc.toFixed(6),
    currency,
    JSON.stringify(sale.items),
    sale.order_hash,
    sale.tx_signature,
    sale.transaction_url,
    sale.receipt_address ?? '',
    sale.receipt_signature ?? '',
  ]);

  const lines = [header, ...rows].map((row) => row.map(csvCell).join(','));
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}
