'use client'
import Link from 'next/link'
import { ETAPA, ETAPAS, type J, hace } from '@/lib/crm'
import { Aviso, Boton, Estado, Linea, Marca, Volver, rpc, useAccion, useCuenta, useDatos } from './base'

export function Tablero() {
  const { cuenta } = useCuenta()
  const { datos, error, cargando, recargar } = useDatos<J>(
    cuenta ? () => rpc('crm_tablero', { p_cuenta: cuenta.id }) : null,
    ['oportunidades', 'actividades', 'aprobaciones', 'conversaciones'], 'tablero:' + (cuenta?.id ?? ''))
  const accion = useAccion(recargar)
  const ops: J[] = datos?.oportunidades ?? []

  return (
    <Estado cargando={cargando || !cuenta} error={error}>
      <div className="flex flex-wrap gap-3 mb-8">
        <Link href="/studio/crm/aprobaciones" className="border border-border px-4 py-3 hover:border-ink transition-colors">
          <span className="font-display text-2xl text-ink" data-contador="pendientes">{datos?.pendientes ?? 0}</span>
          <span className="ml-3 font-mono text-2xs uppercase tracking-widest text-muted">por aprobar</span>
        </Link>
        <Link href="/studio/crm/bandeja" className="border border-border px-4 py-3 hover:border-ink transition-colors">
          <span className="font-display text-2xl text-ink">{datos?.por_atender ?? 0}</span>
          <span className="ml-3 font-mono text-2xs uppercase tracking-widest text-muted">esperan a una persona</span>
        </Link>
      </div>
      {accion.error && <Aviso tono="error">{accion.error}</Aviso>}
      <div className="grid gap-4 md:grid-cols-3 xl:grid-cols-5">
        {ETAPAS.map((etapa) => {
          const lista = ops.filter((o) => o.etapa === etapa)
          return (
            <section key={etapa} data-etapa={etapa} className="bg-surface border border-border p-3 min-h-[8rem]">
              <h2 className="flex justify-between font-mono text-2xs uppercase tracking-widest text-muted mb-3">
                <span>{ETAPA[etapa]}</span><span>{lista.length}</span>
              </h2>
              <ul className="space-y-3">
                {lista.map((o) => (
                  <li key={o.id} className="border border-border p-3" data-oportunidad={o.id}>
                    <Link href={`/studio/crm/oportunidades/${o.id}`} className="block text-sm text-ink hover:opacity-70">{o.titulo}</Link>
                    {o.contacto && <p className="text-2xs text-muted mt-1">{o.contacto.nombre}</p>}
                    {o.ultima && <p className="text-2xs text-muted mt-2" data-ultima>{o.ultima.titulo} · {hace(o.ultima.fecha)}</p>}
                    <select aria-label="Mover de etapa" value={o.etapa} disabled={accion.ocupado}
                      onChange={(e) => accion.correr(() => rpc('crm_mover_etapa', { p_oportunidad: o.id, p_etapa: e.target.value }))}
                      className="mt-3 w-full border border-border bg-canvas px-2 py-1 text-2xs text-ink">
                      {ETAPAS.map((e) => <option key={e} value={e}>{ETAPA[e]}</option>)}
                    </select>
                  </li>
                ))}
              </ul>
            </section>
          )
        })}
      </div>
      {ops.length === 0 && <p className="text-sm text-muted mt-6">Aún no hay oportunidades. Aparecen solas al publicar una propuesta.</p>}
    </Estado>
  )
}

export function Oportunidad({ id }: { id: string }) {
  const { datos, error, cargando, recargar } = useDatos<J>(() => rpc('crm_oportunidad', { p_id: id }), ['actividades', 'oportunidades'], 'op:' + id)
  const accion = useAccion(recargar)
  const o = datos?.oportunidad
  return (
    <>
      <Volver href="/studio/crm">Oportunidades</Volver>
      <Estado cargando={cargando} error={error} vacio={!cargando && !o && 'No existe o no tienes acceso.'}>
        {o && (
          <div className="grid gap-10 lg:grid-cols-[1fr_2fr]">
            <div>
              <h2 className="font-display text-3xl text-ink font-light mb-3">{o.titulo}</h2>
              <Marca tono="ink">{ETAPA[o.etapa]}</Marca>
              <p className="font-mono text-2xs uppercase tracking-widest text-muted mt-3">En esta etapa {hace(o.etapa_desde)}</p>
              {o.propuesta && <p className="text-sm text-muted mt-4">Propuesta: <span className="font-mono text-ink">{o.propuesta}</span></p>}
              <label className="block font-mono text-2xs uppercase tracking-widest text-muted mt-6 mb-2">Mover de etapa</label>
              <select value={o.etapa} disabled={accion.ocupado} className="border border-border bg-surface px-3 py-2 text-sm"
                onChange={(e) => accion.correr(() => rpc('crm_mover_etapa', { p_oportunidad: id, p_etapa: e.target.value }))}>
                {ETAPAS.map((e) => <option key={e} value={e}>{ETAPA[e]}</option>)}
              </select>
              {o.propuesta && ['ganada', 'perdida'].includes(o.etapa) && (
                <div className="mt-6">
                  <Boton tono="linea" disabled={accion.ocupado}
                    onClick={() => window.confirm('Se borra la respuesta del cliente para que pueda contestar otra vez. ¿Reabrir?') && accion.correr(() => rpc('crm_reabrir', { p_oportunidad: id }))}>
                    Reabrir propuesta
                  </Boton>
                </div>
              )}
              {accion.error && <div className="mt-4"><Aviso tono="error">{accion.error}</Aviso></div>}
              <h3 className="font-mono text-2xs uppercase tracking-widest text-muted mt-10 mb-3">Contactos</h3>
              <ul className="space-y-2">
                {(datos.contactos ?? []).map((k: J) => (
                  <li key={k.id}><Link href={`/studio/crm/contactos/${k.id}`} className="text-sm text-ink underline-offset-4 hover:underline">{k.nombre}</Link></li>
                ))}
                {!datos.contactos?.length && <li className="text-sm text-muted">Sin contactos ligados.</li>}
              </ul>
            </div>
            <div>
              <h3 className="font-mono text-2xs uppercase tracking-widest text-muted mb-5">Línea de tiempo</h3>
              <Linea actividades={datos.actividades} />
            </div>
          </div>
        )}
      </Estado>
    </>
  )
}
