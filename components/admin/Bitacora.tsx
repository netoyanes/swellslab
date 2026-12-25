'use client'
// Bitácora: lo que pasó en la semana, escrito por ti. De aquí salen los borradores de LinkedIn.
// También: lo aprobado que quedó listo para copiar, a quién comentar hoy y la lista de contactos cargada a mano.
import { useState } from 'react'
import type { J } from '@/lib/crm'
import { Boton, Estado, campo, rpc, useAccion, useCuenta, useDatos } from '@/components/crm/base'
import { TablaAdmin } from './Tablas'
import { TABLAS } from './tablas'

const ERROR: Record<string, string> = { falta_nombre: 'Falta el nombre.', enlace_invalido: 'La liga debe ser de linkedin.com.', lista_llena: 'La lista ya tiene 50 contactos. Quita uno para agregar otro.' }

function Copiar({ b, cuenta, alTerminar }: { b: J; cuenta: string; alTerminar: () => void }) {
  const [copiado, setCopiado] = useState(false)
  const accion = useAccion(alTerminar)
  return (
    <li className="py-4">
      <p className="font-mono text-2xs uppercase tracking-widest text-muted mb-2">{String(b.pilar).replace(/_/g, ' ')}</p>
      <p className="text-sm text-ink whitespace-pre-line">{b.texto}</p>
      {b.aviso && <p className="text-sm text-muted mt-2">{b.aviso}</p>}
      <div className="flex flex-wrap gap-2 mt-3">
        <Boton onClick={async () => { await navigator.clipboard.writeText(b.texto); setCopiado(true) }}>{copiado ? 'Copiado' : 'Copiar texto'}</Boton>
        <Boton tono="linea" disabled={accion.ocupado} onClick={() => accion.correr(() => rpc('crm_linkedin_publicado', { p_cuenta: cuenta, p_borrador: b.id }))}>Ya lo publiqué</Boton>
      </div>
    </li>
  )
}

function Contactos({ cuenta, lista, alTerminar }: { cuenta: string; lista: J[]; alTerminar: () => void }) {
  const [v, setV] = useState<J>({ nombre: '', enlace: '', notas: '' })
  const [error, setError] = useState('')
  const accion = useAccion(alTerminar)
  const guardar = (fila: J) => accion.correr(async () => {
    const r = await rpc<J>('crm_linkedin_contacto', { p_cuenta: cuenta, p_fila: fila })
    setError(r?.ok ? '' : ERROR[r?.error] ?? 'No se pudo guardar.')
    if (r?.ok && !fila.quitar) setV({ nombre: '', enlace: '', notas: '' })
  })
  return (
    <section className="mb-10">
      <h2 className="font-serif text-2xl text-ink mb-2">Contactos de LinkedIn ({lista.length} de 50)</h2>
      <p className="text-sm text-muted mb-3">Los cargas tú a mano. El sistema solo te recuerda a quién comentar cada día; no abre ni lee LinkedIn.</p>
      <div className="grid gap-2 sm:grid-cols-3 mb-2">
        <input className={campo} placeholder="Nombre" value={v.nombre} onChange={(e) => setV({ ...v, nombre: e.target.value })} />
        <input className={campo} placeholder="Liga del perfil (opcional)" value={v.enlace} onChange={(e) => setV({ ...v, enlace: e.target.value })} />
        <input className={campo} placeholder="Nota (opcional)" value={v.notas} onChange={(e) => setV({ ...v, notas: e.target.value })} />
      </div>
      <Boton disabled={accion.ocupado || !v.nombre.trim()} onClick={() => guardar(v)}>Agregar</Boton>
      {(error || accion.error) && <p role="alert" className="text-sm text-red-700 mt-2">{error || accion.error}</p>}
      <ul className="divide-y divide-border border-y border-border mt-4">
        {lista.map((k) => (
          <li key={k.id} className="py-3 flex items-start justify-between gap-3">
            <p className="text-sm text-ink min-w-0 break-words">
              {k.enlace ? <a className="underline" href={k.enlace} target="_blank" rel="noreferrer">{k.nombre}</a> : k.nombre}{k.notas ? ` · ${k.notas}` : ''}
            </p>
            <button type="button" className="text-sm underline text-muted shrink-0 py-1" onClick={() => guardar({ id: k.id, quitar: true })}>Quitar</button>
          </li>
        ))}
      </ul>
    </section>
  )
}

export function Bitacora() {
  const { cuenta } = useCuenta()
  const { datos, error, cargando, recargar } = useDatos<J>(cuenta ? () => rpc('crm_linkedin', { p_cuenta: cuenta.id }) : null, ['aprobaciones'], 'linkedin:' + cuenta?.id)
  const tabla = TABLAS.find((t) => t.tabla === 'bitacora')!
  return (
    <div className="max-w-3xl">
      {cuenta && <TablaAdmin t={tabla} cuenta={cuenta.id} />}
      <Estado cargando={cargando || !cuenta} error={error}>
        {datos && cuenta && (
          <>
            {datos.hoy?.length > 0 && (
              <section className="mb-10 border border-border bg-foam px-4 py-3">
                <h2 className="font-serif text-xl text-deep mb-1">Comenta hoy en LinkedIn a</h2>
                <ul className="text-sm text-deep">
                  {datos.hoy.map((k: J) => <li key={k.id}>{k.enlace ? <a className="underline" href={k.enlace} target="_blank" rel="noreferrer">{k.nombre}</a> : k.nombre}</li>)}
                </ul>
              </section>
            )}
            {datos.por_copiar?.length > 0 && (
              <section className="mb-10">
                <h2 className="font-serif text-2xl text-ink mb-2">Aprobado, listo para copiar</h2>
                <ul className="divide-y divide-border border-y border-border">
                  {datos.por_copiar.map((b: J) => <Copiar key={b.id} b={b} cuenta={cuenta.id} alTerminar={recargar} />)}
                </ul>
              </section>
            )}
            <Contactos cuenta={cuenta.id} lista={datos.contactos ?? []} alTerminar={recargar} />
          </>
        )}
      </Estado>
    </div>
  )
}
