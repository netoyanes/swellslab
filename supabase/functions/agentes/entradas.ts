// Entradas públicas (webhooks y baja). Cada agente agrega las suyas.
export const ENTRADAS: Record<string, (req: Request) => Promise<Response>> = {};
