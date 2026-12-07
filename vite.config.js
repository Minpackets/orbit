import { defineConfig } from "vite";
import { attachRooms } from "./server/rooms.js";

export default defineConfig({
  // Relative base so the build works from any subpath (e.g. GitHub Pages /orbit/).
  base: "./",
  plugins: [
    {
      name: "orbit-race-rooms",
      configureServer(server) {
        if (server.httpServer) attachRooms(server.httpServer);
      },
      configurePreviewServer(server) {
        attachRooms(server.httpServer);
      },
    },
  ],
});
