import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./src/**/*.{js,ts,jsx,tsx,mdx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          50: '#eef7f4',
          100: '#d5ece4',
          600: '#0f766e',
          700: '#0d5e58',
          900: '#113331',
        },
      },
    },
  },
  plugins: [],
};

export default config;
