import { CrmMarco } from '@/components/crm/base'
import { Hoy } from '@/components/crm/Hoy'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Hoy' }

export default function StudioInicio() {
  return <CrmMarco><Hoy /></CrmMarco>
}
