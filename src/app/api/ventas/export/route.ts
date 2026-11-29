import { DASHBOARD_RANGES, type DashboardRange } from '@/lib/analytics';
import { requireStore } from '@/lib/auth';
import { getPaymentCurrency, explorerTxUrl } from '@/lib/solana';
import { serializeVerifiableSalesCsv, type VerifiableSale } from '@/lib/verifiable-sales-csv';

const PAGE_SIZE = 1000;
const MAX_EXPORT_ROWS = 20_000;
const DAY_MS = 24 * 60 * 60 * 1000;

function isDashboardRange(value: number): value is DashboardRange {
  return (DASHBOARD_RANGES as readonly number[]).includes(value);
}

export async function GET(request: Request): Promise<Response> {
  const days = Number(new URL(request.url).searchParams.get('dias'));
  if (!Number.isSafeInteger(days) || !isDashboardRange(days)) {
    return Response.json({ error: 'El período debe ser 7, 30 o 90 días.' }, { status: 400 });
  }

  const { supabase, store } = await requireStore();
  const until = new Date();
  const since = new Date(until.getTime() - days * DAY_MS).toISOString();
  const untilIso = until.toISOString();
  const sales: VerifiableSale[] = [];

  for (let offset = 0; offset <= MAX_EXPORT_ROWS; offset += PAGE_SIZE) {
    const { data, error } = await supabase
      .from('orders')
      .select('id, paid_at, total_usdc, items, order_hash, tx_signature, receipt_address, receipt_signature')
      .eq('store_id', store.id)
      .eq('status', 'PAID')
      .gte('paid_at', since)
      .lt('paid_at', untilIso)
      .order('paid_at', { ascending: true })
      .range(offset, offset + PAGE_SIZE - 1);

    if (error) {
      return Response.json({ error: 'No se pudo generar el reporte de ventas.' }, { status: 500 });
    }

    for (const sale of data) {
      if (!sale.paid_at || !sale.tx_signature) continue;
      sales.push({ ...sale, paid_at: sale.paid_at, tx_signature: sale.tx_signature, transaction_url: explorerTxUrl(sale.tx_signature) });
    }

    if (data.length < PAGE_SIZE) break;
    if (sales.length > MAX_EXPORT_ROWS) {
      return Response.json(
        { error: 'El período supera el máximo de 20.000 ventas por archivo.' },
        { status: 413 },
      );
    }
  }

  const filename = `vertice-ventas-${days}d-${untilIso.slice(0, 10)}.csv`;
  return new Response(serializeVerifiableSalesCsv(sales, getPaymentCurrency()), {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Cache-Control': 'private, no-store',
    },
  });
}
