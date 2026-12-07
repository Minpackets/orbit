import { createServer } from "node:http";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import sirv from "sirv";
import { attachRooms } from "./rooms.js";

const dist = fileURLToPath(new URL("../dist/", import.meta.url));
if (!existsSync(dist + "index.html"))
  throw new Error(
    "Build Orbit Snake with npm run build before starting the server.",
  );
const server = createServer(sirv(dist, { etag: true }));
attachRooms(server);
const port = Number(process.env.PORT || 4173);
server.listen(port, "0.0.0.0", () =>
  console.log("Orbit Snake is listening on port " + port),
);
