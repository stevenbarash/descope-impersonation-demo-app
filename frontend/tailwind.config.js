/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Syne', 'sans-serif'],
        mono: ['JetBrains Mono', 'monospace'],
      },
      colors: {
        descope: {
          blue: '#4F7EFF',
          dark: '#060B14',
          surface: '#0C1422',
          hover: '#0F1A2E',
          border: '#1A2840',
          'border-raised': '#253A58',
          muted: '#607A99',
          dim: '#4A6080',
          text: '#E2EAF8',
          secondary: '#7A96B8',
          amber: '#F0922A',
        },
      },
    },
  },
  plugins: [],
};
