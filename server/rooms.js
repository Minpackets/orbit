import { networkInterfaces } from "node:os";
import { randomBytes } from "node:crypto";
import { WebSocketServer, WebSocket } from "ws";
import { createRace } from "../src/race-engine.js";

export function attachRooms(server) {
  const rooms = new Map();
  const sockets = new WebSocketServer({
    noServer: true,
    maxPayload: 1024,
    perMessageDeflate: false,
  });
  const send = (socket, data) => {
    // Skip replaceable snapshots under backpressure. Results and progress
    // still have to reach the player even if the final frame is skipped.
    if (socket.readyState === WebSocket.OPEN && (data.type !== "frame" || socket.bufferedAmount < 65536))
      socket.send(JSON.stringify(data));
  };
  let tick = 0;
  const timer = setInterval(() => {
    tick++;
    for (const race of rooms.values()) race.tick();
    if (tick % 900 === 0)
      for (const socket of sockets.clients) {
        if (
          !socket.alive ||
          (!socket.room && Date.now() - socket.opened > 60000)
        )
          socket.terminate();
        else {
          socket.alive = false;
          socket.ping();
        }
      }
  }, 1000 / 30);
  sockets.on("connection", (socket, req) => {
    let lanAddress;
    if (
      /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(req.headers.host || "")
    ) {
      const interfaces = networkInterfaces();
      lanAddress = [
        ...(interfaces.en0 || []),
        ...Object.values(interfaces).flat(),
      ].find((entry) => entry?.family === "IPv4" && !entry.internal)?.address;
    }
    socket.alive = true;
    socket.opened = Date.now();
    socket.on("pong", () => (socket.alive = true));
    socket.on("error", () => socket.terminate());
    let windowStart = 0,
      messages = 0;
    socket.on("message", (bytes) => {
      if (Date.now() - windowStart > 1000) {
        windowStart = Date.now();
        messages = 0;
      }
      if (++messages > 80) return socket.close(1008);
      let msg;
      try {
        msg = JSON.parse(bytes);
      } catch {
        return socket.close(1007);
      }
      if (!msg || typeof msg !== "object") return;
      let room = socket.room;
      if (!room) {
        if (msg.type === "create" && rooms.size < 128) {
          let code;
          do {
            code = randomBytes(3).toString("hex").toUpperCase();
          } while (rooms.has(code));
          room = createRace(code, msg.map, send, msg.mode, msg.seed);
          rooms.set(code, room);
          socket.roomCode = code;
        } else if (msg.type === "join") {
          socket.roomCode = String(msg.code).toUpperCase();
          room = rooms.get(socket.roomCode);
        }
        if (!room) {
          send(socket, { type: "error", message: "Room unavailable. Check the code." });
        } else if (room.add(socket, lanAddress, msg.protocol ?? 1, msg.playerId, msg.profile)) {
          socket.room = room;
        } else if (!room.size) {
          rooms.delete(socket.roomCode);
        }
        return;
      }
      room.input(socket, msg);
    });
    socket.on("close", () => {
      const room = socket.room;
      if (!room) return;
      room.remove(socket);
      if (!room.size) rooms.delete(socket.roomCode);
    });
  });
  const upgrade = (req, socket, head) => {
    if (req.url?.split("?")[0] !== "/race") return;
    sockets.handleUpgrade(req, socket, head, (ws) =>
      sockets.emit("connection", ws, req),
    );
  };
  server.on("upgrade", upgrade);
  server.once("close", () => {
    clearInterval(timer);
    server.off("upgrade", upgrade);
    for (const ws of sockets.clients) ws.terminate();
    sockets.close();
  });
}
