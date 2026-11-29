'use client';

import type { MessageKey } from '@/lib/i18n/messages';
import { createClient } from '@/lib/supabase/client';
import { STORE_IMAGE_MAX_BYTES, STORE_MEDIA_BUCKET } from '@/lib/store-media';

export { STORE_IMAGE_ACCEPT } from '@/lib/store-media';

const EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

/** Devuelve la clave del mensaje de error (ver src/lib/i18n/messages.ts) o null si la imagen es válida. */
export function validateStoreImage(file: File): MessageKey | null {
  if (!EXTENSIONS[file.type]) return 'media.err.type';
  if (file.size > STORE_IMAGE_MAX_BYTES) return 'media.err.size';
  if (file.size === 0) return 'media.err.empty';
  return null;
}

export async function uploadStoreImage(
  storeId: string,
  area: 'cover' | 'products',
  file: File,
): Promise<{ url: string } | { error: MessageKey }> {
  const validationError = validateStoreImage(file);
  if (validationError) return { error: validationError };

  const path = `${storeId}/${area}/${crypto.randomUUID()}.${EXTENSIONS[file.type]}`;
  const supabase = createClient();
  const { error } = await supabase.storage.from(STORE_MEDIA_BUCKET).upload(path, file, {
    cacheControl: '31536000',
    contentType: file.type,
    upsert: false,
  });
  if (error) return { error: 'media.err.upload' };

  const { data } = supabase.storage.from(STORE_MEDIA_BUCKET).getPublicUrl(path);
  return { url: data.publicUrl };
}
