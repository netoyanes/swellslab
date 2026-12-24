import { redirect } from 'next/navigation'
import { requireStudio } from '@/lib/auth'
import { CrmMarco } from '@/components/crm/base'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'CRM' }

// Solo roles de estudio. Además, la base solo entrega datos de las cuentas donde el usuario es miembro.
export default async function CrmLayout({ children }: { children: React.ReactNode }) {
  try { await requireStudio() } catch { redirect('/login') }
  return <CrmMarco>{children}</CrmMarco>
}
