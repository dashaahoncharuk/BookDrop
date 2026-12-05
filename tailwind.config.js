/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./*.html",
    "./js/**/*.js"
  ],

  darkMode: 'class',

  theme: {
    extend: {
      colors: {
        brand: {
          bg: '#121212',
          surface: '#18181B',
          raised: '#27272A',
          border: '#3F3F46',
          primary: '#4F46E5',
          violet: '#6366F1',
          mint: '#10B981',
        }
      },

      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
        display: ['Raleway', 'sans-serif'],
      }
    }
  },

  plugins: [],
}