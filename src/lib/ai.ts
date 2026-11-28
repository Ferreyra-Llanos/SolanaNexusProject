import 'server-only';

import { google } from '@ai-sdk/google';
import { groq } from '@ai-sdk/groq';
import { openai } from '@ai-sdk/openai';

/**
 * Modelo de Nex según AI_PROVIDER (groq | google | openai) y AI_MODEL (opcional).
 * Los proveedores leen sus claves de GROQ_API_KEY / GOOGLE_GENERATIVE_AI_API_KEY / OPENAI_API_KEY.
 *
 * Por defecto se usa Groq: tiene plan gratuito y permite activar "Zero Data Retention"
 * (no guarda las consultas). El plan gratuito de Gemini, en cambio, puede usar los
 * datos para mejorar los productos de Google.
 */
const DEFAULT_MODELS = {
  groq: 'openai/gpt-oss-120b',
  google: 'gemini-3.5-flash',
  openai: 'gpt-5.4-mini',
} as const;

/**
 * Opciones para que el modelo piense menos y responda más rápido. Cada proveedor
 * solo lee su propia clave, así que es seguro pasarlo aunque se use otro.
 */
export const FAST_REASONING = { groq: { reasoningEffort: 'low' } } as const;

export function getChatModel() {
  const provider = (process.env.AI_PROVIDER ?? 'groq').toLowerCase();
  const modelId = process.env.AI_MODEL?.trim();

  if (provider === 'groq') {
    if (!process.env.GROQ_API_KEY) throw new Error('Falta GROQ_API_KEY en .env.local');
    return groq(modelId || DEFAULT_MODELS.groq);
  }
  if (provider === 'google') {
    if (!process.env.GOOGLE_GENERATIVE_AI_API_KEY) throw new Error('Falta GOOGLE_GENERATIVE_AI_API_KEY en .env.local');
    return google(modelId || DEFAULT_MODELS.google);
  }
  if (provider === 'openai') {
    if (!process.env.OPENAI_API_KEY) throw new Error('Falta OPENAI_API_KEY en .env.local');
    return openai(modelId || DEFAULT_MODELS.openai);
  }
  throw new Error(`AI_PROVIDER desconocido: ${provider} (usa "groq", "google" u "openai")`);
}
