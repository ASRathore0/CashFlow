/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,jsx,ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
      },
      colors: {
        brand: {
          50: '#eefbf6',
          100: '#d5f5e7',
          200: '#aeebd3',
          300: '#7adab8',
          400: '#42c299',
          500: '#1ea67e',
          600: '#128666',
          700: '#0f6b53',
          800: '#0f5544',
          900: '#0d4639',
          950: '#062720',
        },
        navy: {
          800: '#162033',
          900: '#0f172a',
          950: '#090e1a',
        },
      },
      boxShadow: {
        soft: '0 2px 15px -3px rgba(15, 23, 42, 0.06), 0 4px 6px -4px rgba(15, 23, 42, 0.04)',
        card: '0 1px 3px 0 rgba(15, 23, 42, 0.05), 0 1px 2px -1px rgba(15, 23, 42, 0.05)',
      },
    },
  },
  plugins: [],
};
