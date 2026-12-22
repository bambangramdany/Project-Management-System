/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./src/**/*.{js,jsx,ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['var(--font-jakarta)', 'ui-sans-serif', 'system-ui', '-apple-system', 'sans-serif'],
      },
      // Teks abu-abu dibuat lebih gelap agar lolos kontras WCAG AA (4.5:1) di latar putih dan latar terang.
      // Hanya berlaku untuk text-gray-*; border, bg, dan ikon fill tetap pakai warna gray bawaan.
      textColor: {
        gray: {
          300: '#636A77',
          400: '#636A77',
          500: '#565D6A',
        },
      },
      colors: {
        // Warna brand Watermark dari logo di watermark.co.id: biru tua #25536A dan navy #0C2532.
        brand: {
          DEFAULT: '#25536A',
          50:  '#F1F6F8',
          100: '#E0EAF0',
          200: '#C2D5E0',
          300: '#96B6C8',
          400: '#5F8BA4',
          500: '#3A6B86',
          600: '#25536A',
          700: '#1D4457',
          800: '#163646',
          900: '#0C2532',
        },
        ink: {
          DEFAULT: '#0C2532',
          50:  '#F1F6F8',
          100: '#E0EAF0',
          200: '#C2D5E0',
          300: '#96B6C8',
          400: '#5F8BA4',
          500: '#3A6B86',
          600: '#25536A',
          700: '#163646',
          800: '#0C2532',
          900: '#081A24',
        },
        surface: '#F6F6F6',
        eo: {
          50:  '#EFF6FF',
          100: '#DBEAFE',
          400: '#60A5FA',
          500: '#3B82F6',
          600: '#2563EB',
        },
        ph: {
          50:  '#FFFBEB',
          100: '#FEF3C7',
          400: '#FBBF24',
          500: '#F59E0B',
          600: '#D97706',
        },
      },
    },
  },
  plugins: [],
}
