import 'server-only';

import { google } from '@ai-sdk/google';
import { openai } from '@ai-sdk/openai';

/**
 * Modelo del asistente según AI_PROVIDER (google | openai) y AI_MODEL (opcional).
 * Los proveedores leen sus claves de GOOGLE_GENERATIVE_AI_API_KEY / OPENAI_API_KEY.
 */
const DEFAULT_MODELS = {
  google: 'gemini-3.5-flash',
  openai: 'gpt-5.4-mini',
} as const;

export function getChatModel() {
  const provider = (process.env.AI_PROVIDER ?? 'google').toLowerCase();
  const modelId = process.env.AI_MODEL?.trim();

  if (provider === 'openai') {
    if (!process.env.OPENAI_API_KEY) throw new Error('Falta OPENAI_API_KEY en .env.local');
    return openai(modelId || DEFAULT_MODELS.openai);
  }
  if (provider === 'google') {
    if (!process.env.GOOGLE_GENERATIVE_AI_API_KEY) throw new Error('Falta GOOGLE_GENERATIVE_AI_API_KEY en .env.local');
    return google(modelId || DEFAULT_MODELS.google);
  }
  throw new Error(`AI_PROVIDER desconocido: ${provider} (usa "google" u "openai")`);
}
