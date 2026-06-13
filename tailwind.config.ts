import type { Config } from "tailwindcss";

export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: "#172126",
        mist: "#f6f8f5",
        moss: "#5a7654",
        ember: "#d96f32",
        skyglass: "#d9e9ef"
      },
      boxShadow: {
        soft: "0 18px 45px rgba(23, 33, 38, 0.08)"
      }
    }
  },
  plugins: []
} satisfies Config;
