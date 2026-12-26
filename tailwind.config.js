/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        paper: '#F5F3EC',
        surface: '#FFFFFF',
        ink: {
          DEFAULT: '#14231D',
          soft: '#3D4C45',
          muted: '#5B6962',
        },
        pine: {
          50: '#EEF7F2',
          100: '#D8EEE2',
          200: '#B3DCC8',
          300: '#82C3A5',
          400: '#4EA37F',
          500: '#2B8563',
          600: '#176A4E',
          700: '#0F553F',
          800: '#0D4434',
          900: '#0B382C',
        },
        amber: {
          50: '#FFF8E8',
          100: '#FDECC4',
          200: '#F9D98C',
          300: '#F3BE50',
          500: '#B8720A',
          700: '#7A4A06',
        },
        coral: {
          50: '#FDF1EE',
          100: '#F9DDD6',
          200: '#F2BDB1',
          500: '#C24B37',
          600: '#A63A28',
          700: '#842C1E',
        },
        line: '#E3E0D5',
        'line-strong': '#CFCBBD',
      },
      fontFamily: {
        sans: ['"Manrope Variable"', 'Manrope', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        display: ['"Fraunces Variable"', 'Fraunces', 'Georgia', 'serif'],
      },
      transitionTimingFunction: {
        DEFAULT: 'cubic-bezier(0.23, 1, 0.32, 1)',
        out: 'cubic-bezier(0.23, 1, 0.32, 1)',
      },
      transitionDuration: {
        DEFAULT: '150ms',
      },
    },
  },
  plugins: [],
};
