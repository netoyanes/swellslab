'use client'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { CANAL, ESTADO_CONV, ETAPA, type J, fecha, hace } from '@/lib/crm'
import { Aviso, Boton, Estado, Linea, Marca, Volver, campo, rpc, useAccion, useCuenta, useDatos } from './base'

export function Contactos() {
  const { cuenta } = useCuenta()
  const [texto, setTexto] = useState('')
  const [buscar, setBuscar] = useState('')
  useEffect(() => { const t = setTimeout(() => setBuscar(texto), 300); return () => clearTimeout(t) }, [texto])
  const { datos, error, cargando } = useDatos<J[]>(
    cuenta ? () => rpc('crm_contactos', { p_cuenta: cuenta.id, p_buscar: buscar || null }) : null,
    ['contactos', 'actividades'], `contactos:${cuenta?.id}:${buscar}`)
  return (
    <>
      <input value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Buscar por nombre, correo o usuario" className={campo + ' max-w-md mb-6'} />
      <Estado cargando={cargando || !cuenta} error={error} vacio={datos?.length === 0 && (buscar ? 'Nadie coincide con esa búsqueda.' : 'Aún no hay contactos.')}>
        <ul className="border border-border divide-y divide-border bg-surface">
          {(datos ?? []).map((k) => (
            <li key={k.id}>
              <Link href={`/studio/crm/contactos/${k.id}`} className="flex flex-wrap items-center justify-between gap-3 py-4 px-4 hover:bg-canvas transition-colors">
                <span className="text-sm text-ink">{k.nombre} {k.baja && <Marca tono="rojo">Baja</Marca>}</span>
                <span className="font-mono text-2xs uppercase tracking-widest text-muted">
                  {(k.canales ?? []).map((c: string) => CANAL[c] ?? c).join(' · ')}{k.ultima ? ` · ${hace(k.ultima)}` : ''}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </Estado>
    </>
  )
}

export function Contacto({ id }: { id: string }) {
  const { datos, error, cargando, recargar } = useDatos<J>(() => rpc('crm_contacto', { p_id: id }), ['actividades', 'conversaciones', 'oportunidades', 'contactos'], 'contacto:' + id)
  const [nota, setNota] = useState('')
  const accion = useAccion(recargar)
  const k = datos?.contacto
  return (
    <>
      <Volver href="/studio/crm/contactos">Contactos</Volver>
      <Estado cargando={cargando} error={error} vacio={!cargando && !k && 'No existe o no tienes acceso.'}>
        {k && (
          <div className="grid gap-10 lg:grid-cols-[1fr_2fr]">
            <div>
              <h2 className="font-display text-3xl text-ink font-light mb-3">{k.nombre}</h2>
              {k.baja_en && <Aviso tono="error">Pidió BAJA el {fecha(k.baja_en)}. No se le escribe.</Aviso>}
              <ul className="space-y-1 mb-8">
                {(datos.identidades ?? []).map((i: J) => (
                  <li key={i.canal + i.valor} className="text-sm text-ink">
                    <span className="font-mono text-2xs uppercase tracking-widest text-muted mr-2">{CANAL[i.canal] ?? i.canal}</span>
                    {i.nombre || i.valor}
                  </li>
                ))}
              </ul>
              <h3 className="font-mono text-2xs uppercase tracking-widest text-muted mb-3">Oportunidades</h3>
              <ul className="space-y-2 mb-8">
                {(datos.oportunidades ?? []).map((o: J) => (
                  <li key={o.id} className="flex items-center justify-between gap-3">
                    <Link href={`/studio/crm/oportunidades/${o.id}`} className="text-sm text-ink hover:underline underline-offset-4">{o.titulo}</Link>
                    <Marca>{ETAPA[o.etapa]}</Marca>
                  </li>
                ))}
                {!datos.oportunidades?.length && <li className="text-sm text-muted">Ninguna.</li>}
              </ul>
              <h3 className="font-mono text-2xs uppercase tracking-widest text-muted mb-3">Conversaciones</h3>
              <ul className="space-y-2 mb-8">
                {(datos.conversaciones ?? []).map((v: J) => (
                  <li key={v.id} className="flex items-center justify-between gap-3">
                    <Link href={`/studio/crm/bandeja/${v.id}`} className="text-sm text-ink hover:underline underline-offset-4">
                      {CANAL[v.canal] ?? v.canal} · {v.tipo === 'comentario' ? 'comentario' : 'mensaje'}
                    </Link>
                    <Marca>{ESTADO_CONV[v.estado]}</Marca>
                  </li>
                ))}
                {!datos.conversaciones?.length && <li className="text-sm text-muted">Ninguna.</li>}
              </ul>
              <h3 className="font-mono text-2xs uppercase tracking-widest text-muted mb-3">Agregar nota</h3>
              <textarea value={nota} onChange={(e) => setNota(e.target.value)} rows={3} className={campo} placeholder="Solo la ve el equipo." />
              <Boton className="mt-3" disabled={accion.ocupado || !nota.trim()}
                onClick={async () => { if (await accion.correr(() => rpc('crm_nota', { p_contacto: id, p_texto: nota }))) setNota('') }}>
                Guardar nota
              </Boton>
              {accion.error && <div className="mt-4"><Aviso tono="error">{accion.error}</Aviso></div>}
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
