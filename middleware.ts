import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import { SOLO_ROL } from '@/lib/roles'
import { GUARDADAS } from '@/lib/flags'

export async function middleware(request: NextRequest) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY

  if (!supabaseUrl || !supabaseKey) {
    return NextResponse.next({ request })
  }

  let res = NextResponse.next({ request })

  try {
    const supabase = createServerClient(supabaseUrl, supabaseKey, {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet: { name: string; value: string; options?: Record<string, unknown> }[]) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
          res = NextResponse.next({ request })
          cookiesToSet.forEach(({ name, value, options }) =>
            res.cookies.set(name, value, options as Parameters<typeof res.cookies.set>[2]),
          )
        },
      },
    })

    const { data: { user } } = await supabase.auth.getUser()
    const { pathname } = request.nextUrl

    // Public routes — no auth needed
    if (
      pathname.startsWith('/preview/') ||
      pathname.startsWith('/q/') ||
      pathname.startsWith('/pago/') ||
      pathname.startsWith('/api/stripe/')
    ) return res

    const isAdmin = pathname === '/admin' || pathname.startsWith('/admin/')
    const isStudio = pathname.startsWith('/studio') || isAdmin
    const isClient = pathname.startsWith('/c/')

    if ((isStudio || isClient) && !user) {
      const url = request.nextUrl.clone()
      url.pathname = '/login'
      url.searchParams.set('next', pathname)
      return NextResponse.redirect(url)
    }

    if ((isStudio || isClient) && user) {
      const { data } = await supabase
        .from('profiles')
        .select('role')
        .eq('id', user.id)
        .single()
      const role = (data as { role?: string } | null)?.role
      // Portal cerrado: solo entra el rol indicado, también a las páginas de cliente.
      if (SOLO_ROL && role !== SOLO_ROL) {
        const url = request.nextUrl.clone()
        url.pathname = '/login'
        url.search = ''
        url.searchParams.set('error', 'acceso')
        return NextResponse.redirect(url)
      }
      if (!isStudio) return res
      if (!isAdmin && GUARDADAS.includes(pathname.split('/')[2] ?? '')) {
        const url = request.nextUrl.clone()
        url.pathname = '/studio'
        url.search = ''
        return NextResponse.redirect(url)
      }
      if (!role || !['master', 'staff', 'admin'].includes(role)) {
        const url = request.nextUrl.clone()
        url.pathname = '/'
        return NextResponse.redirect(url)
      }
    }
  } catch {
    // If the session can't be checked, private areas stay closed.
    const { pathname } = request.nextUrl
    if (pathname.startsWith('/studio') || pathname.startsWith('/admin') || pathname.startsWith('/c/')) {
      const url = request.nextUrl.clone()
      url.pathname = '/login'
      url.search = ''
      url.searchParams.set('next', pathname)
      return NextResponse.redirect(url)
    }
    return NextResponse.next({ request })
  }

  return res
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)'],
}
