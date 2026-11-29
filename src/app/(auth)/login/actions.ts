'use server';

import { redirect } from 'next/navigation';
import { z } from 'zod';

import { getServerT } from '@/lib/i18n/server';
import { createClient } from '@/lib/supabase/server';
import type { ActionState } from '@/types/forms';

// Los mensajes se traducen según el campo que falló (ver signIn/signUp).
const credentialsSchema = z.object({
  email: z.email(),
  password: z.string().min(8),
});

/** Errores de Supabase Auth con traducción propia (el resto se muestra tal cual). */
const AUTH_ERRORS = {
  user_already_exists: 'auth.err.exists',
  weak_password: 'auth.err.weak',
  over_email_send_rate_limit: 'auth.err.rateLimit',
} as const;

function readCredentials(formData: FormData) {
  return credentialsSchema.safeParse({
    email: String(formData.get('email') ?? '').trim(),
    password: String(formData.get('password') ?? ''),
  });
}

export async function signIn(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { t } = await getServerT();
  const parsed = readCredentials(formData);
  if (!parsed.success) return { error: t(parsed.error.issues[0].path[0] === 'email' ? 'auth.err.email' : 'auth.err.password') };

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) {
    return {
      error:
        error.code === 'email_not_confirmed' ? t('auth.err.notConfirmed') : t('auth.err.credentials'),
    };
  }
  redirect('/productos');
}

export async function signUp(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { t } = await getServerT();
  const parsed = readCredentials(formData);
  if (!parsed.success) return { error: t(parsed.error.issues[0].path[0] === 'email' ? 'auth.err.email' : 'auth.err.password') };

  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000';
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    ...parsed.data,
    options: { emailRedirectTo: `${appUrl}/auth/callback` },
  });
  if (error) {
    const key = error.code && error.code in AUTH_ERRORS ? AUTH_ERRORS[error.code as keyof typeof AUTH_ERRORS] : null;
    return { error: key ? t(key) : error.message };
  }

  // Si el proyecto exige confirmar el email, no hay sesión todavía.
  if (!data.session) {
    return { success: t('auth.checkEmail') };
  }
  redirect('/onboarding');
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect('/login');
}
