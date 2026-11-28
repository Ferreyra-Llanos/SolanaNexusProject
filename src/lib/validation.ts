import { z } from 'zod';

import { isValidSolanaAddress, toMicroUnits } from '@/lib/solana';

/** Validaciones de formularios del dashboard (coinciden con los CHECK de schema.sql). */

export const walletSchema = z
  .string()
  .trim()
  .refine(isValidSolanaAddress, 'Dirección Solana inválida (base58, 32-44 caracteres)');

export const storeSchema = z.object({
  name: z.string().trim().min(1, 'El nombre es obligatorio').max(120),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .min(3, 'Mínimo 3 caracteres')
    .max(60)
    .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'Solo minúsculas, números y guiones (ej.: mi-tienda)'),
  wallet_address: z.union([z.literal(''), walletSchema]).transform((v) => v || null),
});

export const storeCoverSchema = z
  .union([
    z.literal(''),
    z.url({ protocol: /^https?$/, error: 'La imagen debe usar una URL pública http:// o https://' }),
  ])
  .transform((value) => value || null);

export const storeDescriptionSchema = z
  .string()
  .trim()
  .max(180, 'La descripción puede tener hasta 180 caracteres')
  .transform((value) => value || null);

export const productSchema = z.object({
  name: z.string().trim().min(1, 'El nombre es obligatorio').max(160),
  description: z
    .string()
    .trim()
    .max(2000)
    .transform((v) => v || null),
  price_usdc: z
    .string()
    .trim()
    .refine((v) => {
      try {
        return toMicroUnits(v) > 0n;
      } catch {
        return false;
      }
    }, 'Precio inválido (mayor que 0, hasta 6 decimales, usa punto: 12.50)')
    .transform(Number),
  stock: z.coerce.number().int('El stock debe ser un número entero').min(0, 'El stock no puede ser negativo'),
  image_url: z.union([z.literal(''), z.url({ protocol: /^https?$/, error: 'URL de imagen inválida (debe empezar con http:// o https://)' })]).transform((v) => v || null),
});

/** FormData -> objeto plano de strings (solo los campos pedidos). */
export function formFields<K extends string>(formData: FormData, keys: readonly K[]): Record<K, string> {
  return Object.fromEntries(keys.map((k) => [k, String(formData.get(k) ?? '')])) as Record<K, string>;
}

export function firstIssue(error: z.ZodError): string {
  return error.issues[0]?.message ?? 'Datos inválidos';
}
