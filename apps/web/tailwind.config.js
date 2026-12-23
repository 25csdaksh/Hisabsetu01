/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        primary: {
          DEFAULT: 'rgb(var(--hs-primary) / <alpha-value>)',
          hover: 'rgb(var(--hs-primary-hover) / <alpha-value>)',
          light: 'rgb(var(--hs-accent-mint) / <alpha-value>)',
        },
        surface: {
          DEFAULT: 'rgb(var(--hs-surface) / <alpha-value>)',
          muted: 'rgb(var(--hs-surface-muted) / <alpha-value>)',
        },
        background: 'rgb(var(--hs-background) / <alpha-value>)',
        border: 'rgb(var(--hs-border) / <alpha-value>)',
        ink: {
          DEFAULT: 'rgb(var(--hs-ink) / <alpha-value>)',
          muted: 'rgb(var(--hs-ink-muted) / <alpha-value>)',
        },
        success: '#16834A',
        warning: '#D99A32',
        danger: '#D84C4C',
      },
      fontFamily: {
        heading: ['Outfit', 'sans-serif'],
        sans: ['"Plus Jakarta Sans"', 'sans-serif'],
      },
      boxShadow: {
        card: '0 1px 2px 0 rgba(18, 61, 50, 0.04), 0 1px 3px 0 rgba(18, 61, 50, 0.03)',
        elevated: '0 8px 24px -4px rgba(18, 61, 50, 0.08)',
      },
    },
  },
  plugins: [],
};
