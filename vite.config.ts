import { defineConfig } from "vite";
import solid from "vite-plugin-solid";

export default defineConfig({
  plugins: [solid()],
  server: {
    port: 5173,
    proxy: {
      "/api": "http://localhost:3100",
      "/webhook": "http://localhost:3100"
    }
  },
  build: {
    target: "esnext"
  }
});
