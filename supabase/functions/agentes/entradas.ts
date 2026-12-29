// Entradas públicas (webhooks y baja). Cada agente agrega las suyas.
export const ENTRADAS: Record<string, (req: Request) => Promise<Response>> = {};
/** Otros campos del aviso de WhatsApp que no son mensajes (las llamadas). Cada agente agrega el suyo. */
// deno-lint-ignore no-explicit-any
export const CAMPOS_WHATSAPP: ((aviso: any) => Promise<unknown>)[] = [];
