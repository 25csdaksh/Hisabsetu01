/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        primary: {
          DEFAULT: '#065F46',
          hover: '#047857',
          light: '#D1FAE5',
        },
        surface: 'rgb(var(--hs-surface) / <alpha-value>)',
        background: 'rgb(var(--hs-background) / <alpha-value>)',
        ink: {
          DEFAULT: 'rgb(var(--hs-ink) / <alpha-value>)',
          muted: 'rgb(var(--hs-ink-muted) / <alpha-value>)',
        },
      },
      fontFamily: {
        heading: ['Outfit', 'sans-serif'],
        sans: ['"Plus Jakarta Sans"', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
