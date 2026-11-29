'use client';

import { LoaderCircle } from 'lucide-react';
import { useActionState, useState } from 'react';

import { useT } from '@/lib/i18n/client';
import { initialActionState } from '@/types/forms';

import { signIn, signUp } from './actions';

export function LoginForm() {
  const t = useT();
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [signInState, signInAction, signInPending] = useActionState(signIn, initialActionState);
  const [signUpState, signUpAction, signUpPending] = useActionState(signUp, initialActionState);

  const isSignIn = mode === 'signin';
  const state = isSignIn ? signInState : signUpState;
  const pending = isSignIn ? signInPending : signUpPending;

  return (
    <form action={isSignIn ? signInAction : signUpAction} className="space-y-4">
      <div>
        <label htmlFor="email" className="block text-sm font-medium">
          Email
        </label>
        <input
          id="email"
          name="email"
          type="email"
          required
          autoComplete="email"
          className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-[#211541] placeholder:text-zinc-500 dark:border-zinc-700 dark:bg-zinc-800 dark:text-white dark:placeholder:text-zinc-300"
        />
      </div>
      <div>
        <label htmlFor="password" className="block text-sm font-medium">
          {t('auth.password')}
        </label>
        <input
          id="password"
          name="password"
          type="password"
          required
          minLength={8}
          autoComplete={isSignIn ? 'current-password' : 'new-password'}
          className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-[#211541] placeholder:text-zinc-500 dark:border-zinc-700 dark:bg-zinc-800 dark:text-white dark:placeholder:text-zinc-300"
        />
      </div>

      {state.error && (
        <p role="alert" className="text-sm text-red-600">
          {state.error}
        </p>
      )}
      {state.success && <p className="text-sm text-emerald-600">{state.success}</p>}

      <button
        type="submit"
        disabled={pending}
        className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-violet-600 px-4 py-2.5 font-medium text-white hover:bg-violet-700 disabled:opacity-50"
      >
        {pending && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
        {isSignIn ? t('auth.signIn') : t('auth.signUp')}
      </button>

      <p className="text-center text-sm text-zinc-600 dark:text-zinc-400">
        {isSignIn ? t('auth.noAccount') : t('auth.haveAccount')}{' '}
        <button
          type="button"
          onClick={() => setMode(isSignIn ? 'signup' : 'signin')}
          className="font-medium text-violet-600 hover:underline"
        >
          {isSignIn ? t('auth.toSignUp') : t('auth.toSignIn')}
        </button>
      </p>
    </form>
  );
}
