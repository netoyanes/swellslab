// Los agentes y sus pasos. Cada paso recibe el contexto de la corrida y el cuerpo de la llamada.
import type { J } from "./_shared/bd.ts";
import type { Ctx } from "./_shared/contexto.ts";

export type Paso = (ctx: Ctx, cuerpo: J) => Promise<Record<string, unknown> | "nada">;
export interface Agente { pasos: Record<string, Paso>; porDefecto: string }
export const AGENTES: Record<string, Agente> = {};
export const registrar = (nombre: string, a: Agente) => { AGENTES[nombre] = a; };
