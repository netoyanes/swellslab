// Resultados de lo publicado. Lee de Meta los números de cada publicación y los seguidores de cada canal.
// Lo básico (me gusta, comentarios) sale con los permisos de siempre; alcance y guardados piden permisos de estadísticas.
// Si Meta no los entrega, se guarda lo que haya y se anota el motivo: nunca se inventa un número.
import { accesoDe, sql } from "./bd.ts";
import { env } from "./entorno.ts";
import { ErrorMeta, graph } from "./meta.ts";

type Token = string;
type Fila = { alcance: number | null; vistas: number | null; me_gusta: number | null; comentarios: number | null;
              compartidos: number | null; guardados: number | null; completo: boolean; aviso: string | null };
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? Math.round(v) : null);
// Las métricas cambian entre versiones de Meta: se pueden ajustar con un secreto, sin tocar código.
const IG = () => env("META_IG_METRICAS", "reach,saved,shares,views").split(",").map((s) => s.trim()).filter(Boolean);
const FB = () => env("META_FB_METRICAS", "post_impressions_unique").split(",").map((s) => s.trim()).filter(Boolean);

type Insights = { data?: { name: string; values?: { value: unknown }[]; total_value?: { value: unknown } }[] };
async function estadisticas(id: string, token: Token, metricas: string[]): Promise<{ v: Record<string, number | null>; aviso: string | null }> {
  if (!metricas.length) return { v: {}, aviso: null };
  try {
    const d = await graph<Insights>(`${id}/insights`, { token, consulta: { metric: metricas.join(",") } });
    return { v: Object.fromEntries((d.data ?? []).map((m) => [m.name, num(m.total_value?.value ?? m.values?.[0]?.value)])), aviso: null };
  } catch (e) {
    if (e instanceof ErrorMeta && e.acceso) throw e;
    const msg = (e as Error).message;
    return { v: {}, aviso: /permission|permiso|\(#10\)|\(#200\)/i.test(msg) ? "Falta el permiso de estadísticas en la app de Meta" : msg.slice(0, 200) };
  }
}

async function deInstagram(id: string, token: Token): Promise<Fila> {
  const b = await graph<{ like_count?: number; comments_count?: number }>(id, { token, consulta: { fields: "like_count,comments_count" } });
  const { v, aviso } = await estadisticas(id, token, IG());
  return { alcance: v.reach ?? null, vistas: v.views ?? null, me_gusta: num(b.like_count), comentarios: num(b.comments_count),
           compartidos: v.shares ?? null, guardados: v.saved ?? null, completo: v.reach != null, aviso };
}
async function deFacebook(id: string, token: Token): Promise<Fila> {
  const b = await graph<{ shares?: { count?: number }; reactions?: { summary?: { total_count?: number } }; comments?: { summary?: { total_count?: number } } }>(
    id, { token, consulta: { fields: "shares,reactions.summary(total_count).limit(0),comments.summary(total_count).limit(0)" } });
  const { v, aviso } = await estadisticas(id, token, FB());
  const alcance = v.post_impressions_unique ?? Object.values(v).find((x) => x != null) ?? null;
  return { alcance, vistas: null, me_gusta: num(b.reactions?.summary?.total_count), comentarios: num(b.comments?.summary?.total_count),
           compartidos: num(b.shares?.count ?? 0), guardados: null, completo: alcance != null, aviso };
}

/** Las recientes se leen más seguido; después de una semana, una vez al día; después de 90 días ya no. */
export async function recogerMetricas(limite = 40, cuenta?: string): Promise<{ publicaciones: number; canales: number; fallas: number }> {
  const c = cuenta ?? null;
  const pendientes = await sql`
    select u.id, u.cuenta_id, u.red, u.id_externo, k.id as canal from crm.publicaciones u
    join crm.canales k on k.cuenta_id = u.cuenta_id and k.tipo = u.red and k.estado = 'activo' and k.secreto_id is not null
    left join crm.metricas m on m.publicacion_id = u.id
    where u.estado = 'publicada' and u.id_externo is not null and u.publicada_en > now() - interval '90 days'
      and (${c}::uuid is null or u.cuenta_id = ${c}::uuid)
      and (${c}::uuid is not null or m.tomada_en is null -- a petición de una cuenta se leen de nuevo, con tope
           or m.tomada_en < now() - case when u.publicada_en > now() - interval '7 days' then interval '5 hours' else interval '23 hours' end)
    order by m.tomada_en nulls first, u.publicada_en desc limit ${limite}`;
  const tokens = new Map<string, Token | null>();
  const token = async (canal: string) => { if (!tokens.has(canal)) tokens.set(canal, await accesoDe(canal)); return tokens.get(canal)!; };
  let hechas = 0, fallas = 0;
  for (const u of pendientes) {
    const t = await token(u.canal);
    if (!t) continue;
    try {
      const f = u.red === "instagram" ? await deInstagram(u.id_externo, t) : await deFacebook(u.id_externo, t);
      await sql`insert into crm.metricas ${sql({ publicacion_id: u.id, cuenta_id: u.cuenta_id, ...f, tomada_en: new Date() })}
                on conflict (publicacion_id) do update set alcance = excluded.alcance, vistas = excluded.vistas, me_gusta = excluded.me_gusta,
                  comentarios = excluded.comentarios, compartidos = excluded.compartidos, guardados = excluded.guardados,
                  completo = excluded.completo, aviso = excluded.aviso, tomada_en = excluded.tomada_en`;
      hechas++;
    } catch (e) {
      fallas++;
      console.error("metricas:", u.red, (e as Error).message);
      if (e instanceof ErrorMeta && e.acceso) tokens.set(u.canal, null); // el acceso venció: no insistir con este canal
    }
  }

  // Seguidores: una foto por día y por canal.
  const canales = await sql`select id, cuenta_id, tipo, id_externo from crm.canales k
    where tipo in ('instagram', 'facebook') and estado = 'activo' and secreto_id is not null and (${c}::uuid is null or cuenta_id = ${c}::uuid)
      and not exists (select 1 from crm.metricas_canal where canal_id = k.id and dia = current_date)`;
  let n = 0;
  for (const k of canales) {
    const t = await token(k.id);
    if (!t) continue;
    try {
      const d = await graph<{ followers_count?: number; fan_count?: number }>(k.id_externo, { token: t,
        consulta: { fields: k.tipo === "instagram" ? "followers_count" : "followers_count,fan_count" } });
      const s = num(d.followers_count ?? d.fan_count);
      if (s == null) continue;
      await sql`insert into crm.metricas_canal (canal_id, cuenta_id, dia, seguidores) values (${k.id}, ${k.cuenta_id}, current_date, ${s})
                on conflict (canal_id, dia) do update set seguidores = excluded.seguidores`;
      n++;
    } catch (e) { fallas++; console.error("seguidores:", k.tipo, (e as Error).message); }
  }
  return { publicaciones: hechas, canales: n, fallas };
}
