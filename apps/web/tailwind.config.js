/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        primary: {
          DEFAULT: 'rgb(var(--hs-navy) / <alpha-value>)',
          hover: 'rgb(var(--hs-navy-secondary) / <alpha-value>)',
          light: 'rgb(var(--hs-light-blue) / <alpha-value>)',
        },
        navy: {
          DEFAULT: '#14243D',
          deep: '#0B172A',
          secondary: '#243B5A',
        },
        accent: {
          blue: '#9DB9DC',
          light: '#EAF0F7',
        },
        surface: {
          DEFAULT: 'rgb(var(--hs-surface) / <alpha-value>)',
          muted: 'rgb(var(--hs-background-secondary) / <alpha-value>)',
        },
        background: 'rgb(var(--hs-background) / <alpha-value>)',
        border: 'rgb(var(--hs-border) / <alpha-value>)',
        ink: {
          DEFAULT: 'rgb(var(--hs-ink) / <alpha-value>)',
          muted: 'rgb(var(--hs-ink-muted) / <alpha-value>)',
        },
        success: '#25845A',
        warning: '#D99A32',
        danger: '#D84C4C',
      },
      fontFamily: {
        heading: ['Outfit', 'sans-serif'],
        sans: ['"Plus Jakarta Sans"', 'sans-serif'],
      },
      boxShadow: {
        card: '0 1px 2px 0 rgba(20, 36, 61, 0.04), 0 1px 3px 0 rgba(20, 36, 61, 0.03)',
        elevated: '0 10px 28px -6px rgba(11, 23, 42, 0.14)',
      },
    },
  },
  plugins: [],
};
