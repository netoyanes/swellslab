import { assert, cuentaNueva, decidir, enCola, igual, prueba, simular, sinError, sql } from "./ayuda.ts";
import { enviadosSimulados } from "../adaptadores/aviso.ts";

prueba("jefe: la corrida simulada termina sin error y deja resumen y tablero", async () => {
  const c = await cuentaNueva("jefe");
  sinError(await simular("jefe", c, { paso: "resumen", semanal: true }));
  const r = await sql`select tipo, texto from crm.resumenes where cuenta_id = ${c.id} order by tipo`;
  igual(r.map((x) => x.tipo), ["diario", "semanal"]);
  assert(r[1].texto.includes("Mensualidades activas: 0"), "el tablero trae sus renglones");
  igual(enviadosSimulados.length, 0, "en simulado no se avisa por correo:");
});

prueba("jefe: el día 30 de un cliente deja informe y referido en la cola", async () => {
  const c = await cuentaNueva("jefe");
  await sql`insert into crm.proyectos (cuenta_id, nombre, bundle, estado, inicio_en) values (${c.id}, 'Mariscos El Faro', 'zarpe', 'operando', current_date - 31)`;
  sinError(await simular("jefe", c, { paso: "vigilar" }));
  const cola = await enCola(c, "jefe");
  igual(cola.map((a) => a.tipo).sort(), ["referido", "reporte"]);
  assert(cola.every((a) => a.modo === "simulado" && a.estado === "pendiente"));
  sinError(await simular("jefe", c, { paso: "vigilar" }));
  igual((await enCola(c, "jefe")).length, 2, "no se duplica:");
  igual(await decidir(c, cola[0].id), { ok: true });
  sinError(await simular("jefe", c, { paso: "ejecutar" }));
  assert((await enCola(c, "jefe")).find((a) => a.id === cola[0].id)!.ejecutada_en, "queda atendida");
});

prueba("jefe: una alarma nueva se registra una sola vez mientras no se atienda", async () => {
  const c = await cuentaNueva("jefe");
  await sql`select privado.alarmar(${c.id}, 'queja_spam', 'correo', 'Queja de spam', '{"texto": "prueba"}')`;
  await sql`select privado.alarmar(${c.id}, 'queja_spam', 'correo', 'Queja de spam', '{}')`;
  igual((await sql`select count(*)::int as n from crm.alarmas where cuenta_id = ${c.id}`)[0].n, 1);
  igual((await sql`select count(*)::int as n from public.notifications where user_id = ${c.usuario} and type = 'alarma'`)[0].n, 1);
  sinError(await simular("jefe", c, { paso: "alarmas" }));
  assert((await sql`select avisada_en from crm.alarmas where cuenta_id = ${c.id}`)[0].avisada_en);
});
