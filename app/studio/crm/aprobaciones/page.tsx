import { redirect } from 'next/navigation'

// Hay una sola cola: todo lo que espera tu aprobación vive en /admin/cola.
export default function Page() {
  redirect('/admin/cola')
}
