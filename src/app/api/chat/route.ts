import {
  convertToModelMessages,
  createUIMessageStreamResponse,
  isStepCount,
  streamText,
  toUIMessageStream,
  tool,
  validateUIMessages,
  type InferUITools,
  type UIMessage,
} from 'ai';
import { z } from 'zod';

import { jsonError } from '@/lib/api';
import { getChatModel } from '@/lib/ai';
import { getLowStockProducts, getSalesSummary, getTopProducts, PERIODS, type Period } from '@/lib/analytics';
import { getOwnerStore, type AppSupabaseClient } from '@/lib/auth';
import { getPaymentCurrency } from '@/lib/solana';
import { createClient } from '@/lib/supabase/server';

export const maxDuration = 60;

const MAX_MESSAGES = 40;

const periodSchema = z
  .enum(PERIODS)
  .describe('Período: today (hoy), 7d, 30d, 90d o all (desde el inicio). Si el usuario no lo indica, usa 30d.');

/**
 * Herramientas ligadas a la tienda del usuario autenticado. El modelo no elige
 * el storeId: queda fijado en el servidor, y además RLS filtra por dueño.
 */
function buildTools(supabase: AppSupabaseClient, storeId: string) {
  return {
    getSalesSummary: tool({
      description:
        'Resumen de ventas PAGADAS de la tienda en un período: ingresos totales, cantidad de ventas, ticket promedio y unidades vendidas.',
      inputSchema: z.object({ period: periodSchema }),
      execute: ({ period }: { period: Period }) => getSalesSummary(supabase, storeId, period),
    }),
    getTopProducts: tool({
      description: 'Productos más vendidos (por unidades) en un período, con ingresos por producto.',
      inputSchema: z.object({
        period: periodSchema,
        limit: z.int().min(1).max(20).default(5).describe('Cuántos productos devolver'),
      }),
      execute: ({ period, limit }: { period: Period; limit: number }) =>
        getTopProducts(supabase, storeId, period, limit),
    }),
    getLowStockProducts: tool({
      description: 'Productos con stock igual o menor al umbral (alertas de inventario). Stock 0 = agotado.',
      inputSchema: z.object({
        threshold: z.int().min(0).max(1000).default(5).describe('Umbral de stock'),
      }),
      execute: ({ threshold }: { threshold: number }) => getLowStockProducts(supabase, storeId, threshold),
    }),
  };
}

export type AssistantTools = InferUITools<ReturnType<typeof buildTools>>;
export type AssistantUIMessage = UIMessage<unknown, never, AssistantTools>;

/** POST /api/chat — asistente del dashboard (solo dueños autenticados). */
export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return jsonError(401, 'UNAUTHORIZED', 'Inicia sesión para usar el asistente');

  const store = await getOwnerStore(supabase, auth.user.id);
  if (!store) return jsonError(403, 'NO_STORE', 'Primero crea tu tienda');

  let messages: UIMessage[];
  try {
    const body = (await request.json()) as { messages?: unknown };
    messages = await validateUIMessages({ messages: body.messages });
  } catch {
    return jsonError(400, 'INVALID_BODY', 'Mensajes inválidos');
  }

  const tools = buildTools(supabase, store.id);

  let model;
  try {
    model = getChatModel();
  } catch (error) {
    console.error('[chat]', error);
    return jsonError(503, 'AI_NOT_CONFIGURED', 'El asistente no está configurado (falta la clave del proveedor de IA)');
  }

  const today = new Date().toISOString().slice(0, 10);
  const result = streamText({
    model,
    instructions: [
      `Eres el asistente de ventas de "${store.name}", una tienda en EMPRENDECHAIN que cobra en ${getPaymentCurrency()} con Solana Pay (Devnet).`,
      `Fecha actual (UTC): ${today}.`,
      'Responde en español, de forma breve y práctica.',
      'REGLA PRINCIPAL: nunca inventes cifras. Cualquier dato de ventas, ingresos, productos o stock debe salir de una herramienta.',
      'Si una herramienta devuelve cero ventas o una lista vacía, dilo tal cual. Si la pregunta no se puede responder con las herramientas, explica qué datos sí puedes consultar.',
      'Los montos vienen como texto con 6 decimales; muéstralos con 2 decimales y la moneda.',
      'Puedes dar recomendaciones (reponer stock, promocionar productos), pero sepáralas claramente de los datos.',
    ].join('\n'),
    messages: await convertToModelMessages(messages.slice(-MAX_MESSAGES)),
    tools,
    stopWhen: isStepCount(5),
  });

  return createUIMessageStreamResponse({
    stream: toUIMessageStream({
      stream: result.stream,
      tools,
      onError: (error) => {
        console.error('[chat]', error);
        return 'Hubo un error al consultar el asistente. Intenta de nuevo.';
      },
    }),
  });
}
