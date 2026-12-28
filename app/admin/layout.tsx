import { redirect } from 'next/navigation'
import { getProfile } from '@/lib/auth'
import { isMaster } from '@/lib/roles'
import { StudioNav } from '@/components/studio/StudioNav'
import { CrmMarco } from '@/components/crm/base'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Admin', robots: { index: false, follow: false } }

// Solo para quien dirige la cuenta. Además, la base solo entrega datos de las cuentas donde el usuario es miembro.
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const profile = await getProfile()
  if (!profile) redirect('/login?next=/admin/cola')
  if (!isMaster(profile.role)) redirect('/')
  return (
    <>
      <StudioNav />
      <div className="pt-14 min-h-screen bg-canvas"><CrmMarco>{children}</CrmMarco></div>
    </>
  )
}
