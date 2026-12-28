// Lectura de los tokens de marca desde la página «01 Sistema» de Figma (solo lectura), con el token del canal de Figma que ya existe.
// Convención: capas llamadas «color/<nombre>» (su relleno), «tamano/<nombre>» (texto: su tamaño) y «espacio/<nombre>» (su ancho).
import { sql } from "../_shared/bd.ts";
import { adaptador, type Ctx } from "../_shared/contexto.ts";
import { env } from "../_shared/entorno.ts";

export interface TokensLeidos { color: Record<string, string>; tamano: Record<string, number>; espacio: Record<string, number>; familias: string[] }
export interface FigmaTokens { simulado?: boolean; leer(): Promise<TokensLeidos | null> }
const hex = (c: { r: number; g: number; b: number }) => "#" + [c.r, c.g, c.b].map((v) => Math.round(v * 255).toString(16).padStart(2, "0")).join("").toUpperCase();
// deno-lint-ignore no-explicit-any
export function extraer(pagina: any): TokensLeidos {
  const t: TokensLeidos = { color: {}, tamano: {}, espacio: {}, familias: [] };
  // deno-lint-ignore no-explicit-any
  const ver = (n: any) => {
    const m = String(n.name ?? "").trim().toLowerCase().match(/^(color|tamano|tamaño|espacio)\s*\/\s*([a-z0-9_ -]+)$/);
    if (m) {
      const clave = m[2].trim().replace(/[ -]+/g, "_");
      if (m[1] === "color" && n.fills?.[0]?.type === "SOLID") t.color[clave] = hex(n.fills[0].color);
      else if (m[1].startsWith("tama") && n.style?.fontSize) { t.tamano[clave] = Math.round(n.style.fontSize); if (n.style.fontFamily && !t.familias.includes(n.style.fontFamily)) t.familias.push(n.style.fontFamily); }
      else if (m[1] === "espacio" && n.absoluteBoundingBox?.width) t.espacio[clave] = Math.round(n.absoluteBoundingBox.width);
    }
    for (const h of n.children ?? []) ver(h);
  };
  ver(pagina);
  return t;
}

export async function figmaTokens(ctx: Ctx): Promise<FigmaTokens> {
  const [canal] = ctx.simulado ? [] : await sql`select id, id_externo from crm.canales where cuenta_id = ${ctx.cuenta.id} and tipo = 'figma' and estado in ('activo', 'error') and secreto_id is not null limit 1`;
  return adaptador<FigmaTokens>(ctx, "figma_tokens", () => canal ? {
    async leer() {
      const token = (await sql`select privado.leer_acceso(${canal.id}) as t`)[0].t as string | null;
      if (!token) return null;
      const r = await fetch(`${env("FIGMA_API_URL", "https://api.figma.com")}/v1/files/${canal.id_externo}?depth=5`, { headers: { "X-Figma-Token": token }, signal: AbortSignal.timeout(60_000) });
      if (!r.ok) throw new Error(`Figma respondió ${r.status}`);
      // deno-lint-ignore no-explicit-any
      const pagina = ((await r.json()).document?.children ?? []).find((p: any) => /^01\s*sistema$/i.test(String(p.name).trim()));
      return pagina ? extraer(pagina) : null;
    },
  } : null, () => ({ simulado: true, leer: () => Promise.resolve(null) }));
}
