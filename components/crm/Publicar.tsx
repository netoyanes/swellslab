'use client'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { CANAL, ESTADO_PIEZA, ESTADO_PUB, type J, dia, fecha } from '@/lib/crm'
import { Aviso, Boton, Estado, Marca, Titulo, campo, rpc, sb, useAccion, useCuenta, useDatos } from './base'
import { decidir } from './Bandeja'

/** Foto de una pieza. El bucket es privado: se pide una liga temporal con la sesión de quien la ve. */
function Foto({ ruta, alt }: { ruta?: string | null; alt: string }) {
  const [url, setUrl] = useState('')
  useEffect(() => {
    let vivo = true
    if (!ruta) return
    sb().storage.from('piezas').createSignedUrl(ruta, 3600).then(({ data }) => { if (vivo && data?.signedUrl) setUrl(data.signedUrl) })
    return () => { vivo = false }
  }, [ruta])
  if (!ruta) return <div className="aspect-square bg-canvas border border-border flex items-center justify-center font-mono text-2xs uppercase tracking-widest text-muted">Sin imagen</div>
  // eslint-disable-next-line @next/next/no-img-element
  return url ? <img src={url} alt={alt} className="w-full border border-border" /> : <div className="aspect-square bg-canvas border border-border" />
}

function CajaDecision({ id, texto, etiqueta, alTerminar, filas = 5 }: { id: string; texto: string; etiqueta: string; alTerminar: () => void; filas?: number }) {
  const [valor, setValor] = useState(texto ?? '')
  const accion = useAccion(alTerminar)
  return (
    <>
      <textarea rows={filas} className={campo} value={valor} onChange={(e) => setValor(e.target.value)} />
      <div className="flex flex-wrap gap-3 mt-3">
        <Boton disabled={accion.ocupado || !valor.trim()} onClick={() => accion.correr(() => decidir(id, true, valor))}>{etiqueta}</Boton>
        <Boton tono="linea" disabled={accion.ocupado} onClick={() => accion.correr(() => decidir(id, false))}>Rechazar</Boton>
      </div>
      {accion.error && <p role="alert" className="text-sm text-red-700 mt-3">{accion.error}</p>}
    </>
  )
}

// El campo de fecha trabaja en hora de Mazatlán (UTC-7 todo el año), igual que el resto de la vista.
const aLocal = (iso: string) =>
  new Intl.DateTimeFormat('sv-SE', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Mazatlan' }).format(new Date(iso)).replace(' ', 'T')
const aInstante = (local: string) => new Date(local + ':00-07:00').toISOString()

/** Lo que ya está aprobado y con hora: se puede mover o cancelar mientras no haya salido. */
function Programada({ pieza, alTerminar }: { pieza: J; alTerminar: () => void }) {
  const primera = (pieza.publicaciones ?? []).find((u: J) => u.estado === 'programada')
  const [cuando, setCuando] = useState(primera ? aLocal(primera.programada_para) : '')
  const accion = useAccion(alTerminar)
  if (!primera) return null
  return (
    <div className="mt-4 border-t border-border pt-4">
      <label className="block font-mono text-2xs uppercase tracking-widest text-muted">
        Sale el (hora de Mazatlán)
        <input type="datetime-local" className={campo + ' mt-2 normal-case tracking-normal'} value={cuando} onChange={(e) => setCuando(e.target.value)} />
      </label>
      <div className="flex flex-wrap items-center gap-4 mt-3">
        <Boton tono="linea" disabled={accion.ocupado || !cuando}
          onClick={() => accion.correr(() => rpc('crm_reprogramar', { p_pieza: pieza.id, p_cuando: aInstante(cuando) }))}>Cambiar fecha</Boton>
        <Boton tono="texto" className="underline" disabled={accion.ocupado}
          onClick={() => { if (window.confirm('¿Cancelar esta publicación? No saldrá.')) accion.correr(() => rpc('crm_cancelar_publicacion', { p_pieza: pieza.id })) }}>Cancelar publicación</Boton>
      </div>
      {accion.error && <p role="alert" className="text-sm text-red-700 mt-3">{accion.error}</p>}
    </div>
  )
}

/** Calendario corto: qué sale, cuándo y dónde. */
function Agenda({ piezas }: { piezas: J[] }) {
  const filas = piezas
    .flatMap((p) => (p.publicaciones ?? []).filter((u: J) => u.estado === 'programada' || u.estado === 'publicando').map((u: J) => ({ ...u, pieza: p })))
    .sort((a, b) => +new Date(a.programada_para) - +new Date(b.programada_para))
  if (!filas.length) return <p className="text-sm text-muted mb-12">Nada programado. Lo que apruebes aparece aquí con su fecha y hora.</p>
  return (
    <ol className="mb-12 border border-border bg-surface divide-y divide-border max-w-3xl" data-agenda>
      {filas.map((u) => (
        <li key={u.pieza.id + u.red} className="px-5 py-3 flex flex-wrap items-baseline gap-x-5 gap-y-1">
          <span className="font-mono text-xs text-ink w-44">{fecha(u.programada_para)}</span>
          <span className="font-mono text-2xs uppercase tracking-widest text-muted w-24">{CANAL[u.red]}</span>
          <a href={`#pieza-${u.pieza.id}`} className="text-sm text-ink hover:underline">{u.pieza.tema ?? u.pieza.nombre}</a>
          {u.estado === 'publicando' && <Marca tono="ink">Publicando</Marca>}
        </li>
      ))}
    </ol>
  )
}

export function Aprobaciones() {
  const { cuenta } = useCuenta()
  const { datos, error, cargando, recargar } = useDatos<J[]>(cuenta ? () => rpc('crm_aprobaciones', { p_cuenta: cuenta.id }) : null,
    ['aprobaciones', 'mensajes', 'piezas'], 'aprobaciones:' + cuenta?.id)
  return (
    <Estado cargando={cargando || !cuenta} error={error} vacio={datos?.length === 0 && 'Nada por aprobar. Lo que redacte el asistente o llegue de Figma aparece aquí.'}>
      <ul className="space-y-6 max-w-3xl">
        {(datos ?? []).map((a) => (
          <li key={a.id} className="border border-border bg-surface p-5" data-aprobacion={a.id}>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <p className="text-sm text-ink">{a.resumen}</p>
              <span className="flex gap-2 items-center">
                <Marca tono="ink">{a.tipo === 'respuesta' ? 'Respuesta' : 'Publicación'}</Marca>
                {a.vence_en && <span className="font-mono text-2xs uppercase tracking-widest text-muted">Vence {fecha(a.vence_en)}</span>}
              </span>
            </div>
            {a.motivo && <p className="font-mono text-2xs uppercase tracking-widest text-muted mb-3">{a.motivo}</p>}
            {a.mensaje && (
              <>
                {a.mensaje.pregunta && <p className="text-sm text-muted border-l border-border pl-3 mb-4 whitespace-pre-wrap">{a.mensaje.contacto}: {a.mensaje.pregunta}</p>}
                <CajaDecision key={a.id + a.mensaje.texto} id={a.id} texto={a.mensaje.texto} etiqueta="Aprobar y enviar" alTerminar={recargar} filas={4} />
                <Link href={`/studio/crm/bandeja/${a.mensaje.conversacion}`} className="inline-block mt-3 font-mono text-2xs uppercase tracking-widest text-muted hover:text-ink">
                  Ver conversación en {CANAL[a.mensaje.canal]} →
                </Link>
              </>
            )}
            {a.pieza && (
              <div className="grid gap-5 sm:grid-cols-[12rem_1fr]">
                <Foto ruta={a.pieza.ruta} alt={a.pieza.tema ?? a.pieza.nombre} />
                <div>
                  <p className="font-mono text-2xs uppercase tracking-widest text-muted mb-3">{dia(a.pieza.fecha)} · {(a.pieza.redes ?? []).map((r: string) => CANAL[r]).join(' y ')}</p>
                  <CajaDecision key={a.id + a.pieza.texto} id={a.id} texto={a.pieza.texto ?? ''} etiqueta="Aprobar y programar" alTerminar={recargar} />
                </div>
              </div>
            )}
          </li>
        ))}
      </ul>
    </Estado>
  )
}

export function Publicar() {
  const { cuenta } = useCuenta()
  const { datos, error, cargando, recargar } = useDatos<J[]>(cuenta ? () => rpc('crm_piezas', { p_cuenta: cuenta.id }) : null,
    ['piezas', 'publicaciones', 'aprobaciones'], 'piezas:' + cuenta?.id)
  const accion = useAccion(recargar)
  const [aviso, setAviso] = useState('')
  return (
    <>
      <Titulo>Programación</Titulo>
      {datos && <Agenda piezas={datos} />}
      <Titulo extra={
        <Boton tono="linea" disabled={accion.ocupado || !cuenta}
          onClick={async () => { if (await accion.correr(() => rpc('crm_sincronizar_figma', { p_cuenta: cuenta!.id }))) setAviso('Pedido a Figma. Las piezas nuevas aparecen aquí en un momento.') }}>
          Sincronizar Figma
        </Boton>}>
        Piezas de la sección «Listo»
      </Titulo>
      {aviso && <Aviso tono="ok">{aviso}</Aviso>}
      {accion.error && <Aviso tono="error">{accion.error}</Aviso>}
      <Estado cargando={cargando || !cuenta} error={error}
        vacio={datos?.length === 0 && 'Aún no hay piezas. Conecta Figma en Conexiones y nombra cada marco «fecha · canal · tema».'}>
        <ul className="grid gap-6 md:grid-cols-2">
          {(datos ?? []).map((p) => (
            <li key={p.id} id={`pieza-${p.id}`} className="border border-border bg-surface p-5 grid gap-5 sm:grid-cols-[10rem_1fr] scroll-mt-24" data-pieza={p.id}>
              <Foto ruta={p.ruta} alt={p.tema ?? p.nombre} />
              <div className="min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                  <p className="text-sm text-ink">{p.tema ?? p.nombre}</p>
                  <Marca tono={p.estado === 'publicada' ? 'verde' : p.estado === 'por_aprobar' ? 'ink' : 'gris'}>{ESTADO_PIEZA[p.estado] ?? p.estado}</Marca>
                </div>
                <p className="font-mono text-2xs uppercase tracking-widest text-muted mb-3">{dia(p.fecha)} · {(p.redes ?? []).map((r: string) => CANAL[r]).join(' y ') || 'sin canal'}</p>
                {p.aviso && <p className="text-sm text-red-700 mb-3">{p.aviso}</p>}
                {p.aprobacion
                  ? <CajaDecision key={p.id + p.texto} id={p.aprobacion} texto={p.texto ?? ''} etiqueta="Aprobar y programar" alTerminar={recargar} />
                  : p.texto && <p className="text-sm text-muted whitespace-pre-wrap">{p.texto}</p>}
                {(p.estado === 'rechazada' || p.estado === 'descartada') && p.ruta && !p.aviso && (
                  <Boton tono="linea" className="mt-3" disabled={accion.ocupado}
                    onClick={() => accion.correr(() => rpc('crm_reproponer', { p_pieza: p.id }))}>Proponer otra vez</Boton>
                )}
                <Programada key={p.id + (p.publicaciones ?? []).map((u: J) => u.programada_para).join()} pieza={p} alTerminar={recargar} />
                <ul className="mt-4 space-y-2">
                  {(p.publicaciones ?? []).map((u: J) => (
                    <li key={u.red} className="text-sm">
                      <span className="font-mono text-2xs uppercase tracking-widest text-muted mr-2">{CANAL[u.red]}</span>
                      {ESTADO_PUB[u.estado] ?? u.estado}
                      {u.estado === 'programada' && ` para ${fecha(u.programada_para)}`}
                      {u.estado === 'publicada' && u.publicada_en && ` el ${fecha(u.publicada_en)}`}
                      {u.enlace && <> · <a href={u.enlace} target="_blank" rel="noreferrer" className="underline">Ver</a></>}
                      {u.estado === 'error' && (
                        <>
                          <span className="block text-red-700">{u.error}</span>
                          <Boton tono="texto" className="underline" disabled={accion.ocupado}
                            onClick={() => accion.correr(() => rpc('crm_reintentar_publicacion', { p_pieza: p.id, p_red: u.red }))}>Reintentar</Boton>
                        </>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            </li>
          ))}
        </ul>
      </Estado>
    </>
  )
}
