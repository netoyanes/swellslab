'use client'
import { useEffect, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { CANAL, ESTADO_CANAL, type J, fecha } from '@/lib/crm'
import { Aviso, Boton, Estado, Marca, Titulo, campo, rpc, sb, useAccion, useCuenta, useDatos } from './base'

const VUELTA: Record<string, [tono: 'ok' | 'error' | 'nota', texto: string]> = {
  ok: ['ok', 'Listo: se conectaron tus páginas de Facebook y cuentas de Instagram.'],
  error: ['error', 'Meta no completó la conexión. Inténtalo otra vez; si se repite, revisa los permisos de la app.'],
  cancelado: ['nota', 'Cancelaste la conexión con Meta. No cambió nada.'],
  caducado: ['error', 'La liga de conexión caducó. Empieza de nuevo.'],
}

function Canales() {
  const { cuenta } = useCuenta()
  const params = useSearchParams()
  const router = useRouter()
  const { datos, error, cargando, recargar } = useDatos<J[]>(cuenta ? () => rpc('crm_canales', { p_cuenta: cuenta.id }) : null, [], 'canales:' + cuenta?.id)
  const accion = useAccion(recargar)
  const [figma, setFigma] = useState({ archivo: '', token: '', pagina: 'Publicar', seccion: 'Listo' })
  const [aviso, setAviso] = useState<[string, string] | null>(null)

  useEffect(() => {
    const m = params.get('meta')
    if (!m || !VUELTA[m]) return
    const n = params.get('canales'), ajenas = params.get('ajenas')
    setAviso([VUELTA[m][0], VUELTA[m][1] + (m === 'ok' && n ? ` Canales: ${n}.` : '') + (ajenas ? ` ${ajenas} ya estaban conectados a otra cuenta y no se tocaron.` : '')])
    router.replace('/studio/crm/conexiones')
  }, [params, router])

  async function conectarMeta() {
    await accion.correr(async () => {
      const { data } = await sb().auth.getSession()
      if (!data.session) throw new Error('Tu sesión caducó. Vuelve a entrar.')
      const r = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/functions/v1/crm/meta-conectar`, {
        method: 'POST',
        headers: { authorization: `Bearer ${data.session.access_token}`, apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, 'content-type': 'application/json' },
        body: JSON.stringify({ cuenta: cuenta!.id }),
      })
      const d = await r.json().catch(() => ({}))
      if (d.url) { window.location.href = d.url; return }
      throw new Error(d.error === 'falta_configurar_meta'
        ? 'Falta configurar la app de Meta: guarda META_APP_ID y META_APP_SECRET como secretos de las Edge Functions.'
        : d.error === 'permiso' ? 'No tienes permiso en esta cuenta.' : 'No se pudo iniciar la conexión con Meta.')
    })
  }
  async function conectarFigma(e: React.FormEvent) {
    e.preventDefault()
    const ok = await accion.correr(() => rpc('crm_conectar_figma', { p_cuenta: cuenta!.id, p_archivo: figma.archivo, p_token: figma.token, p_pagina: figma.pagina || 'Publicar', p_seccion: figma.seccion || 'Listo' }))
    if (ok) { setFigma({ ...figma, archivo: '', token: '' }); setAviso(['ok', 'Figma conectado. El token quedó guardado cifrado y no se vuelve a mostrar.']) }
  }
  const hayFigma = (datos ?? []).some((c) => c.tipo === 'figma' && c.estado !== 'desconectado')

  return (
    <section className="mb-16">
      <Titulo extra={<Boton disabled={accion.ocupado || !cuenta} onClick={conectarMeta}>Conectar Facebook e Instagram</Boton>}>Canales</Titulo>
      {aviso && <Aviso tono={aviso[0] as 'ok'}>{aviso[1]}</Aviso>}
      {accion.error && <Aviso tono="error">{accion.error}</Aviso>}
      <Estado cargando={cargando || !cuenta} error={error} vacio={datos?.length === 0 && 'Todavía no hay nada conectado.'}>
        <ul className="border border-border divide-y divide-border bg-surface mb-8">
          {(datos ?? []).map((c) => (
            <li key={c.id} className="flex flex-wrap items-center justify-between gap-3 py-4 px-4">
              <div>
                <p className="text-sm text-ink"><span className="font-mono text-2xs uppercase tracking-widest text-muted mr-2">{CANAL[c.tipo] ?? c.tipo}</span>{c.nombre ?? c.id_externo}</p>
                {c.tipo === 'figma' && <p className="text-2xs text-muted mt-1">Página «{c.config?.pagina}», sección «{c.config?.seccion}»{c.config?.ultima_sincronizacion ? ` · última lectura ${fecha(c.config.ultima_sincronizacion)}` : ''}</p>}
                {c.error && <p className="text-sm text-red-700 mt-1">{c.error}</p>}
              </div>
              <span className="flex items-center gap-4">
                <Marca tono={c.estado === 'activo' ? 'verde' : c.estado === 'desconectado' ? 'gris' : 'rojo'}>{ESTADO_CANAL[c.estado] ?? c.estado}</Marca>
                {c.estado !== 'desconectado' && (
                  <Boton tono="texto" disabled={accion.ocupado}
                    onClick={() => window.confirm('Se borra el acceso guardado. ¿Desconectar?') && accion.correr(() => rpc('crm_desconectar', { p_canal: c.id }))}>Desconectar</Boton>
                )}
              </span>
            </li>
          ))}
        </ul>
      </Estado>
      <form onSubmit={conectarFigma} className="border border-border bg-surface p-5 max-w-2xl">
        <p className="font-mono text-2xs uppercase tracking-widest text-muted mb-4">{hayFigma ? 'Cambiar archivo o token de Figma' : 'Conectar Figma'}</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <input required className={campo + ' sm:col-span-2'} placeholder="Liga del archivo de Figma" value={figma.archivo} onChange={(e) => setFigma({ ...figma, archivo: e.target.value })} />
          <input required type="password" autoComplete="off" className={campo + ' sm:col-span-2'} placeholder="Token personal de Figma (solo lectura del archivo)" value={figma.token} onChange={(e) => setFigma({ ...figma, token: e.target.value })} />
          <input className={campo} placeholder="Página" value={figma.pagina} onChange={(e) => setFigma({ ...figma, pagina: e.target.value })} />
          <input className={campo} placeholder="Sección" value={figma.seccion} onChange={(e) => setFigma({ ...figma, seccion: e.target.value })} />
        </div>
        <p className="text-2xs text-muted mt-3">El token se guarda cifrado y no se vuelve a mostrar. Los de Figma caducan a los 90 días como máximo.</p>
        <Boton type="submit" className="mt-4" disabled={accion.ocupado || !cuenta}>Guardar</Boton>
      </form>
    </section>
  )
}

const VACIA = { clave: '', nombre: '', descripcion: '', hechos: '', liga: '', activa: true, segura: false, precios: [] as { clave: string; monto: string; nota: string }[] }
function Fichas() {
  const { cuenta } = useCuenta()
  const { datos, error, cargando, recargar } = useDatos<J[]>(cuenta ? () => rpc('crm_fichas', { p_cuenta: cuenta.id }) : null, [], 'fichas:' + cuenta?.id)
  const [f, setF] = useState<typeof VACIA | null>(null)
  const accion = useAccion(recargar)
  const editar = (x: J) => setF({ clave: x.clave, nombre: x.nombre, descripcion: x.descripcion ?? '', hechos: (x.hechos ?? []).join('\n'), liga: x.liga ?? '',
    activa: x.activa, segura: x.segura, precios: Object.entries(x.precios ?? {}).map(([clave, v]: [string, J]) => ({ clave, monto: String(v.monto ?? ''), nota: v.nota ?? '' })) })

  async function guardar(e: React.FormEvent) {
    e.preventDefault()
    if (!f) return
    const precios: Record<string, J> = {}
    for (const p of f.precios) {
      const monto = Number(p.monto)
      if (!p.clave.trim() || !Number.isFinite(monto) || monto < 0) { accion.setError('Cada precio necesita una clave y un monto en número.'); return }
      precios[p.clave.trim().toLowerCase().replace(/[^\w-]+/g, '_')] = { monto, ...(p.nota.trim() ? { nota: p.nota.trim() } : {}) }
    }
    const ok = await accion.correr(() => rpc('crm_guardar_ficha', { p_cuenta: cuenta!.id, p_ficha: {
      clave: f.clave.trim().toLowerCase().replace(/[^\w-]+/g, '_'), nombre: f.nombre.trim(), descripcion: f.descripcion.trim(),
      hechos: f.hechos.split('\n').map((h) => h.trim()).filter(Boolean), precios, liga: f.liga.trim(), activa: f.activa, segura: f.segura } }))
    if (ok) setF(null)
  }

  return (
    <section className="mb-16">
      <Titulo extra={<Boton tono="linea" onClick={() => setF({ ...VACIA, precios: [] })}>Nueva ficha</Boton>}>Fichas del asistente</Titulo>
      <p className="text-sm text-muted max-w-2xl mb-5">El asistente solo afirma lo que está en una ficha. Los precios los pone el sistema desde aquí; el modelo nunca escribe cifras.</p>
      {accion.error && <Aviso tono="error">{accion.error}</Aviso>}
      <Estado cargando={cargando || !cuenta} error={error} vacio={datos?.length === 0 && !f && 'Sin fichas, el asistente pasa todo a una persona.'}>
        <ul className="border border-border divide-y divide-border bg-surface mb-6">
          {(datos ?? []).map((x) => (
            <li key={x.id} className="flex flex-wrap items-center justify-between gap-3 py-4 px-4">
              <p className="text-sm text-ink">{x.nombre} <span className="font-mono text-2xs text-muted ml-2">{x.clave}</span></p>
              <span className="flex items-center gap-3">
                {!x.activa && <Marca>Apagada</Marca>}
                {x.segura && <Marca tono="rojo">Contesta sin aprobación</Marca>}
                <Boton tono="texto" onClick={() => editar(x)}>Editar</Boton>
                <Boton tono="texto" disabled={accion.ocupado} onClick={() => window.confirm(`¿Borrar la ficha «${x.nombre}»?`) && accion.correr(() => rpc('crm_borrar_ficha', { p_ficha: x.id }))}>Borrar</Boton>
              </span>
            </li>
          ))}
        </ul>
      </Estado>
      {f && (
        <form onSubmit={guardar} className="border border-border bg-surface p-5 max-w-2xl grid gap-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <input required className={campo} placeholder="Clave (ej. taller)" value={f.clave} onChange={(e) => setF({ ...f, clave: e.target.value })} />
            <input required className={campo} placeholder="Nombre" value={f.nombre} onChange={(e) => setF({ ...f, nombre: e.target.value })} />
          </div>
          <input className={campo} placeholder="De qué trata, en una frase" value={f.descripcion} onChange={(e) => setF({ ...f, descripcion: e.target.value })} />
          <textarea rows={6} className={campo} placeholder={'Hechos, uno por línea. Solo lo que sea cierto y esté confirmado.'} value={f.hechos} onChange={(e) => setF({ ...f, hechos: e.target.value })} />
          <div>
            <p className="font-mono text-2xs uppercase tracking-widest text-muted mb-2">Precios (MXN)</p>
            {f.precios.map((p, i) => {
              const cambiar = (k: string, v: string) => setF({ ...f, precios: f.precios.map((x, j) => (j === i ? { ...x, [k]: v } : x)) })
              return (
                <div key={i} className="grid gap-2 grid-cols-[1fr_1fr_2fr_auto] mb-2">
                  <input className={campo} placeholder="clave" value={p.clave} onChange={(e) => cambiar('clave', e.target.value)} />
                  <input className={campo} placeholder="monto" inputMode="decimal" value={p.monto} onChange={(e) => cambiar('monto', e.target.value)} />
                  <input className={campo} placeholder="nota (ej. por persona)" value={p.nota} onChange={(e) => cambiar('nota', e.target.value)} />
                  <Boton tono="texto" onClick={() => setF({ ...f, precios: f.precios.filter((_, j) => j !== i) })}>Quitar</Boton>
                </div>
              )
            })}
            <Boton tono="texto" className="underline" onClick={() => setF({ ...f, precios: [...f.precios, { clave: '', monto: '', nota: '' }] })}>Agregar precio</Boton>
          </div>
          <input className={campo} placeholder="Liga que puede compartir (opcional)" value={f.liga} onChange={(e) => setF({ ...f, liga: e.target.value })} />
          <label className="flex items-center gap-2 text-sm text-ink"><input type="checkbox" checked={f.activa} onChange={(e) => setF({ ...f, activa: e.target.checked })} /> Activa</label>
          <label className="flex items-start gap-2 text-sm text-ink">
            <input type="checkbox" className="mt-1" checked={f.segura} onChange={(e) => setF({ ...f, segura: e.target.checked })} />
            <span>Segura <span className="block text-muted">Si además enciendes las respuestas automáticas en Ajustes, lo que se conteste con esta ficha sale sin que lo apruebes. Úsalo solo para datos fijos (horario, ubicación).</span></span>
          </label>
          <div className="flex gap-3 mt-2">
            <Boton type="submit" disabled={accion.ocupado}>Guardar ficha</Boton>
            <Boton tono="linea" onClick={() => setF(null)}>Cancelar</Boton>
          </div>
        </form>
      )}
    </section>
  )
}

function Ajustes() {
  const { cuenta, recargar } = useCuenta()
  const [a, setA] = useState<J | null>(null)
  const [ok, setOk] = useState(false)
  const accion = useAccion(recargar)
  useEffect(() => {
    if (!cuenta) return
    const c = cuenta.config ?? {}
    setA({ respuestas_automaticas: c.respuestas_automaticas === true, respondedor_activo: c.respondedor_activo !== false,
      hora_publicacion: c.hora_publicacion ?? '10:00', seguimiento_horas: (Array.isArray(c.seguimiento_horas) ? c.seguimiento_horas : [4, 20]).join(', '),
      presentacion: c.presentacion ?? `Hola, soy el asistente virtual de ${cuenta.nombre}.` })
  }, [cuenta])
  if (!a || !cuenta) return null

  async function guardar(e: React.FormEvent) {
    e.preventDefault(); setOk(false)
    const horas = String(a.seguimiento_horas).split(',').map((h: string) => Number(h.trim())).filter((h: number) => Number.isFinite(h) && h > 0).slice(0, 2)
    if (!/asistente virtual/i.test(a.presentacion)) { accion.setError('La presentación tiene que decir «asistente virtual».'); return }
    if (!/^\d{1,2}:\d{2}$/.test(a.hora_publicacion)) { accion.setError('La hora va como 10:00.'); return }
    if (await accion.correr(() => rpc('crm_ajustes', { p_cuenta: cuenta!.id, p_config: { ...a, seguimiento_horas: horas } }))) setOk(true)
  }
  return (
    <section>
      <Titulo>Ajustes</Titulo>
      {accion.error && <Aviso tono="error">{accion.error}</Aviso>}
      {ok && <Aviso tono="ok">Ajustes guardados.</Aviso>}
      <form onSubmit={guardar} className="border border-border bg-surface p-5 max-w-2xl grid gap-4">
        <label className="flex items-start gap-2 text-sm text-ink">
          <input type="checkbox" className="mt-1" checked={a.respondedor_activo} onChange={(e) => setA({ ...a, respondedor_activo: e.target.checked })} />
          <span>Asistente encendido <span className="block text-muted">Apagado, los mensajes solo se guardan y los contestas tú.</span></span>
        </label>
        <label className="flex items-start gap-2 text-sm text-ink">
          <input type="checkbox" className="mt-1" checked={a.respuestas_automaticas} onChange={(e) => setA({ ...a, respuestas_automaticas: e.target.checked })} />
          <span>Respuestas automáticas <span className="block text-muted">Solo aplica a las fichas marcadas como seguras. Todo lo demás espera tu aprobación.</span></span>
        </label>
        <label className="font-mono text-2xs uppercase tracking-widest text-muted">Presentación
          <input className={campo + ' mt-2 normal-case tracking-normal'} value={a.presentacion} onChange={(e) => setA({ ...a, presentacion: e.target.value })} />
          <span className="block normal-case tracking-normal mt-1">Va al inicio del primer mensaje. Siempre debe decir «asistente virtual».</span>
        </label>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="font-mono text-2xs uppercase tracking-widest text-muted">Hora de publicación (Mazatlán)
            <input className={campo + ' mt-2 normal-case tracking-normal'} value={a.hora_publicacion} onChange={(e) => setA({ ...a, hora_publicacion: e.target.value })} />
          </label>
          <label className="font-mono text-2xs uppercase tracking-widest text-muted">Seguimientos, horas después (máximo dos)
            <input className={campo + ' mt-2 normal-case tracking-normal'} value={a.seguimiento_horas} onChange={(e) => setA({ ...a, seguimiento_horas: e.target.value })} />
          </label>
        </div>
        <div><Boton type="submit" disabled={accion.ocupado}>Guardar ajustes</Boton></div>
      </form>
    </section>
  )
}

/** Llaves para conectar una conversación o proyecto de Claude con el portal. La llave se ve una sola vez. */
function Claude() {
  const { cuenta } = useCuenta()
  const { datos, error, cargando, recargar } = useDatos<J[]>(cuenta ? () => rpc('crm_mcp_lista', { p_cuenta: cuenta.id }) : null, [], 'mcp:' + cuenta?.id)
  const accion = useAccion(recargar)
  const [f, setF] = useState({ nombre: '', programar: false })
  const [liga, setLiga] = useState('')
  const [copiada, setCopiada] = useState(false)

  async function crear(e: React.FormEvent) {
    e.preventDefault(); setLiga(''); setCopiada(false)
    await accion.correr(async () => {
      const r = await rpc<J>('crm_mcp_crear', { p_cuenta: cuenta!.id, p_nombre: f.nombre, p_programar: f.programar })
      setLiga(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/functions/v1/crm/mcp/${r.llave}`)
      setF({ nombre: '', programar: false })
    })
  }
  return (
    <section className="mb-16" data-claude>
      <Titulo>Claude</Titulo>
      <p className="text-sm text-muted max-w-2xl mb-5">Conecta una conversación o un proyecto de Claude para que programe contenido y lea los resultados. Crea una llave, copia la dirección y pégala en Claude como conector personalizado.</p>
      {accion.error && <Aviso tono="error">{accion.error}</Aviso>}
      {liga && (
        <div className="border border-sea/40 bg-foam p-5 mb-6 max-w-2xl">
          <p className="text-sm text-deep mb-3">Copia esta dirección ahora. No se vuelve a mostrar. Quien la tenga puede usar el portal a tu nombre: no la compartas.</p>
          <input readOnly value={liga} aria-label="Dirección del conector" onFocus={(e) => e.target.select()} className={campo + ' font-mono text-xs md:text-xs'} />
          <div className="mt-3"><Boton onClick={async () => { await navigator.clipboard.writeText(liga); setCopiada(true) }}>{copiada ? 'Copiada' : 'Copiar dirección'}</Boton></div>
        </div>
      )}
      <Estado cargando={cargando || !cuenta} error={error}>
        {(datos ?? []).length > 0 && (
          <ul className="border border-border divide-y divide-border bg-surface mb-6 max-w-2xl">
            {(datos ?? []).map((k) => (
              <li key={k.id} className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-sm text-ink">{k.nombre} <Marca tono={k.puede_programar ? 'ink' : 'gris'}>{k.puede_programar ? 'Puede programar' : 'Solo propone'}</Marca></p>
                  <p className="text-sm text-muted">Creada el {fecha(k.creado_en, false)} · {k.usado_en ? `usada el ${fecha(k.usado_en)}` : 'sin usar'}</p>
                </div>
                <Boton tono="texto" disabled={accion.ocupado} onClick={() => { if (confirm(`¿Revocar la llave «${k.nombre}»? Claude deja de tener acceso con ella.`)) accion.correr(() => rpc('crm_mcp_revocar', { p_acceso: k.id })) }}>Revocar</Boton>
              </li>
            ))}
          </ul>
        )}
      </Estado>
      <form onSubmit={crear} className="border border-border bg-surface p-5 max-w-2xl grid gap-4">
        <label className="font-mono text-2xs uppercase tracking-widest text-muted">Nombre de la llave
          <input className={campo + ' mt-2 normal-case tracking-normal'} placeholder="Proyecto de contenido" value={f.nombre} onChange={(e) => setF({ ...f, nombre: e.target.value })} required maxLength={60} />
        </label>
        <label className="flex items-start gap-2 text-sm text-ink">
          <input type="checkbox" className="mt-1" checked={f.programar} onChange={(e) => setF({ ...f, programar: e.target.checked })} />
          <span>Puede programar sin pasar por Aprobaciones <span className="block text-muted">Lo que Claude programe con esta llave cuenta como aprobado por ti y sale solo en su fecha. Sin marcar, Claude solo deja el texto propuesto y tú apruebas aquí.</span></span>
        </label>
        <div><Boton type="submit" tono="linea" disabled={accion.ocupado || !cuenta}>Crear llave</Boton></div>
      </form>
    </section>
  )
}

export function Conexiones() {
  return <><Canales /><Claude /><Fichas /><Ajustes /></>
}
