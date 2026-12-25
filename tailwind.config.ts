import type { Config } from 'tailwindcss'

const config: Config = {
  content: [
    './app/**/*.{ts,tsx}',
    './components/**/*.{ts,tsx}',
    './lib/**/*.{ts,tsx}',
  ],
  theme: {
    extend: {
      // Swells 2027. Coral es el único acento: nunca de fondo completo.
      colors: {
        canvas: '#FBF8F2',
        surface: '#FFFFFF',
        arena: '#F4EFE6',
        foam: '#DDEBE6',
        ink: '#0A1A1F',
        deep: '#0F3B46',
        sea: '#1E6F7A',
        coral: '#FF5B3A',
        etiqueta: '#B93A1E',
        muted: '#56676C',
        border: '#E2DACB',
        overlay: 'rgba(10,26,31,0.96)',
      },
      fontFamily: {
        display: ['var(--font-display)', 'Georgia', 'serif'],
        sans: ['var(--font-sans)', 'system-ui', 'sans-serif'],
        mono: ['var(--font-mono)', 'monospace'],
      },
      fontSize: {
        '2xs': ['0.72rem', { lineHeight: '1.1rem', letterSpacing: '0.04em' }],
      },
      letterSpacing: {
        widest: '0.12em',
      },
      transitionTimingFunction: {
        'out-expo': 'cubic-bezier(0.16, 1, 0.3, 1)',
      },
      keyframes: {
        'fade-up': {
          '0%': { opacity: '0', transform: 'translateY(12px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
      },
      animation: {
        'fade-up': 'fade-up 0.5s cubic-bezier(0.16, 1, 0.3, 1) both',
      },
    },
  },
  plugins: [require('@tailwindcss/typography')],
}

export default config
