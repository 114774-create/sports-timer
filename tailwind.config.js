/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Noto Sans TC"', '"PingFang TC"', '"Microsoft JhengHei"', 'system-ui', 'sans-serif'],
        mono: ['ui-monospace', '"SF Mono"', 'Menlo', 'Consolas', 'monospace'],
      },
      keyframes: {
        pop: {
          '0%': { transform: 'scale(1)', filter: 'brightness(1)' },
          '35%': { transform: 'scale(0.93)', filter: 'brightness(1.6)' },
          '100%': { transform: 'scale(1)', filter: 'brightness(1)' },
        },
        flash: {
          '0%': { backgroundColor: '#fcd34d', transform: 'scale(1.04)' },
          '60%': { backgroundColor: '#fde68a', transform: 'scale(1)' },
          '100%': { backgroundColor: 'transparent' },
        },
      },
      animation: { pop: 'pop 0.4s ease-out', flash: 'flash 1.1s ease-out' },
    },
  },
  plugins: [],
};
