'use client'
/* eslint-disable @typescript-eslint/no-explicit-any */
// Piezas compartidas del CRM: cuenta activa, lectura con tiempo real y elementos de interfaz.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { type J, fecha } from '@/lib/crm'
import { seccionActiva } from '@/components/studio/StudioNav'

const saludo = () => { const h = Number(new Intl.DateTimeFormat('es-MX', { hour: 'numeric', hour12: false, timeZone: 'America/Mazatlan' }).format(new Date())); return h < 12 ? 'Buenos días' : h < 19 ? 'Buenas tardes' : 'Buenas noches' }

let cliente: ReturnType<typeof createClient> | null = null
export const sb = () => (cliente ??= createClient())

/** Llama una RPC crm_* con la sesión de quien está viendo. Lanza el error en texto claro. */
export async function rpc<T = J>(nombre: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await sb().rpc(nombre, args)
  if (error) throw new Error(error.code === '42501' ? 'No tienes permiso en esta cuenta.' : error.message)
  return data as T
}

// ───── cuenta activa ─────
interface Cuenta { id: string; slug: string; nombre: string; principal: boolean; config: J; rol: string }
const Ctx = createContext<{ cuentas: Cuenta[]; cuenta: Cuenta | null; elegir: (id: string) => void; recargar: () => void; listo: boolean }>(
  { cuentas: [], cuenta: null, elegir: () => {}, recargar: () => {}, listo: false })
export const useCuenta = () => useContext(Ctx)

export function CrmMarco({ children }: { children: React.ReactNode }) {
  const [cuentas, setCuentas] = useState<Cuenta[]>([])
  const [id, setId] = useState<string | null>(null)
  const [listo, setListo] = useState(false)
  const [error, setError] = useState('')
  const pathname = usePathname()

  const cargar = useCallback(() => {
    rpc<{ cuentas: Cuenta[] }>('crm_inicio')
      .then((d) => {
        setCuentas(d.cuentas ?? [])
        const guardada = typeof window !== 'undefined' ? window.localStorage.getItem('crm_cuenta') : null
        setId((antes) => antes ?? (d.cuentas.find((c) => c.id === guardada)?.id ?? d.cuentas[0]?.id ?? null))
      })
      .catch((e) => setError(e.message))
      .finally(() => setListo(true))
  }, [])
  useEffect(cargar, [cargar])

  const cuenta = cuentas.find((c) => c.id === id) ?? null
  const elegir = (nuevo: string) => { setId(nuevo); window.localStorage.setItem('crm_cuenta', nuevo) }
  const seccion = seccionActiva(pathname)
  const titulo = pathname === '/studio' ? saludo() : seccion?.label ?? 'Swells'
  // (las páginas de /admin usan este mismo marco)

  return (
    <Ctx.Provider value={{ cuentas, cuenta, elegir, recargar: cargar, listo }}>
      <main className="max-w-screen-xl mx-auto px-4 sm:px-6 py-10 md:py-14">
        <div className="flex flex-wrap items-end justify-between gap-4 mb-10">
          <h1 className="font-display text-4xl md:text-5xl text-ink leading-none">{titulo}</h1>
          {cuentas.length > 1 && (
            <label className="text-sm text-muted">
              Cuenta{' '}
              <select value={id ?? ''} onChange={(e) => elegir(e.target.value)} className="ml-2 border border-border bg-surface px-3 py-2 text-sm text-ink">
                {cuentas.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
              </select>
            </label>
          )}
        </div>
        {error && <Aviso tono="error">{error}</Aviso>}
        {listo && !error && cuentas.length === 0
          ? <p className="text-sm text-muted">Tu usuario todavía no es miembro de ninguna cuenta del CRM.</p>
          : children}
      </main>
    </Ctx.Provider>
  )
}

// ───── leer con tiempo real ─────
/** Pide los datos, se suscribe a los cambios de esas tablas del esquema crm y, por si acaso, vuelve a pedir cada 30 s. */
export function useDatos<T = J>(cargar: (() => Promise<T>) | null, tablas: string[], clave: string) {
  const [datos, setDatos] = useState<T | null>(null)
  const [error, setError] = useState('')
  const [cargando, setCargando] = useState(true)
  const fn = useRef(cargar); fn.current = cargar
  const lista = tablas.join(',')

  const recargar = useCallback(async () => {
    if (!fn.current) return
    try { setDatos(await fn.current()); setError('') } catch (e) { setError((e as Error).message) } finally { setCargando(false) }
  }, [])

  useEffect(() => {
    if (!fn.current) return
    let vivo = true
    let espera: ReturnType<typeof setTimeout> | null = null
    setCargando(true)
    recargar()
    const pronto = () => { if (espera) clearTimeout(espera); espera = setTimeout(() => vivo && recargar(), 250) }
    const supabase = sb()
    let canal: ReturnType<typeof supabase.channel> | null = null
    ;(async () => {
      const { data } = await supabase.auth.getSession()
      if (!vivo) return
      if (data.session) await supabase.realtime.setAuth(data.session.access_token)
      canal = supabase.channel(`crm:${clave}:${Math.random().toString(36).slice(2)}`)
      for (const tabla of lista.split(',').filter(Boolean)) {
        const [esquema, nombre] = tabla.includes('.') ? tabla.split('.') : ['crm', tabla]
        canal.on('postgres_changes' as any, { event: '*', schema: esquema, table: nombre }, pronto)
      }
      canal.subscribe()
    })()
    const reloj = setInterval(recargar, 30000)
    const alVolver = () => document.visibilityState === 'visible' && recargar()
    document.addEventListener('visibilitychange', alVolver)
    return () => {
      vivo = false
      if (espera) clearTimeout(espera)
      clearInterval(reloj)
      document.removeEventListener('visibilitychange', alVolver)
      if (canal) supabase.removeChannel(canal)
    }
  }, [clave, lista, recargar])

  return { datos, error, cargando, recargar }
}

/** Ejecuta una acción y deja a la vista si falló. */
export function useAccion(despues?: () => void) {
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState('')
  const correr = useCallback(async (f: () => Promise<unknown>) => {
    setOcupado(true); setError('')
    try { await f(); despues?.(); return true } catch (e) { setError((e as Error).message); return false } finally { setOcupado(false) }
  }, [despues])
  return useMemo(() => ({ ocupado, error, setError, correr }), [ocupado, error, correr])
}

// ───── interfaz ─────
export const campo = 'w-full border border-border bg-surface px-3 py-2.5 text-base md:text-sm text-ink placeholder:text-muted focus:outline-none focus:border-sea'
export function Boton({ tono = 'ink', className = '', ...p }: React.ButtonHTMLAttributes<HTMLButtonElement> & { tono?: 'ink' | 'coral' | 'linea' | 'texto' }) {
  const estilos = {
    ink: 'px-5 py-3 bg-ink text-canvas hover:bg-deep',
    coral: 'px-5 py-3 bg-coral text-ink hover:brightness-95',
    linea: 'px-5 py-3 border border-ink/25 text-ink hover:border-ink',
    texto: 'py-2 text-muted hover:text-ink',
  }[tono]
  return <button type="button" {...p} className={`text-sm font-medium transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${estilos} ${className}`} />
}
export function Aviso({ tono = 'nota', children }: { tono?: 'nota' | 'error' | 'ok'; children: React.ReactNode }) {
  const c = { nota: 'border-border text-muted', error: 'border-red-300 text-red-700 bg-red-50', ok: 'border-sea/40 text-deep bg-foam' }[tono]
  return <p role={tono === 'error' ? 'alert' : undefined} className={`border px-4 py-3 text-sm mb-6 ${c}`}>{children}</p>
}
export function Marca({ children, tono = 'gris' }: { children: React.ReactNode; tono?: 'gris' | 'ink' | 'rojo' | 'verde' }) {
  const c = { gris: 'border-border text-muted', ink: 'border-etiqueta text-etiqueta', rojo: 'border-red-300 text-red-700', verde: 'border-sea text-sea' }[tono]
  return <span className={`inline-block border px-2 py-0.5 font-mono text-2xs uppercase tracking-widest whitespace-nowrap ${c}`}>{children}</span>
}
export function Estado({ cargando, error, vacio, children }: { cargando: boolean; error: string; vacio?: string | false; children: React.ReactNode }) {
  if (error) return <Aviso tono="error">{error}</Aviso>
  if (cargando) return <p className="text-sm text-muted">Cargando…</p>
  if (vacio) return <p className="text-sm text-muted">{vacio}</p>
  return <>{children}</>
}
export function Titulo({ children, extra }: { children: React.ReactNode; extra?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
      <h2 className="font-mono text-2xs uppercase tracking-widest text-muted">{children}</h2>
      {extra}
    </div>
  )
}
export function Volver({ href, children }: { href: string; children: React.ReactNode }) {
  return <Link href={href} className="inline-block font-mono text-2xs uppercase tracking-widest text-muted hover:text-ink mb-6">← {children}</Link>
}

/** Línea de tiempo de un contacto o de una oportunidad. */
export function Linea({ actividades }: { actividades: J[] }) {
  if (!actividades?.length) return <p className="text-sm text-muted">Todavía no hay actividad.</p>
  return (
    <ol className="border-l border-border ml-1">
      {actividades.map((a) => (
        <li key={a.id} className="relative pl-6 pb-6" data-actividad={a.tipo}>
          <span className="absolute -left-[4.5px] top-1.5 w-2 h-2 rounded-full bg-ink" />
          <p className="text-sm text-ink">{a.titulo}</p>
          {a.detalle?.texto && <p className="text-sm text-muted mt-1 whitespace-pre-wrap">{a.detalle.texto}</p>}
          {a.detalle?.motivo && <p className="text-sm text-muted mt-1">{a.detalle.motivo}</p>}
          {a.detalle?.enlace && <a href={a.detalle.enlace} target="_blank" rel="noreferrer" className="text-sm underline text-ink">Ver publicación</a>}
          <p className="font-mono text-2xs uppercase tracking-widest text-muted mt-1">
            {fecha(a.fecha)}
            {a.conversacion && <> · <Link className="hover:text-ink" href={`/studio/crm/bandeja/${a.conversacion}`}>Ver conversación</Link></>}
          </p>
        </li>
      ))}
    </ol>
  )
}
