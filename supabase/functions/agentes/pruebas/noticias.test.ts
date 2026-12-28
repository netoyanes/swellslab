import { assert, cuentaNueva, decidir, enCola, igual, prueba, simular, sinError, sql } from "./ayuda.ts";
import { editor, fuentesValidas, semanaSiguiente } from "../agentes/noticias.ts";

prueba("noticias: solo entra con fuente primaria o dos fuentes independientes, y con ligas que salieron en la búsqueda", () => {
  const h = [{ url: "https://org.ejemplo.test/comunicado?utm_source=x", titulo: "" }, { url: "https://diario.com.mx/nota/", titulo: "" }, { url: "https://blog.diario.com.mx/otra", titulo: "" }];
  const f = (url: string, primaria = false) => ({ url, medio: "m", primaria });
  assert(fuentesValidas([f("https://org.ejemplo.test/comunicado", true)], h), "una primaria basta");
  igual(fuentesValidas([f("https://diario.com.mx/nota")], h), null, "una sola secundaria no entra:");
  igual(fuentesValidas([f("https://diario.com.mx/nota"), f("https://blog.diario.com.mx/otra")], h), null, "dos del mismo editor no son independientes:");
  assert(fuentesValidas([f("https://diario.com.mx/nota"), f("https://org.ejemplo.test/comunicado")], h), "dos independientes sí");
  igual(fuentesValidas([f("https://inventada.test/x", true)], h), null, "una liga que no salió en la búsqueda no cuenta:");
  igual([editor("https://www.gob.mx/semarnat/x"), editor("https://blog.diario.com.mx/y")], ["gob.mx", "diario.com.mx"]);
  igual(semanaSiguiente(new Date("2026-12-27T03:00:00Z")), "2026-S53");
  return Promise.resolve();
});

prueba("noticias: la corrida simulada termina sin error y deja el lote semanal en la cola", async () => {
  const c = await cuentaNueva("noticias");
  sinError(await simular("noticias", c));
  const cola = await enCola(c, "noticias");
  igual(cola.length, 2);
  assert(cola.every((a) => a.tipo === "noticia" && a.lote === cola[0].lote && a.contenido.editable.mi_lectura === "" && a.contenido.ligas.length >= 1), "lote, fuentes y «mi lectura» vacía");
  const n = await sql`select laminas, significado, fuentes from crm.noticias where cuenta_id = ${c.id}`;
  assert(n.every((x) => x.laminas.length === 5 && /Fuente: /.test(x.laminas[4]) && x.significado.includes("México")), "cinco láminas, cierre con fuente y respuesta para México");
  sinError(await simular("noticias", c));
  igual((await enCola(c, "noticias")).length, 2, "dos por semana, no más:");
  igual(await decidir(c, cola[0].id, "aprobar", { mi_lectura: "Yo empezaría por contestar mensajes." }), { ok: true });
  igual(await decidir(c, cola[1].id, "descartar"), { ok: true });
  sinError(await simular("noticias", c, { paso: "ejecutar" }));
  igual((await sql`select estado, mi_lectura from crm.noticias where cuenta_id = ${c.id} order by estado`).map((x) => [x.estado, x.mi_lectura]), [["aprobada", "Yo empezaría por contestar mensajes."], ["descartada", ""]]);
});
