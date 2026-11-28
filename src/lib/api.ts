import 'server-only';

import { z } from 'zod';

/** Error con código HTTP y código legible por el frontend. */
export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export function jsonError(status: number, code: string, message: string) {
  return Response.json({ error: { code, message } }, { status });
}

/** Lee y valida el body JSON. Lanza ApiError 400 si no cumple el schema. */
export async function parseJsonBody<T extends z.ZodType>(request: Request, schema: T): Promise<z.infer<T>> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    throw new ApiError(400, 'INVALID_JSON', 'El body debe ser JSON válido');
  }
  const result = schema.safeParse(body);
  if (!result.success) {
    throw new ApiError(400, 'INVALID_BODY', z.prettifyError(result.error));
  }
  return result.data;
}

/** Convierte cualquier error en una respuesta JSON; no filtra detalles internos. */
export function handleApiError(error: unknown, context: string) {
  if (error instanceof ApiError) return jsonError(error.status, error.code, error.message);
  console.error(`[${context}]`, error);
  return jsonError(500, 'INTERNAL_ERROR', 'Error interno del servidor');
}
