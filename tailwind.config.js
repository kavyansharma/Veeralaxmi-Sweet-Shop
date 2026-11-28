/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        ivory: {
          DEFAULT: '#F8F1E5',
          light: '#FCF8F1',
          dark: '#EFE4D0',
        },
        maroon: {
          DEFAULT: '#651D2B',
          light: '#7E2738',
          dark: '#42131D',
        },
        burgundy: {
          DEFAULT: '#42131D',
          deep: '#2D0C13',
        },
        gold: {
          DEFAULT: '#B18A45',
          light: '#C9A767',
          pale: '#DFC797',
          dark: '#8C6B2F',
        },
        umber: {
          DEFAULT: '#765B45',
          dark: '#4E3A2B',
          light: '#947862',
        },
      },
      fontFamily: {
        serif: ['"Cormorant Garamond"', '"Playfair Display"', 'Georgia', 'serif'],
        display: ['"Playfair Display"', '"Cormorant Garamond"', 'Georgia', 'serif'],
        sans: ['"Inter"', '"Lato"', 'system-ui', 'sans-serif'],
      },
      boxShadow: {
        heritage: '0 10px 30px -10px rgba(66, 19, 29, 0.14)',
        'heritage-lg': '0 20px 50px -15px rgba(66, 19, 29, 0.22)',
        gold: '0 8px 24px -6px rgba(177, 138, 69, 0.28)',
      },
      backgroundImage: {
        'kolam-subtle':
          "radial-gradient(circle at 1px 1px, rgba(177, 138, 69, 0.14) 1px, transparent 0)",
      },
    },
  },
  plugins: [],
};

