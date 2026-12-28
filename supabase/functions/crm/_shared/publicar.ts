// Publicador: manda a Instagram y Facebook solo lo que tiene una aprobación, y lo registra.
import { accesoDe, avisar, sql } from "./bd.ts";
import { ligaFirmada } from "./almacen.ts";
import { ErrorMeta, publicarFacebook, publicarInstagram } from "./meta.ts";

export async function publicarPendientes(limite = 5): Promise<number> {
  // Si una corrida murió a medias no se sabe si salió: no se reintenta sola, para no publicar dos veces.
  const dudosas = await sql`update crm.publicaciones set estado = 'error', error = 'No se supo si se publicó. Revisa la red antes de reintentar.'
                            where estado = 'publicando' and tomada_en < now() - interval '10 minutes' returning cuenta_id`;
  for (const d of dudosas) await avisar(d.cuenta_id, "publicacion_error", "Una publicación quedó en duda", "Revisa la red antes de reintentar", "/studio/crm/publicar");

  let n = 0;
  for (let i = 0; i < limite; i++) {
    const [u] = await sql`
      update crm.publicaciones set estado = 'publicando', intentos = intentos + 1, tomada_en = now()
      where id = (select u.id from crm.publicaciones u join crm.aprobaciones a on a.id = u.aprobacion_id and a.estado = 'aprobada'
                  where u.estado = 'programada' and u.programada_para <= now() order by u.programada_para limit 1 for update of u skip locked)
      returning id, cuenta_id, pieza_id, canal_id, red, texto, intentos`;
    if (!u) break;
    const [p] = await sql`select ruta, tema, nombre from crm.piezas where id = ${u.pieza_id}`;
    try {
      const [canal] = await sql`select id, tipo, id_externo, estado from crm.canales
                                where cuenta_id = ${u.cuenta_id} and tipo = ${u.red} and estado = 'activo'
                                order by (id = ${u.canal_id}) desc nulls last, conectado_en limit 1`;
      const token = canal ? await accesoDe(canal.id) : null;
      if (!canal || !token) throw new Error(`${u.red} no está conectado`);
      if (!p?.ruta) throw new Error("la pieza no tiene imagen");
      const foto = await ligaFirmada("piezas", p.ruta);
      const r = u.red === "instagram" ? await publicarInstagram(canal.id_externo, token, foto, u.texto)
                                      : await publicarFacebook(canal.id_externo, token, foto, u.texto);
      await sql`update crm.publicaciones set estado = 'publicada', id_externo = ${r.id}, enlace = ${r.enlace}, publicada_en = now(), error = null, canal_id = ${canal.id} where id = ${u.id}`;
      await sql`update crm.piezas set estado = 'publicada' where id = ${u.pieza_id}
                and not exists (select 1 from crm.publicaciones where pieza_id = ${u.pieza_id} and estado <> 'publicada')`;
      await sql`insert into crm.actividades (cuenta_id, tipo, origen, titulo, detalle)
                values (${u.cuenta_id}, 'publicacion', 'publicador', ${`Publicado en ${u.red}: ${p.tema ?? p.nombre}`}, ${sql.json({ enlace: r.enlace, pieza: u.pieza_id })})`;
      await avisar(u.cuenta_id, "publicacion_hecha", `Publicado en ${u.red}`, p.tema ?? p.nombre, r.enlace ?? "/studio/crm/publicar");
      n++;
    } catch (e) {
      const err = e as Error, msg = String(err.message).slice(0, 300);
      const acceso = err instanceof ErrorMeta && err.acceso;
      const final = acceso || u.intentos >= 3 || !(err instanceof ErrorMeta);
      await sql`update crm.publicaciones set estado = ${final ? "error" : "programada"}, error = ${msg},
                programada_para = case when ${final} then programada_para else now() + interval '5 minutes' end where id = ${u.id}`;
      if (acceso) await sql`update crm.canales set estado = 'vencido', ultimo_error = ${msg} where id = ${u.canal_id}`;
      if (final) await avisar(u.cuenta_id, "publicacion_error", `No se pudo publicar en ${u.red}`, msg, "/studio/crm/publicar");
    }
  }
  return n;
}
