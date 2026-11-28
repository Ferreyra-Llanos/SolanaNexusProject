'use client';

import { createClient } from '@/lib/supabase/client';
import { STORE_IMAGE_MAX_BYTES, STORE_MEDIA_BUCKET } from '@/lib/store-media';

export { STORE_IMAGE_ACCEPT } from '@/lib/store-media';

const EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

export function validateStoreImage(file: File): string | null {
  if (!EXTENSIONS[file.type]) return 'Elige una imagen JPG, PNG o WebP.';
  if (file.size > STORE_IMAGE_MAX_BYTES) return 'La imagen debe pesar 5 MB o menos.';
  if (file.size === 0) return 'El archivo está vacío.';
  return null;
}

export async function uploadStoreImage(
  storeId: string,
  area: 'cover' | 'products',
  file: File,
): Promise<{ url: string } | { error: string }> {
  const validationError = validateStoreImage(file);
  if (validationError) return { error: validationError };

  const path = `${storeId}/${area}/${crypto.randomUUID()}.${EXTENSIONS[file.type]}`;
  const supabase = createClient();
  const { error } = await supabase.storage.from(STORE_MEDIA_BUCKET).upload(path, file, {
    cacheControl: '31536000',
    contentType: file.type,
    upsert: false,
  });
  if (error) return { error: 'No se pudo subir la imagen. Intenta de nuevo.' };

  const { data } = supabase.storage.from(STORE_MEDIA_BUCKET).getPublicUrl(path);
  return { url: data.publicUrl };
}
