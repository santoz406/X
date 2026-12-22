/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Inter"', '"Segoe UI"', "-apple-system", "BlinkMacSystemFont", "sans-serif"],
      },
      colors: {
        bg: "#18181b",
        card: "#202024",
        hover: "#27272c",
        input: "#121215",
        border: "#2e2e33",
        "border-strong": "#3f3f46",
        ink: "#f4f4f5",
        "ink-2": "#a1a1aa",
        muted: "#71717a",
        accent: "#3b82f6",
        ok: "#22c55e",
      },
    },
  },
  plugins: [],
};
