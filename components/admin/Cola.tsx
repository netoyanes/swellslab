'use client'
// La cola única: todo lo que los agentes preparan y espera tu decisión. Pensada primero para el celular.
import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { AGENTE, CANAL, ERROR_COLA, ESTADO_COLA, MODO, TIPO_COLA, type J, dia, fecha, hace } from '@/lib/crm'
import { Aviso, Boton, Estado, Marca, campo, rpc, sb, useAccion, useCuenta, useDatos } from '@/components/crm/base'
import { Turno } from './Turno'

async function decidir(id: string, decision: 'aprobar' | 'editar' | 'descartar', contenido?: Record<string, string>) {
  const r = await rpc<J>('crm_cola_decidir', { p_aprobacion: id, p_decision: decision, p_contenido: contenido ?? null })
  if (r?.error) throw new Error(ERROR_COLA[r.error] ?? r.error)
}

/** Archivo de un bucket privado: se pide una liga temporal con la sesión de quien lo ve. */
function Adjunto({ a }: { a: J }) {
  const [url, setUrl] = useState('')
  useEffect(() => {
    let vivo = true
    if (!a?.ruta) return
    sb().storage.from(a.bucket ?? 'agentes').createSignedUrl(a.ruta, 3600).then(({ data }) => { if (vivo && data?.signedUrl) setUrl(data.signedUrl) })
    return () => { vivo = false }
  }, [a?.ruta, a?.bucket])
  if (a.tipo === 'imagen') {
    // eslint-disable-next-line @next/next/no-img-element
    return url ? <img src={url} alt={a.etiqueta ?? ''} className="w-40 shrink-0 border border-border snap-start" /> : <div className="w-40 aspect-[4/5] shrink-0 bg-canvas border border-border" />
  }
  return url
    ? <a href={url} target="_blank" rel="noreferrer" className="inline-block border border-ink/25 px-4 py-3 text-sm text-ink hover:border-ink">{a.etiqueta ?? 'Abrir archivo'}</a>
    : <span className="text-sm text-muted">{a.etiqueta ?? 'Archivo'}…</span>
}

function Copiar({ etiqueta, texto }: { etiqueta: string; texto: string }) {
  const [hecho, setHecho] = useState(false)
  return (
    <div className="border border-border bg-canvas p-3 mt-3">
      <div className="flex items-center justify-between gap-3 mb-2">
        <span className="font-mono text-2xs uppercase tracking-widest text-muted">{etiqueta}</span>
        <button type="button" className="text-sm underline text-ink py-1 px-2"
          onClick={async () => { await navigator.clipboard.writeText(texto); setHecho(true); setTimeout(() => setHecho(false), 2000) }}>
          {hecho ? 'Copiado' : 'Copiar'}
        </button>
      </div>
      <p className="text-sm text-ink whitespace-pre-wrap">{texto}</p>
    </div>
  )
}

/** Subir la prueba (captura) que acompaña una publicación de LinkedIn. */
function Prueba({ cuenta, id, valor, alCambiar }: { cuenta: string; id: string; valor: string; alCambiar: (ruta: string) => void }) {
  const [estado, setEstado] = useState('')
  return (
    <label className="block mt-3 text-sm text-muted">
      Prueba (captura){valor ? ': lista' : ''}
      <input type="file" accept="image/png,image/jpeg" className="block mt-2 text-sm"
        onChange={async (e) => {
          const f = e.target.files?.[0]
          if (!f) return
          setEstado('Subiendo…')
          const ruta = `${cuenta}/pruebas/${id}-${Date.now()}.${f.type === 'image/png' ? 'png' : 'jpg'}`
          const { error } = await sb().storage.from('agentes').upload(ruta, f, { contentType: f.type })
          if (error) return setEstado('No se pudo subir: ' + error.message)
          alCambiar(ruta); setEstado('Lista. Guarda o aprueba para que quede.')
        }} />
      {estado && <span className="block mt-1">{estado}</span>}
    </label>
  )
}

function Tarjeta({ a, cuenta, alTerminar }: { a: J; cuenta: string; alTerminar: () => void }) {
  const viejo = a.tipo === 'respuesta' || a.tipo === 'publicacion'
  const inicial: Record<string, string> = useMemo(
    () => (viejo ? { texto: a.mensaje?.texto ?? a.pieza?.texto ?? '' } : { ...(a.contenido?.editable ?? {}) }),
    [a, viejo])
  const [valores, setValores] = useState(inicial)
  const [editando, setEditando] = useState(false)
  const [abierta, setAbierta] = useState(false)
  const accion = useAccion(alTerminar)
  const etiquetas: Record<string, string> = { texto: 'Texto', ...(a.contenido?.etiquetas ?? {}) }
  const cambio = Object.keys(valores).some((k) => valores[k] !== inicial[k])
  const pendiente = a.estado === 'pendiente'
  const previa: string = a.vista_previa ?? (viejo ? '' : '')
  const larga = previa.length > 420
  const adjuntos: J[] = [
    ...(a.pieza?.ruta ? [{ tipo: 'imagen', bucket: 'piezas', ruta: a.pieza.ruta, etiqueta: a.pieza.tema ?? a.pieza.nombre }] : []),
    ...((a.pieza?.extra?.laminas ?? []) as string[]).slice(1).map((ruta) => ({ tipo: 'imagen', bucket: 'piezas', ruta })),
    ...(a.contenido?.adjuntos ?? []),
  ]
  const imagenes = adjuntos.filter((x) => x.tipo === 'imagen'), archivos = adjuntos.filter((x) => x.tipo !== 'imagen')

  return (
    <li className="border border-border bg-surface p-4 sm:p-5" data-aprobacion={a.id}>
      <div className="flex flex-wrap items-center gap-2 mb-3">
        <Marca tono="ink">{AGENTE[a.agente] ?? a.agente}</Marca>
        <Marca>{TIPO_COLA[a.tipo] ?? a.tipo}</Marca>
        {a.modo !== 'activo' && <Marca tono={a.modo === 'simulado' ? 'rojo' : 'gris'}>{MODO[a.modo]}</Marca>}
        {!pendiente && <Marca tono={a.estado === 'aprobada' ? 'verde' : 'gris'}>{ESTADO_COLA[a.estado] ?? a.estado}</Marca>}
        <span className="font-mono text-2xs uppercase tracking-widest text-muted ml-auto">{hace(a.creada_en)}</span>
      </div>
      <p className="text-base text-ink mb-1">{a.resumen}</p>
      {a.motivo && <p className="text-sm text-muted mb-2">{a.motivo}</p>}
      {a.vence_en && pendiente && <p className="font-mono text-2xs uppercase tracking-widest text-muted mb-2">Vence {fecha(a.vence_en)}</p>}
      {a.modo === 'simulado' && <p className="text-sm text-red-700 mb-2">Dato de ejemplo de una corrida simulada. Aprobarlo no envía ni publica nada.</p>}
      {a.modo === 'sombra' && <p className="text-sm text-muted mb-2">Preparado en sombra: aprobarlo deja registro, pero no sale.</p>}

      {a.mensaje?.pregunta && <p className="text-sm text-muted border-l border-border pl-3 my-3 whitespace-pre-wrap">{a.mensaje.contacto}: {a.mensaje.pregunta}</p>}
      {a.pieza && <p className="font-mono text-2xs uppercase tracking-widest text-muted my-2">{dia(a.pieza.fecha)} · {(a.pieza.redes ?? []).map((r: string) => CANAL[r]).join(' y ')}</p>}

      {imagenes.length > 0 && (
        <div className="flex gap-3 overflow-x-auto snap-x pb-2 my-3 -mx-4 px-4 sm:mx-0 sm:px-0">
          {imagenes.map((x, i) => <Adjunto key={(x.ruta ?? '') + i} a={x} />)}
        </div>
      )}
      {previa && (
        <div className="my-3">
          <p className={`text-sm text-ink whitespace-pre-wrap ${larga && !abierta ? 'line-clamp-6' : ''}`}>{previa}</p>
          {larga && <button type="button" className="text-sm underline text-muted mt-1 py-1" onClick={() => setAbierta((v) => !v)}>{abierta ? 'Ver menos' : 'Ver todo'}</button>}
        </div>
      )}
      {archivos.length > 0 && <div className="flex flex-wrap gap-3 my-3">{archivos.map((x, i) => <Adjunto key={(x.ruta ?? '') + i} a={x} />)}</div>}
      {(a.contenido?.ligas ?? []).map((l: J) => (
        <a key={l.url} href={l.url} target="_blank" rel="noreferrer" className="block text-sm underline text-ink break-all my-1">{l.etiqueta ?? l.url}</a>
      ))}
      {(a.contenido?.copiar ?? []).map((c: J) => <Copiar key={c.etiqueta} etiqueta={c.etiqueta} texto={c.texto} />)}

      {!editando && !a.vista_previa && Object.keys(valores).length > 0 && <p className="text-sm text-ink whitespace-pre-wrap my-3">{valores.texto ?? ''}</p>}
      {editando && pendiente && (
        <div className="mt-4 space-y-3">
          {Object.keys(valores).filter((k) => k !== 'prueba_ruta').map((k) => (
            <label key={k} className="block font-mono text-2xs uppercase tracking-widest text-muted">
              {etiquetas[k] ?? k}
              <textarea rows={Math.min(12, Math.max(2, Math.ceil((valores[k] ?? '').length / 60)))} className={campo + ' mt-2 normal-case tracking-normal font-sans'}
                value={valores[k] ?? ''} onChange={(e) => setValores((v) => ({ ...v, [k]: e.target.value }))} />
            </label>
          ))}
        </div>
      )}
      {pendiente && 'prueba_ruta' in valores && <Prueba cuenta={cuenta} id={a.id} valor={valores.prueba_ruta} alCambiar={(ruta) => setValores((v) => ({ ...v, prueba_ruta: ruta }))} />}

      {pendiente && (
        <div className="grid grid-cols-3 gap-2 mt-4">
          <Boton className="!px-2" disabled={accion.ocupado} onClick={() => accion.correr(() => decidir(a.id, 'aprobar', cambio ? valores : undefined))}>Aprobar</Boton>
          {editando
            ? <Boton className="!px-2" tono="linea" disabled={accion.ocupado || !cambio} onClick={async () => { if (await accion.correr(() => decidir(a.id, 'editar', valores))) setEditando(false) }}>Guardar</Boton>
            : <Boton className="!px-2" tono="linea" disabled={accion.ocupado || Object.keys(valores).length === 0} onClick={() => setEditando(true)}>Editar</Boton>}
          <Boton className="!px-2" tono="linea" disabled={accion.ocupado} onClick={() => accion.correr(() => decidir(a.id, 'descartar'))}>Descartar</Boton>
        </div>
      )}
      {a.resultado && <p className="text-sm text-muted mt-3">{a.resultado.texto ?? JSON.stringify(a.resultado)}</p>}
      {accion.error && <p role="alert" className="text-sm text-red-700 mt-3">{accion.error}</p>}
      {a.mensaje && (
        <Link href={`/studio/crm/bandeja/${a.mensaje.conversacion}`} className="inline-block mt-3 font-mono text-2xs uppercase tracking-widest text-muted hover:text-ink">
          Ver conversación en {CANAL[a.mensaje.canal]} →
        </Link>
      )}
    </li>
  )
}

export function Cola() {
  const { cuenta } = useCuenta()
  const [agente, setAgente] = useState<string | null>(null)
  const [estado, setEstado] = useState<'pendiente' | 'aprobada' | 'rechazada'>('pendiente')
  const { datos: todas } = useDatos<J[]>(cuenta ? () => rpc('crm_cola', { p_cuenta: cuenta.id, p_agente: null, p_estado: 'pendiente', p_limite: 300 }) : null,
    ['aprobaciones'], 'cola-cuenta:' + cuenta?.id)
  const { datos, error, cargando, recargar } = useDatos<J[]>(
    cuenta ? () => rpc('crm_cola', { p_cuenta: cuenta.id, p_agente: agente, p_estado: estado, p_limite: 100 }) : null,
    ['aprobaciones', 'mensajes', 'piezas'], `cola:${cuenta?.id}:${agente}:${estado}`)
  const cuentaPor = useMemo(() => {
    const m: Record<string, number> = {}
    for (const a of todas ?? []) m[a.agente] = (m[a.agente] ?? 0) + 1
    return m
  }, [todas])
  const lotes = useMemo(() => {
    const m = new Map<string, J[]>()
    for (const a of datos ?? []) if (a.lote && a.estado === 'pendiente') m.set(a.lote, [...(m.get(a.lote) ?? []), a])
    return [...m].filter(([, v]) => v.length > 1)
  }, [datos])
  const lote = useAccion(recargar)
  const ficha = (clave: string | null, texto: string, n?: number) => (
    <button key={clave ?? 'todos'} type="button" onClick={() => setAgente(clave)} aria-pressed={agente === clave}
      className={`shrink-0 border px-3 py-2 text-sm whitespace-nowrap ${agente === clave ? 'border-ink bg-ink text-canvas' : 'border-border bg-surface text-ink'}`}>
      {texto}{n ? ` · ${n}` : ''}
    </button>
  )

  return (
    <div className="max-w-3xl">
      {cuenta && <Turno cuenta={cuenta.id} />}
      <div className="sticky top-14 z-10 bg-canvas -mx-4 px-4 sm:mx-0 sm:px-0 py-3 mb-4 border-b border-border">
        <div className="flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Filtrar por agente">
          {ficha(null, 'Todo', (todas ?? []).length)}
          {Object.keys(AGENTE).filter((k) => cuentaPor[k] || k === agente).map((k) => ficha(k, AGENTE[k], cuentaPor[k]))}
        </div>
        <div className="flex gap-4 mt-2 text-sm">
          {(['pendiente', 'aprobada', 'rechazada'] as const).map((e) => (
            <button key={e} type="button" onClick={() => setEstado(e)} className={`py-1 ${estado === e ? 'text-ink underline' : 'text-muted'}`}>
              {e === 'pendiente' ? 'Por decidir' : e === 'aprobada' ? 'Aprobadas' : 'Descartadas'}
            </button>
          ))}
        </div>
      </div>
      {lotes.map(([clave, filas]) => (
        <div key={clave} className="flex flex-wrap items-center justify-between gap-3 border border-border bg-foam px-4 py-3 mb-4">
          <p className="text-sm text-deep">Lote {clave}: {filas.length} piezas</p>
          <Boton disabled={lote.ocupado} onClick={() => { if (window.confirm(`¿Aprobar las ${filas.length} piezas del lote?`)) lote.correr(async () => { for (const f of filas) await decidir(f.id, 'aprobar') }) }}>Aprobar lote</Boton>
        </div>
      ))}
      {lote.error && <Aviso tono="error">{lote.error}</Aviso>}
      <Estado cargando={cargando || !cuenta} error={error} vacio={datos?.length === 0 && (estado === 'pendiente' ? 'Nada por decidir. Lo que preparen los agentes aparece aquí.' : 'Nada todavía.')}>
        <ul className="space-y-4">
          {(datos ?? []).map((a) => <Tarjeta key={a.id + JSON.stringify(a.contenido?.editable ?? a.mensaje?.texto ?? a.pieza?.texto ?? '')} a={a} cuenta={cuenta!.id} alTerminar={recargar} />)}
        </ul>
      </Estado>
    </div>
  )
}
