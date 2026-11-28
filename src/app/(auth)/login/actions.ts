'use server';

import { redirect } from 'next/navigation';
import { z } from 'zod';

import { createClient } from '@/lib/supabase/server';
import type { ActionState } from '@/types/forms';

const credentialsSchema = z.object({
  email: z.email('Email inválido'),
  password: z.string().min(8, 'La contraseña debe tener al menos 8 caracteres'),
});

function readCredentials(formData: FormData) {
  return credentialsSchema.safeParse({
    email: String(formData.get('email') ?? '').trim(),
    password: String(formData.get('password') ?? ''),
  });
}

export async function signIn(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = readCredentials(formData);
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) {
    return {
      error:
        error.code === 'email_not_confirmed'
          ? 'Confirma tu email antes de ingresar (revisa tu bandeja de entrada).'
          : 'Email o contraseña incorrectos',
    };
  }
  redirect('/productos');
}

export async function signUp(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = readCredentials(formData);
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000';
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    ...parsed.data,
    options: { emailRedirectTo: `${appUrl}/auth/callback` },
  });
  if (error) return { error: error.message };

  // Si el proyecto exige confirmar el email, no hay sesión todavía.
  if (!data.session) {
    return { success: 'Te enviamos un email para confirmar tu cuenta. Después podrás ingresar.' };
  }
  redirect('/onboarding');
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect('/login');
}
