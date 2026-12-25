'use client'
import Link from 'next/link'
import { type J, fecha } from '@/lib/crm'
import { Estado, Titulo, rpc, useCuenta, useDatos } from './base'

const ABIERTAS = ['nueva', 'vista', 'en_conversacion']

/** Inicio: qué te espera hoy y qué falta conectar. Una sola acción en coral: la más urgente. */
export function Hoy() {
  const { cuenta } = useCuenta()
  const id = cuenta?.id
  const tablero = useDatos<J>(id ? () => rpc('crm_tablero', { p_cuenta: id }) : null, ['oportunidades', 'aprobaciones', 'conversaciones'], 'hoy-t:' + id)
  const piezas = useDatos<J[]>(id ? () => rpc('crm_piezas', { p_cuenta: id }) : null, ['piezas', 'publicaciones'], 'hoy-p:' + id)
  const canales = useDatos<J[]>(id ? () => rpc('crm_canales', { p_cuenta: id }) : null, [], 'hoy-c:' + id)
  const fichas = useDatos<J[]>(id ? () => rpc('crm_fichas', { p_cuenta: id }) : null, [], 'hoy-f:' + id)

  const porAprobar = tablero.datos?.pendientes ?? 0
  const porAtender = tablero.datos?.por_atender ?? 0
  const abiertas = (tablero.datos?.oportunidades ?? []).filter((o: J) => ABIERTAS.includes(o.etapa)).length
  const programadas = (piezas.datos ?? [])
    .flatMap((p) => (p.publicaciones ?? []).filter((u: J) => u.estado === 'programada').map((u: J) => ({ ...u, tema: p.tema ?? p.nombre })))
    .sort((a, b) => +new Date(a.programada_para) - +new Date(b.programada_para))
  const activo = (tipo: string) => (canales.datos ?? []).some((c) => c.tipo === tipo && c.estado === 'activo')

  const tarjetas = [
    { n: porAprobar, uno: 'cosa por aprobar', varios: 'cosas por aprobar', nada: 'Nada por aprobar', href: '/studio/crm/aprobaciones', ir: 'Revisar' },
    { n: porAtender, uno: 'conversación te espera', varios: 'conversaciones te esperan', nada: 'Nadie espera respuesta', href: '/studio/crm/bandeja', ir: 'Contestar' },
    { n: abiertas, uno: 'oportunidad abierta', varios: 'oportunidades abiertas', nada: 'Sin oportunidades abiertas', href: '/studio/crm', ir: 'Ver tablero' },
  ]
  const urgente = tarjetas.findIndex((t) => t.n > 0 && t.href !== '/studio/crm')
  const pasos = [
    { hecho: activo('instagram') || activo('facebook'), texto: 'Conectar Facebook e Instagram' },
    { hecho: activo('figma'), texto: 'Conectar Figma para programar contenido' },
    { hecho: (fichas.datos ?? []).length > 0, texto: 'Cargar una ficha con lo que el asistente puede decir' },
  ]
  const faltan = pasos.filter((p) => !p.hecho)

  return (
    <Estado cargando={tablero.cargando || !cuenta} error={tablero.error}>
      <ul className="grid gap-4 md:grid-cols-3 mb-12">
        {tarjetas.map((t, i) => (
          <li key={t.href}>
            <Link href={t.href} data-hoy={t.href}
              className="group flex h-full flex-col justify-between border border-border bg-surface p-6 hover:border-ink transition-colors">
              <div>
                <p className={`font-display text-6xl leading-none tabular-nums ${t.n ? 'text-ink' : 'text-muted/50'}`}>{t.n}</p>
                <p className="mt-3 text-base text-ink">{t.n === 0 ? t.nada : t.n === 1 ? t.uno : t.varios}</p>
              </div>
              <span className={`mt-6 inline-block self-start text-sm font-medium ${i === urgente ? 'bg-coral text-ink px-4 py-2.5' : 'text-muted group-hover:text-ink'}`}>
                {t.ir} →
              </span>
            </Link>
          </li>
        ))}
      </ul>

      <div className="grid gap-12 lg:grid-cols-2">
        <section>
          <Titulo extra={<Link href="/studio/crm/publicar" className="text-sm text-muted hover:text-ink">Ver todo →</Link>}>Próximas publicaciones</Titulo>
          {programadas.length === 0
            ? <p className="text-sm text-muted">Nada programado. Lo que apruebes en Publicar aparece aquí.</p>
            : (
              <ol className="border border-border bg-surface divide-y divide-border">
                {programadas.slice(0, 5).map((u) => (
                  <li key={u.tema + u.red + u.programada_para} className="px-5 py-3.5 flex flex-wrap items-baseline gap-x-4">
                    <span className="font-mono text-xs uppercase text-etiqueta w-40">{fecha(u.programada_para)}</span>
                    <span className="text-sm text-ink">{u.tema}</span>
                    <span className="text-sm text-muted capitalize">{u.red}</span>
                  </li>
                ))}
              </ol>
            )}
        </section>

        {faltan.length > 0 && (
          <section>
            <Titulo extra={<Link href="/studio/crm/conexiones" className="text-sm text-muted hover:text-ink">Ir a Conexiones →</Link>}>Para dejarlo listo</Titulo>
            <ul className="border border-border bg-surface divide-y divide-border">
              {pasos.map((p) => (
                <li key={p.texto} className="px-5 py-3.5 flex items-center gap-3 text-sm">
                  <span aria-hidden className={`inline-flex w-5 h-5 items-center justify-center rounded-full border text-xs ${p.hecho ? 'bg-sea border-sea text-canvas' : 'border-border text-transparent'}`}>✓</span>
                  <span className={p.hecho ? 'text-muted line-through' : 'text-ink'}>{p.texto}</span>
                  <span className="sr-only">{p.hecho ? '(hecho)' : '(pendiente)'}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </Estado>
  )
}
