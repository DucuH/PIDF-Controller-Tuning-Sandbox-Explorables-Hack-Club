/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      colors: {
        ink: '#17211f',
        paper: '#f4f1ea',
        mint: '#dcebe4',
        blue: '#3976d4',
        amber: '#d39a32',
        purple: '#7b61b5',
        emerald: '#278a65',
      },
    },
  },
  plugins: [],
};
