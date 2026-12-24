'use client'

import { Suspense, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'

const AVISOS: Record<string, string> = {
  acceso: 'Esa cuenta de Google no tiene acceso a este portal.',
  auth: 'No se pudo iniciar sesión. Intenta de nuevo.',
}

function Entrada() {
  const params = useSearchParams()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(AVISOS[params.get('error') ?? ''] ?? null)

  async function entrar() {
    setLoading(true)
    setError(null)
    const next = params.get('next')
    const destino = next && next.startsWith('/') && !next.startsWith('//') ? next : '/'
    const { error } = await createClient().auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(destino)}`,
        queryParams: { prompt: 'select_account' },
      },
    })
    if (error) {
      setError(`No se pudo abrir Google: ${error.message}`)
      setLoading(false)
    }
  }

  // Respaldo por si Google falla: la contraseña del usuario master. El servidor aplica el mismo candado.
  const router = useRouter()
  const [conClave, setConClave] = useState(false)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  async function entrarConClave(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    setError(null)
    const { error } = await createClient().auth.signInWithPassword({ email, password })
    if (error) { setError(`No se pudo entrar: ${error.message}`); setLoading(false); return }
    router.push('/')
    router.refresh()
  }
  const field = 'w-full bg-transparent border-b border-border pb-3 text-sm text-ink placeholder:text-muted/50 outline-none focus:border-ink transition-colors'

  return (
    <div className="space-y-5">
      <button type="button" onClick={entrar} disabled={loading}
        className="w-full py-3.5 bg-ink text-canvas text-2xs uppercase tracking-widest hover:bg-ink/90 disabled:opacity-40 transition-colors">
        {loading ? 'Abriendo Google…' : 'Entrar con Google'}
      </button>
      {error && <p role="alert" className="text-2xs text-red-500 text-center">{error}</p>}
      {conClave ? (
        <form onSubmit={entrarConClave} className="space-y-5 pt-6">
          <input type="email" aria-label="Correo electrónico" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" placeholder="tu@correo.com" className={field} />
          <input type="password" aria-label="Contraseña" value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="current-password" placeholder="Contraseña" className={field} />
          <button type="submit" disabled={loading || !email || !password} className="w-full py-3.5 border border-ink text-ink text-2xs uppercase tracking-widest disabled:opacity-40">Entrar con contraseña</button>
        </form>
      ) : (
        <button type="button" onClick={() => setConClave(true)} className="w-full text-center text-2xs uppercase tracking-widest text-muted hover:text-ink transition-colors">
          Usar contraseña
        </button>
      )}
    </div>
  )
}

export default function LoginPage() {
  return (
    <main className="min-h-screen bg-canvas flex flex-col items-center justify-center px-6">
      <div className="w-full max-w-sm animate-fade-up">
        <div className="mb-14 text-center">
          <span className="font-mono text-xl tracking-[0.22em] uppercase select-none" style={{ color: '#333232' }}>Swells Lab</span>
        </div>
        <Suspense><Entrada /></Suspense>
      </div>
    </main>
  )
}
