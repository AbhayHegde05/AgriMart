// Tailwind Config - Portal Theme System
// Every portal color below resolves through the CSS custom properties defined
// per mode in src/index.css ([data-portal="buyer|farmer|admin"]):
//   --bg-canvas / --bg-surface / --bg-surface-alt   (hex + rgb triplet mirrors)
//   --text-primary / --text-secondary               (hex + triplet mirrors)
//   --border-subtle, --accent-primary, --accent-secondary, --accent-ink
// Legacy token names (canvas, surface, oat, loam, muted, hairline, canopy,
// terracotta, status-*) are kept so existing classes follow the active portal.
/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        canvas: 'rgb(var(--canvas, 250 250 250) / <alpha-value>)',
        surface: 'rgb(var(--surface, 255 255 255) / <alpha-value>)',
        oat: 'rgb(var(--oat, 241 243 245) / <alpha-value>)',
        hairline: 'rgb(var(--hairline, 229 231 235) / <alpha-value>)',
        scrim: 'rgb(var(--scrim, 17 24 39) / <alpha-value>)',
        canopy: {
          DEFAULT: 'rgb(var(--canopy, 27 67 50) / <alpha-value>)',
          hover: 'rgb(var(--canopy-hover, 20 51 38) / <alpha-value>)',
          tint: 'rgb(var(--canopy-tint, 230 238 233) / <alpha-value>)',
          verified: 'rgb(var(--canopy-verified, 27 67 50) / <alpha-value>)',
        },
        terracotta: {
          DEFAULT: 'rgb(var(--terracotta, 180 83 9) / <alpha-value>)',
          hover: 'rgb(var(--terracotta-hover, 146 64 14) / <alpha-value>)',
          tint: 'rgb(var(--terracotta-tint, 253 240 225) / <alpha-value>)',
        },
        accent: {
          primary: 'var(--accent-primary)',
          secondary: 'var(--accent-secondary)',
          ink: 'rgb(var(--on-accent, 255 255 255) / <alpha-value>)',
        },
        loam: 'rgb(var(--loam, 17 24 39) / <alpha-value>)',
        muted: 'rgb(var(--muted, 75 85 99) / <alpha-value>)',
        status: {
          verified: 'rgb(var(--status-verified, 27 67 50) / <alpha-value>)',
          escrow: 'rgb(var(--status-escrow, 180 83 9) / <alpha-value>)',
          dispute: 'rgb(var(--status-dispute, 153 27 27) / <alpha-value>)',
          'verified-tint': 'rgb(var(--status-verified-tint, 230 238 233) / <alpha-value>)',
          'escrow-tint': 'rgb(var(--status-escrow-tint, 253 240 225) / <alpha-value>)',
          'dispute-tint': 'rgb(var(--status-dispute-tint, 253 242 242) / <alpha-value>)',
        },
      },
      fontFamily: {
        display: ['"Fraunces"', 'Georgia', 'serif'],
        sans: ['"Plus Jakarta Sans"', '"Noto Sans Devanagari"', '"Noto Sans Kannada"', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      fontSize: {
        'farmer-lg': ['1.125rem', { lineHeight: '1.65', fontWeight: '600' }],
        'farmer-xl': ['1.375rem', { lineHeight: '1.4', fontWeight: '600' }],
      },
      boxShadow: {
        'plane-1': 'var(--shadow-card, 0 1px 2px rgba(17, 24, 39, 0.05))',
        'plane-2': 'var(--shadow-lift, 0 10px 25px -12px rgba(17, 24, 39, 0.18))',
      },
      transitionTimingFunction: {
        tactile: 'cubic-bezier(0.22, 1, 0.36, 1)',
      },
    },
  },
  plugins: [],
}
