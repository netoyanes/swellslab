import type { Metadata, Viewport } from 'next'
import { Instrument_Serif, Geist, DM_Mono } from 'next/font/google'
import './globals.css'

const display = Instrument_Serif({ subsets: ['latin'], weight: '400', style: ['normal', 'italic'], variable: '--font-display', display: 'swap' })
const sans = Geist({ subsets: ['latin'], variable: '--font-sans', display: 'swap' })
const mono = DM_Mono({ subsets: ['latin'], weight: ['400', '500'], variable: '--font-mono', display: 'swap' })

export const metadata: Metadata = {
  title: {
    default: 'Swells',
    template: '%s · Swells',
  },
  description: 'Portal de operación de Swells.',
  manifest: '/manifest.json',
  robots: { index: false, follow: false },
}

export const viewport: Viewport = {
  themeColor: '#0A1A1F',
  width: 'device-width',
  initialScale: 1,
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es" className={`${display.variable} ${sans.variable} ${mono.variable}`}>
      <body>{children}</body>
    </html>
  )
}
