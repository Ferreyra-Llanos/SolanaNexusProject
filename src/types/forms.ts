/** Estado que devuelven las Server Actions a los formularios (useActionState). */
export interface ActionState {
  error?: string;
  success?: string;
}

export const initialActionState: ActionState = {};
