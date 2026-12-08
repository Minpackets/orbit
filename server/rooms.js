import { networkInterfaces } from "node:os";
import { randomBytes } from "node:crypto";
import { WebSocketServer, WebSocket } from "ws";
import {
  GOAL,
  EFFECTS,
  catchRadius,
  reward,
  touchesShoal,
} from "../src/race-rules.js";

const dt = 1 / 30;
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
function home(p) {
  const a = (p.slot * Math.PI) / 2;
  Object.assign(p, {
    x: 17 * Math.sin(a),
    y: -2,
    z: 17 * Math.cos(a),
    yaw: -a,
    pitch: 0,
    sx: 0,
    sy: 0,
  });
  p.life++;
}

export function attachRooms(server) {
  const rooms = new Map();
  const sockets = new WebSocketServer({
    noServer: true,
    maxPayload: 1024,
    perMessageDeflate: false,
  });
  const send = (socket, data) => {
    if (socket.readyState === WebSocket.OPEN && socket.bufferedAmount < 65536)
      socket.send(JSON.stringify(data));
  };
  function publish(room, type, fields) {
    for (const socket of room.players.keys()) send(socket, { type, ...fields });
  }
  function lobby(room) {
    publish(room, "lobby", {
      phase: room.phase,
      host: room.host,
      members: [...room.players.values()].map((p) => p.slot),
      winner: room.winner,
    });
  }
  function snapshot(room) {
    publish(room, "frame", {
      players: [...room.players.values()].map((p) => ({
        slot: p.slot,
        x: p.x,
        y: p.y,
        z: p.z,
        yaw: p.yaw,
        pitch: p.pitch,
        life: p.life,
        score: p.score,
        catches: p.catches,
        effect: p.effect,
        remaining: Math.ceil(p.time),
      })),
    });
  }
  function randomSpot(room, item) {
    for (;;) {
      const r = 26 * Math.sqrt(Math.random()),
        a = Math.random() * 2 * Math.PI;
      const spot = {
        x: r * Math.cos(a),
        y: Math.random() * 13 - 7,
        z: r * Math.sin(a),
      };
      if (
        !touchesShoal(spot, 2) &&
        room.items.every((o) => o === item || distance(spot, o) > 3) &&
        [...room.players.values()].every((p) => distance(spot, p) > 5)
      )
        return spot;
    }
  }
  function start(room) {
    room.items = [];
    room.phase = "playing";
    room.winner = null;
    for (const p of room.players.values()) {
      home(p);
      Object.assign(p, { score: 0, catches: 0, effect: null, time: 0 });
      for (const [kind, d] of [
        ["magnet", 4],
        ["apple", 10],
      ]) {
        room.items.push({
          id: room.items.length,
          kind,
          x: p.x + Math.sin(p.yaw) * d,
          y: p.y,
          z: p.z - Math.cos(p.yaw) * d,
        });
      }
    }
    for (const kind of [
      "pear",
      "mandarin",
      "apple",
      "pear",
      "double",
      "double",
      "sprint",
      "sprint",
    ])
      room.items.push({ id: room.items.length, kind, ...randomSpot(room) });
    lobby(room);
    publish(room, "items", { items: room.items });
    snapshot(room);
  }
  function step(room) {
    for (const p of room.players.values()) {
      p.yaw += p.sx * 1.65 * dt;
      p.pitch = clamp(p.pitch - p.sy * 1.22 * dt, -1.35, 1.35);
      const travel = (6.6 + 0.12 * Math.min(p.catches, 12)) * dt * (p.effect === "sprint" ? 1.55 : 1);
      p.x += Math.sin(p.yaw) * Math.cos(p.pitch) * travel;
      p.z -= Math.cos(p.yaw) * Math.cos(p.pitch) * travel;
      p.y += Math.sin(p.pitch) * travel;
      p.time = Math.max(0, p.time - dt);
      if (!p.time) p.effect = null;
      if (
        Math.hypot(p.x, p.z) > 36 ||
        Math.abs(p.y) > 11.4 ||
        touchesShoal(p, 0.4)
      ) {
        home(p);
        p.score = Math.max(0, p.score - 10);
        p.effect = null;
        p.time = 0;
        continue;
      }
      for (const item of room.items) {
        const power = EFFECTS[item.kind];
        if (distance(p, item) > (power ? 1.35 : catchRadius(p.effect)))
          continue;
        let points = 0;
        if (power) {
          p.effect = item.kind;
          p.time = power.duration;
        } else {
          points = reward(10, p.effect);
          p.score += points;
          p.catches++;
        }
        Object.assign(item, randomSpot(room, item));
        publish(room, "pickup", {
          slot: p.slot,
          kind: item.kind,
          points,
          item,
        });
        if (p.score >= GOAL) {
          room.phase = "finished";
          room.winner = p.slot;
          snapshot(room);
          lobby(room);
          return;
        }
      }
    }
  }
  let tick = 0;
  const timer = setInterval(() => {
    tick++;
    for (const room of rooms.values())
      if (room.phase === "playing") {
        step(room);
        if (!(tick % 2)) snapshot(room);
      }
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
          room = {
            code,
            map: ["reef", "garden", "crystal"].includes(msg.map)
              ? msg.map
              : "reef",
            players: new Map(),
            host: 0,
            phase: "waiting",
          };
          rooms.set(code, room);
        } else if (msg.type === "join")
          room = rooms.get(String(msg.code).toUpperCase());
        if (!room || room.players.size >= 4 || room.phase === "playing")
          return send(socket, {
            type: "error",
            message: !room
              ? "Room unavailable. Check the code."
              : room.phase === "playing"
                ? "Race underway. Join after the finish."
                : "Room is full.",
          });
        const used = new Set([...room.players.values()].map((p) => p.slot));
        const slot = [0, 1, 2, 3].find((i) => !used.has(i));
        room.players.set(socket, { slot, life: 0 });
        socket.room = room;
        send(socket, {
          type: "joined",
          slot,
          code: room.code,
          map: room.map,
          lanAddress,
        });
        lobby(room);
        return;
      }
      const p = room.players.get(socket);
      if (
        msg.type === "start" &&
        p.slot === room.host &&
        room.players.size >= 2 &&
        room.phase !== "playing"
      )
        start(room);
      if (
        msg.type === "steer" &&
        room.phase === "playing" &&
        Number.isFinite(msg.x) &&
        Number.isFinite(msg.y)
      ) {
        p.sx = clamp(msg.x, -1, 1);
        p.sy = clamp(msg.y, -1, 1);
      }
    });
    socket.on("close", () => {
      const room = socket.room;
      if (!room) return;
      room.players.delete(socket);
      if (!room.players.size) {
        rooms.delete(room.code);
        return;
      }
      if (![...room.players.values()].some((p) => p.slot === room.host))
        room.host = room.players.values().next().value.slot;
      if (room.phase === "playing" && room.players.size < 2) {
        room.phase = "waiting";
        room.winner = null;
      }
      lobby(room);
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
