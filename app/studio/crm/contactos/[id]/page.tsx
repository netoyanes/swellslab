import { Contacto } from '@/components/crm/Contactos'

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return <Contacto id={id} />
}
