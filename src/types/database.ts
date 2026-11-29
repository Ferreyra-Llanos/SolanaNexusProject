/**
 * Tipos de la base de datos, escritos a mano para que coincidan con
 * `supabase/schema.sql` en el formato de `supabase gen types typescript`.
 * Cuando el proyecto esté enlazado se pueden regenerar con:
 *   npx supabase gen types typescript --project-id <ref> > src/types/database.ts
 * (y volver a añadir los tipos de dominio del final).
 */

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type OrderStatus = 'PENDING' | 'PAID' | 'FAILED';

/**
 * Snapshot de cada línea guardado en `orders.items`. Los precios son strings
 * decimales (6 decimales, como USDC) para no perder precisión con floats.
 */
export interface OrderItem {
  product_id: string;
  name: string;
  unit_price_usdc: string;
  quantity: number;
}

type OrderRow = {
  id: string;
  store_id: string;
  items: OrderItem[];
  total_usdc: number;
  status: OrderStatus;
  reference_key: string;
  recipient_address: string;
  order_hash: string;
  tx_signature: string | null;
  /** Cliente anónimo (HMAC por tienda). Ver src/lib/customer-ref.ts. */
  customer_ref: string | null;
  /** Recibo on-chain (programa emprendechain_receipts): PDA y transacción. */
  receipt_address: string | null;
  receipt_signature: string | null;
  expires_at: string | null;
  stock_reserved: boolean;
  created_at: string;
  paid_at: string | null;
};

export type Database = {
  public: {
    Tables: {
      stores: {
        Row: {
          id: string;
          owner_id: string;
          name: string;
          slug: string;
          description: string | null;
          wallet_address: string | null;
          cover_image_url: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          owner_id: string;
          name: string;
          slug: string;
          description?: string | null;
          wallet_address?: string | null;
          cover_image_url?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          owner_id?: string;
          name?: string;
          slug?: string;
          description?: string | null;
          wallet_address?: string | null;
          cover_image_url?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      products: {
        Row: {
          id: string;
          store_id: string;
          name: string;
          description: string | null;
          price_usdc: number;
          stock: number;
          image_url: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          store_id: string;
          name: string;
          description?: string | null;
          price_usdc: number;
          stock?: number;
          image_url?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          store_id?: string;
          name?: string;
          description?: string | null;
          price_usdc?: number;
          stock?: number;
          image_url?: string | null;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'products_store_id_fkey';
            columns: ['store_id'];
            isOneToOne: false;
            referencedRelation: 'stores';
            referencedColumns: ['id'];
          },
        ];
      };
      orders: {
        Row: OrderRow;
        Insert: {
          id?: string;
          store_id: string;
          items: OrderItem[];
          total_usdc: number;
          status?: OrderStatus;
          reference_key: string;
          recipient_address: string;
          order_hash: string;
          tx_signature?: string | null;
          customer_ref?: string | null;
          receipt_address?: string | null;
          receipt_signature?: string | null;
          expires_at?: string | null;
          stock_reserved?: boolean;
          created_at?: string;
          paid_at?: string | null;
        };
        Update: {
          id?: string;
          store_id?: string;
          items?: OrderItem[];
          total_usdc?: number;
          status?: OrderStatus;
          reference_key?: string;
          recipient_address?: string;
          order_hash?: string;
          tx_signature?: string | null;
          customer_ref?: string | null;
          receipt_address?: string | null;
          receipt_signature?: string | null;
          expires_at?: string | null;
          stock_reserved?: boolean;
          created_at?: string;
          paid_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'orders_store_id_fkey';
            columns: ['store_id'];
            isOneToOne: false;
            referencedRelation: 'stores';
            referencedColumns: ['id'];
          },
        ];
      };
    };
    Views: { [_ in never]: never };
    Functions: {
      mark_order_paid: {
        Args: { p_order_id: string; p_tx_signature: string; p_customer_ref?: string | null };
        Returns: OrderRow[];
      };
      create_checkout_order: {
        Args: {
          p_order_id: string;
          p_store_id: string;
          p_items: Json;
          p_total_usdc: number;
          p_reference_key: string;
          p_recipient_address: string;
          p_order_hash: string;
          p_expires_in_seconds?: number;
        };
        Returns: OrderRow[];
      };
      expire_pending_orders: { Args: { p_order_id?: string | null }; Returns: number };
      consume_rate_limit: {
        Args: { p_bucket: string; p_key_hash: string; p_limit: number; p_window_seconds: number };
        Returns: { allowed: boolean; retry_after_sec: number }[];
      };
    };
    Enums: { [_ in never]: never };
    CompositeTypes: { [_ in never]: never };
  };
};

type PublicTables = Database['public']['Tables'];

export type Tables<T extends keyof PublicTables> = PublicTables[T]['Row'];
export type TablesInsert<T extends keyof PublicTables> = PublicTables[T]['Insert'];
export type TablesUpdate<T extends keyof PublicTables> = PublicTables[T]['Update'];

export type Store = Tables<'stores'>;
export type Product = Tables<'products'>;
export type Order = Tables<'orders'>;
