// Tailwind Config - Earth, Harvest & Trust Editorial Design System
/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        canvas: '#F7F6F2',
        surface: '#FFFFFF',
        oat: '#EFECE4',
        hairline: '#E4E2DA',
        canopy: {
          DEFAULT: '#1B4332',
          hover: '#143326',
          tint: '#E8EFEA',
          verified: '#2D6A4F',
        },
        terracotta: {
          DEFAULT: '#B45309',
          hover: '#92400E',
          tint: '#FEF3E7',
        },
        loam: '#1C1F1D',
        muted: '#5A625E',
        status: {
          verified: '#2D6A4F',
          escrow: '#92400E',
          dispute: '#991B1B',
        },
        primary: {
          50: '#E8EFEA',
          100: '#D3E2D8',
          200: '#A9C6B4',
          300: '#7CA98E',
          400: '#4F8A68',
          500: '#2D6A4F',
          600: '#1B4332',
          700: '#143326',
          800: '#0F261C',
          900: '#0A1A13',
        },
        farmer: {
          bg: '#F7F6F2',
          text: '#1C1F1D',
          accent: '#1B4332',
        },
        buyer: {
          bg: '#F7F6F2',
          text: '#1C1F1D',
        },
        admin: {
          bg: '#F7F6F2',
          text: '#1C1F1D',
        },
      },
      fontFamily: {
        display: ['"Fraunces"', '"Instrument Serif"', 'Georgia', 'serif'],
        sans: ['"Plus Jakarta Sans"', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      fontSize: {
        'farmer-lg': ['1.125rem', { lineHeight: '1.65', fontWeight: '600' }],
        'farmer-xl': ['1.375rem', { lineHeight: '1.4', fontWeight: '600' }],
      },
      boxShadow: {
        'plane-1': '0 1px 2px rgba(28, 31, 29, 0.04)',
        'plane-2': '0 10px 25px -10px rgba(27, 67, 50, 0.12)',
      },
      transitionTimingFunction: {
        tactile: 'cubic-bezier(0.22, 1, 0.36, 1)',
      },
    },
  },
  plugins: [],
}
