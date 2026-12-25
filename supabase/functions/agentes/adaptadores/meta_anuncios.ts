// Meta Marketing API, solo sobre la cuenta publicitaria propia (META_ADS_CUENTA). Lee gasto y conversaciones; escribe únicamente
// dos cosas, y solo con permiso: pausar un anuncio y cambiar el presupuesto diario de un conjunto que ya existe.
// No hay ninguna función para crear campañas, conjuntos ni anuncios.
import { adaptador, type Ctx, ErrorRestriccion, exigir, type Permiso, secretoDeCuenta } from "../_shared/contexto.ts";
import { env } from "../_shared/entorno.ts";

export interface Anuncio { id: string; nombre: string; conjunto_id: string; conjunto: string; campana_id: string; activo: boolean; gasto_ayer: number; conversaciones_ayer: number; gasto_7d: number; conversaciones_7d: number }
export interface Conjunto { id: string; nombre: string; activo: boolean; presupuesto_diario: number }
export interface Lectura { moneda: string; gasto_mes: number; conversaciones_mes: number; anuncios: Anuncio[]; conjuntos: Conjunto[] }
export interface MetaAnuncios { simulado?: boolean; leer(): Promise<Lectura>; pausar(permiso: Permiso | null, anuncio: string): Promise<void>; presupuesto(permiso: Permiso | null, conjunto: string, pesosDiarios: number): Promise<void> }
export const escritoSimulado: string[] = [];

/** Datos de ejemplo: ya se pasó el punto de revisión y la conversación sale cara. Sirven para ver las propuestas sin credenciales. */
export const LECTURA_SIMULADA: Lectura = {
  moneda: "MXN", gasto_mes: 1120, conversaciones_mes: 5,
  anuncios: [
    { id: "9001", nombre: "ig-zarpe · lámina 1", conjunto_id: "8001", conjunto: "Instagram · Mazatlán", campana_id: "7001", activo: true, gasto_ayer: 62, conversaciones_ayer: 1, gasto_7d: 420, conversaciones_7d: 3 },
    { id: "9002", nombre: "fb-zarpe · lámina 1", conjunto_id: "8002", conjunto: "Facebook · Mazatlán", campana_id: "7001", activo: true, gasto_ayer: 58, conversaciones_ayer: 0, gasto_7d: 380, conversaciones_7d: 0 }],
  conjuntos: [{ id: "8001", nombre: "Instagram · Mazatlán", activo: true, presupuesto_diario: 60 }, { id: "8002", nombre: "Facebook · Mazatlán", activo: true, presupuesto_diario: 60 }],
};

type F = Record<string, unknown>;
const num = (v: unknown) => Number(v ?? 0) || 0;
const esId = (s: string) => /^\d{3,}$/.test(s);   // solo el identificador de un anuncio o conjunto: nunca una ruta

export const metaAnuncios = (ctx: Ctx): MetaAnuncios => adaptador<MetaAnuncios>(ctx, "meta_anuncios", () => {
  const token = secretoDeCuenta(ctx, "META_ADS_TOKEN"), cuenta = secretoDeCuenta(ctx, "META_ADS_CUENTA").replace(/^act_/, "");
  if (!token || !/^\d+$/.test(cuenta)) return null;
  const base = `${env("META_GRAPH_URL", "https://graph.facebook.com").replace(/\/$/, "")}/${env("META_GRAPH_VERSION", "v27.0")}`;
  const accion = env("META_ADS_ACCION", "onsite_conversion.messaging_conversation_started_7d");
  const pedir = async (ruta: string, consulta: Record<string, string> = {}, datos?: F) => {
    const u = new URL(`${base}/${ruta}`);
    for (const [k, v] of Object.entries(consulta)) u.searchParams.set(k, v);
    const r = await fetch(u, { method: datos ? "POST" : "GET", headers: { authorization: `Bearer ${token}`, ...(datos ? { "content-type": "application/json" } : {}) }, body: datos ? JSON.stringify(datos) : undefined, signal: AbortSignal.timeout(25_000) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok || d.error) {
      const e = d.error ?? {}, msg = String(e.message ?? `Meta respondió ${r.status}`).slice(0, 300);
      if ([190, 368, 4, 17, 32, 613, 1487742, 2635].includes(e.code) || [401, 403, 429].includes(r.status)) throw new ErrorRestriccion("Meta Ads", msg);
      throw new Error(msg);
    }
    return d;
  };
  const conv = (fila: F) => num(((fila.actions ?? []) as F[]).find((a) => a.action_type === accion)?.value);
  const campos = "ad_id,ad_name,adset_id,adset_name,campaign_id,spend,actions";
  return {
    async leer() {
      const act = `act_${cuenta}`;
      const [info, mes, siete, ayer, conjuntos, anuncios] = await Promise.all([
        pedir(act, { fields: "currency" }),
        pedir(`${act}/insights`, { level: "account", date_preset: "this_month", fields: "spend,actions" }),
        pedir(`${act}/insights`, { level: "ad", date_preset: "last_7d", fields: campos, limit: "200" }),
        pedir(`${act}/insights`, { level: "ad", date_preset: "yesterday", fields: campos, limit: "200" }),
        pedir(`${act}/adsets`, { fields: "id,name,daily_budget,effective_status", limit: "200" }),
        pedir(`${act}/ads`, { fields: "id,effective_status", limit: "500" })]);
      const activo = new Map<string, boolean>((anuncios.data ?? []).map((a: F) => [String(a.id), a.effective_status === "ACTIVE"]));
      const deAyer = new Map<string, F>((ayer.data ?? []).map((f: F) => [String(f.ad_id), f]));
      return {
        moneda: String(info.currency ?? ""), gasto_mes: num(mes.data?.[0]?.spend), conversaciones_mes: conv(mes.data?.[0] ?? {}),
        anuncios: (siete.data ?? []).map((f: F) => ({ id: String(f.ad_id), nombre: String(f.ad_name ?? ""), conjunto_id: String(f.adset_id), conjunto: String(f.adset_name ?? ""), campana_id: String(f.campaign_id),
          activo: activo.get(String(f.ad_id)) ?? false, gasto_7d: num(f.spend), conversaciones_7d: conv(f), gasto_ayer: num(deAyer.get(String(f.ad_id))?.spend), conversaciones_ayer: conv(deAyer.get(String(f.ad_id)) ?? {}) })),
        conjuntos: (conjuntos.data ?? []).map((c: F) => ({ id: String(c.id), nombre: String(c.name ?? ""), activo: c.effective_status === "ACTIVE", presupuesto_diario: num(c.daily_budget) / 100 })),   // Meta lo da en centavos
      };
    },
    async pausar(permiso, anuncio) {
      exigir(permiso);
      if (!esId(anuncio)) throw new Error("identificador de anuncio inválido");
      await pedir(anuncio, {}, { status: "PAUSED" });
    },
    async presupuesto(permiso, conjunto, pesosDiarios) {
      exigir(permiso);
      if (!esId(conjunto) || !(pesosDiarios > 0)) throw new Error("presupuesto inválido");
      await pedir(conjunto, {}, { daily_budget: Math.round(pesosDiarios * 100) });
    },
  };
}, () => ({
  simulado: true, leer: () => Promise.resolve(structuredClone(LECTURA_SIMULADA)),
  pausar(_p, anuncio) { escritoSimulado.push("pausar " + anuncio); return Promise.resolve(); },
  presupuesto(_p, conjunto, pesos) { escritoSimulado.push(`presupuesto ${conjunto} ${pesos}`); return Promise.resolve(); },
}));
