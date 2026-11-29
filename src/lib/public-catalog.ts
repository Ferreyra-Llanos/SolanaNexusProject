import 'server-only';

import { createClient } from '@supabase/supabase-js';

import { sanitizeCatalogText } from '@/lib/ai-privacy';
import { fromMicroUnits, toMicroUnits } from '@/lib/solana';
import type { Database } from '@/types/database';

import { getSupabasePublicEnv } from './supabase/env';

/**
 * Búsquedas del catálogo público para Nex en la parte de clientes.
 *
 * Privacidad:
 *  - Usa un cliente anónimo SIN sesión ni cookies: aunque el visitante esté
 *    logueado como dueño, Nex solo ve lo que ve cualquier persona en la tienda.
 *  - Selecciona columnas explícitas y devuelve solo datos públicos del catálogo
 *    (nombre, descripción, precio, stock, enlace). Nunca IDs, billeteras,
 *    dueños ni órdenes.
 */

const MAX_RESULTS = 10;
const MAX_CATALOG = 30;

function publicClient() {
  const { url, anonKey } = getSupabasePublicEnv();
  return createClient<Database>(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/** Quita caracteres con significado en los filtros de PostgREST. */
function cleanTerm(text: string): string {
  return text
    .replace(/[%_*,()\\"':.]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60);
}

const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;

export function isValidSlug(slug: string): boolean {
  return slug.length >= 3 && slug.length <= 60 && SLUG_RE.test(slug);
}

function storeUrl(slug: string) {
  return `/tienda/${slug}`;
}

export interface PublicProduct {
  name: string;
  description: string | null;
  priceUsdc: string;
  inStock: boolean;
  stock: number;
  storeName: string;
  storeUrl: string;
  storeAcceptsPayments: boolean;
}

interface ProductFilters {
  maxPriceUsdc?: number;
  storeSlug?: string;
  onlyInStock?: boolean;
}

async function queryProducts(words: string[], filters: ProductFilters, limit: number): Promise<PublicProduct[]> {
  let q = publicClient()
    .from('products')
    .select('name, description, price_usdc, stock, stores!inner(name, slug, wallet_address)')
    .order('stock', { ascending: false })
    .limit(limit);

  // Basta con que alguna palabra aparezca en el nombre o la descripción
  // (Nex suele mandar sinónimos juntos: "alfajor chocolate torta").
  if (words.length > 0) {
    q = q.or(words.flatMap((w) => [`name.ilike.%${w}%`, `description.ilike.%${w}%`]).join(','));
  }
  if (filters.maxPriceUsdc !== undefined) q = q.lte('price_usdc', filters.maxPriceUsdc);
  if (filters.onlyInStock) q = q.gt('stock', 0);
  if (filters.storeSlug && isValidSlug(filters.storeSlug)) q = q.eq('stores.slug', filters.storeSlug);

  const { data, error } = await q;
  if (error) throw error;

  return data.map((p) => ({
    name: sanitizeCatalogText(p.name),
    description: p.description ? sanitizeCatalogText(p.description.slice(0, 200)) : null,
    priceUsdc: fromMicroUnits(toMicroUnits(p.price_usdc)),
    inStock: p.stock > 0,
    stock: p.stock,
    storeName: sanitizeCatalogText(p.stores.name),
    storeUrl: storeUrl(p.stores.slug),
    storeAcceptsPayments: Boolean(p.stores.wallet_address),
  }));
}

/**
 * Busca productos. Si las palabras no coinciden con nada, devuelve en la misma
 * llamada algunas alternativas con los mismos filtros, para que Nex pueda
 * responder sin hacer más búsquedas (más rápido y sin vueltas).
 */
export async function searchPublicProducts(opts: { query?: string } & ProductFilters): Promise<{
  products: PublicProduct[];
  noExactMatches?: true;
  alternatives?: PublicProduct[];
}> {
  const words = cleanTerm(opts.query ?? '')
    .split(' ')
    .filter((w) => w.length >= 3)
    .slice(0, 8);

  const products = await queryProducts(words, opts, MAX_RESULTS);
  if (products.length > 0 || words.length === 0) return { products };

  const alternatives = await queryProducts([], opts, 5);
  return { products: [], noExactMatches: true, alternatives };
}

export interface PublicStore {
  name: string;
  url: string;
  productCount: number;
  acceptsPayments: boolean;
}

export async function searchPublicStores(query?: string): Promise<{ stores: PublicStore[] }> {
  let q = publicClient()
    .from('stores')
    .select('name, slug, wallet_address, products(count)')
    .order('created_at', { ascending: false })
    .limit(MAX_RESULTS);

  const term = cleanTerm(query ?? '');
  if (term.length >= 2) q = q.ilike('name', `%${term}%`);

  const { data, error } = await q;
  if (error) throw error;

  return {
    stores: data.map((s) => ({
      name: sanitizeCatalogText(s.name),
      url: storeUrl(s.slug),
      productCount: s.products[0]?.count ?? 0,
      acceptsPayments: Boolean(s.wallet_address),
    })),
  };
}

export async function getPublicStoreCatalog(slug: string) {
  if (!isValidSlug(slug)) return { found: false as const };
  const supabase = publicClient();
  const { data: store, error } = await supabase
    .from('stores')
    .select('id, name, slug, wallet_address')
    .eq('slug', slug)
    .maybeSingle();
  if (error) throw error;
  if (!store) return { found: false as const };

  const { data: products, error: productsError } = await supabase
    .from('products')
    .select('name, description, price_usdc, stock')
    .eq('store_id', store.id)
    .order('created_at', { ascending: true })
    .limit(MAX_CATALOG);
  if (productsError) throw productsError;

  return {
    found: true as const,
    store: { name: sanitizeCatalogText(store.name), url: storeUrl(store.slug), acceptsPayments: Boolean(store.wallet_address) },
    products: products.map((p) => ({
      name: sanitizeCatalogText(p.name),
      description: p.description ? sanitizeCatalogText(p.description.slice(0, 200)) : null,
      priceUsdc: fromMicroUnits(toMicroUnits(p.price_usdc)),
      inStock: p.stock > 0,
      stock: p.stock,
    })),
  };
}

/** Nombre de la tienda para el contexto de Nex, o null si no existe. */
export async function getPublicStoreName(slug: string): Promise<string | null> {
  if (!isValidSlug(slug)) return null;
  const { data, error } = await publicClient().from('stores').select('name').eq('slug', slug).maybeSingle();
  if (error) throw error;
  return data?.name ? sanitizeCatalogText(data.name) : null;
}
