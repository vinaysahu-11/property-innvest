/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'Inter', 'system-ui', 'sans-serif'],
      },
      colors: {
        brand: {
          950: '#042F2E',
          900: '#064E3B',
          800: '#065F46',
          700: '#0F766E',
          600: '#0D9488',
          500: '#10B981',
          400: '#34D399',
          100: '#D1FAE5',
          50: '#ECFDF5',
        },
        surface: {
          canvas: '#EEF6F4',
          card: '#FFFFFF',
          soft: '#F4FAF8',
        },
      },
      boxShadow: {
        card: '0 10px 30px -10px rgba(6, 78, 59, 0.12)',
        float: '0 16px 40px -12px rgba(6, 78, 59, 0.22)',
        dock: '0 -8px 30px rgba(6, 78, 59, 0.08)',
      },
    },
  },
  plugins: [],
};
