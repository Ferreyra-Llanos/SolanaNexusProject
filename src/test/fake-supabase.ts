import type { AppSupabaseClient } from '@/lib/auth';

/**
 * Cliente de Supabase falso para pruebas: imita los filtros que usa la app
 * (select/eq/gte/lt/lte/order/range y conteos con head) sobre tablas en memoria.
 * No reproduce RLS: las pruebas verifican que el código filtre por tienda.
 */
type Row = Record<string, unknown>;

export function createFakeSupabase(tables: Record<string, Row[]>): AppSupabaseClient {
  return {
    from(table: string) {
      let rows = [...(tables[table] ?? [])];
      let headOnly = false;

      const compare = (a: unknown, b: unknown) => (a === b ? 0 : (a as never) < (b as never) ? -1 : 1);

      const query = {
        select(_columns?: string, options?: { head?: boolean }) {
          headOnly = Boolean(options?.head);
          return query;
        },
        eq(column: string, value: unknown) {
          rows = rows.filter((r) => r[column] === value);
          return query;
        },
        gte(column: string, value: unknown) {
          rows = rows.filter((r) => r[column] != null && compare(r[column], value) >= 0);
          return query;
        },
        lt(column: string, value: unknown) {
          rows = rows.filter((r) => r[column] != null && compare(r[column], value) < 0);
          return query;
        },
        in(column: string, values: unknown[]) {
          rows = rows.filter((r) => values.includes(r[column]));
          return query;
        },
        not(column: string, operator: string, value: unknown) {
          if (operator !== 'is' || value !== null) throw new Error(`fake-supabase: not(${operator}) no soportado`);
          rows = rows.filter((r) => r[column] != null);
          return query;
        },
        lte(column: string, value: unknown) {
          rows = rows.filter((r) => r[column] != null && compare(r[column], value) <= 0);
          return query;
        },
        order(column: string, { ascending = true }: { ascending?: boolean } = {}) {
          rows = [...rows].sort((a, b) => compare(a[column], b[column]) * (ascending ? 1 : -1));
          return query;
        },
        range(from: number, to: number) {
          rows = rows.slice(from, to + 1);
          return query;
        },
        then(resolve: (value: unknown) => unknown) {
          return Promise.resolve(headOnly ? { count: rows.length, error: null } : { data: rows, error: null }).then(
            resolve,
          );
        },
      };
      return query;
    },
  } as unknown as AppSupabaseClient;
}
