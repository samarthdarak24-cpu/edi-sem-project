/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        background: {
          DEFAULT: '#F5F6EF',
          secondary: '#E7ECE2',
          pure: '#FFFFFF',
          dark: '#25382D',
          darkForest: '#1C2E24',
        },
        foreground: {
          DEFAULT: '#18221C',
          secondary: '#687268',
          muted: '#8A938A',
          light: '#F5F6EF',
        },
        brand: {
          dark: '#25382D',
          deep: '#25382D',
          primary: '#3F6B3F',
          fresh: '#9CCB45',
          light: '#E7ECE2',
          subtle: '#EEF3E8',
          accent: '#9CCB45',
        },
        lime: '#9CCB45',
        sage: '#E7ECE2',
        cream: '#F5F6EF',
        border: {
          subtle: 'rgba(30, 50, 30, 0.08)',
          DEFAULT: 'rgba(30, 50, 30, 0.12)',
          dark: 'rgba(255, 255, 255, 0.14)',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
        display: ['Manrope', 'Inter', 'system-ui', 'sans-serif'],
        mono: ['JetBrains Mono', 'monospace'],
      },
      letterSpacing: {
        tighter: '-0.04em',
        tight: '-0.03em',
        editorial: '-0.02em',
      },
      borderRadius: {
        '2xl': '1.25rem',
        '3xl': '1.75rem',
        '4xl': '2.25rem',
      },
      boxShadow: {
        'glass': '0 20px 60px rgba(30, 50, 30, 0.08)',
        'glass-hover': '0 28px 70px rgba(30, 50, 30, 0.14)',
        'card': '0 4px 24px rgba(37, 56, 45, 0.05)',
        'float': '0 24px 48px -12px rgba(37, 56, 45, 0.16)',
      },
      backdropBlur: {
        xs: '2px',
        glass: '20px',
      },
      animation: {
        'pulse-subtle': 'pulseDot 2s ease-in-out infinite',
        'float-slow': 'floatSlow 7s ease-in-out infinite',
        'float-reverse': 'floatReverse 8s ease-in-out infinite',
        'spin-slow': 'spinSlow 22s linear infinite',
      },
      keyframes: {
        floatSlow: {
          '0%, 100%': { transform: 'translateY(0px)' },
          '50%': { transform: 'translateY(-12px)' },
        },
        floatReverse: {
          '0%, 100%': { transform: 'translateY(0px)' },
          '50%': { transform: 'translateY(8px)' },
        },
        pulseDot: {
          '0%, 100%': { opacity: 0.5 },
          '50%': { opacity: 1 },
        },
        spinSlow: {
          to: { transform: 'rotate(360deg)' },
        },
      }
    },
  },
  plugins: [],
}
