import {
  GOAL,
  EFFECTS,
  catchRadius,
  reward,
  roundLength,
  spawnYaw,
  touchesShoal,
} from "./race-rules.js";

import { touchesGardenTree } from "./garden-tree.js";
import { seedTrail, recordTrail, snakeContacts } from "./snake-contact.js";

const dt = 1 / 30;
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
function home(p, mode, map) {
  const a = (p.slot * Math.PI) / 2;
  Object.assign(p, {
    x: 17 * Math.sin(a),
    y: -2,
    z: 17 * Math.cos(a),
    yaw: spawnYaw(p.slot, mode, map),
    pitch: 0,
    sx: 0,
    sy: 0,
  });
  p.life++;
  seedTrail(p);
}

// Each room has one simulation, owned by the Node server or the browser hosting the race.
export function createRace(code, map, send, selectedMode) {
  const mode = selectedMode === "deathsnake" ? "deathsnake" : "harvest";
  const room = {
    code,
    map: ["reef", "garden", "crystal"].includes(map) ? map : "reef",
    players: new Map(),
    host: 0,
    phase: "waiting",
  };
  function publish(room, type, fields, recipient) {
    if (recipient !== undefined) return send(recipient, { type, ...fields });
    for (const socket of room.players.keys()) send(socket, { type, ...fields });
  }
  function lobby(room, recipient) {
    publish(room, "lobby", {
      phase: room.phase,
      host: room.host,
      members: [...room.players.values()].map((p) => p.slot),
      winner: room.winner,
      result: room.result,
    }, recipient);
  }
  function snapshot(room, recipient) {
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
        length: p.length,
        effect: p.effect,
        remaining: Math.ceil(p.time),
      })),
    }, recipient);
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
        (room.map !== "garden" || !touchesGardenTree(spot, 2)) &&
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
    room.result = null;
    room.elapsed = 0;
    for (const p of room.players.values()) {
      home(p, mode, room.map);
      Object.assign(p, { score: 0, catches: 0, length: 5, grace: 0, effect: null, time: 0 });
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
  function finishDeathsnake(hits) {
    room.phase = "finished";
    room.result = {
      out: [...hits].map(([slot, cause]) => ({ slot, cause })),
      survivors: [...room.players.values()].map(p => p.slot).filter(slot => !hits.has(slot)),
    };
    snapshot(room);
    lobby(room);
  }
  function step(room) {
    const players = [...room.players.values()];
    room.elapsed++;
    for (const p of players) {
      p.previous.x = p.x;
      p.previous.y = p.y;
      p.previous.z = p.z;
      p.grace = Math.max(0, p.grace - 1);
      p.length = roundLength(mode, p.catches, room.elapsed);
      p.yaw += p.sx * 1.65 * dt;
      p.pitch = clamp(p.pitch - p.sy * 1.22 * dt, -1.35, 1.35);
      const travel = (6.6 + 0.12 * Math.min(p.catches, 12)) * dt * (p.effect === "sprint" ? 1.55 : 1);
      p.x += Math.sin(p.yaw) * Math.cos(p.pitch) * travel;
      p.z -= Math.cos(p.yaw) * Math.cos(p.pitch) * travel;
      p.y += Math.sin(p.pitch) * travel;
      p.time = Math.max(0, p.time - dt);
      if (!p.time) p.effect = null;
    }
    const hits = snakeContacts(players, mode === "deathsnake");
    for (const p of players) {
      if (Math.hypot(p.x, p.z) > 36 || Math.abs(p.y) > 11.4) hits.set(p.slot, "wall");
      else if (room.map === "garden" && touchesGardenTree(p, 0.4)) hits.set(p.slot, "tree");
      else if (touchesShoal(p, 0.4)) hits.set(p.slot, "shoal");
    }
    if (mode === "deathsnake" && hits.size) {
      finishDeathsnake(hits);
      return;
    }
    for (const p of players) {
      if (hits.has(p.slot)) {
        p.grace = 30;
        home(p, mode, room.map);
        p.score = Math.max(0, p.score - 10);
        p.effect = null;
        p.time = 0;
        continue;
      }
      recordTrail(p);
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
          p.length = roundLength(mode, p.catches, room.elapsed);
        }
        Object.assign(item, randomSpot(room, item));
        publish(room, "pickup", {
          slot: p.slot,
          kind: item.kind,
          points,
          item,
        });
        if (mode === "harvest" && p.score >= GOAL) {
          room.phase = "finished";
          room.winner = p.slot;
          snapshot(room);
          lobby(room);
          return;
        }
      }
    }
  }
  function confirmSeat(socket, slot, lanAddress) {
    send(socket, { type: "joined", slot, code: room.code, map: room.map, mode, lanAddress });
  }
  // Time as 30 Hz steps come due on the wall clock, never as fast as whatever
  // called us: a host tab backgrounded to a 1 Hz timer still simulates every
  // step when guest steer packets pump the loop, and long stalls resume in
  // bounded catch-up bursts. Every pump with anything due publishes one frame,
  // so guests render at the true rate even between the host's starved timers.
  let lastRun = 0, lastSnap = 0;
  function pump() {
    if (room.phase !== "playing") return;
    const now = (typeof performance === "undefined" ? Date : performance).now();
    if (!lastRun || now - lastRun > 250) lastRun = now - 33; // wake-up, not warp
    const due = ((now - lastRun) * 30) / 1000;
    if (due < 0.5) return;
    const steps = Math.min(5, Math.round(due));
    lastRun += (steps * 1000) / 30;
    for (let i = 0; i < steps; i++) {
      step(room);
      if (room.phase !== "playing") return;
    }
    // Emit at most ~40 snapshots/s however busy the pump callers are: inputs
    // and timers both drive frames, and one frame per game is plenty.
    if (now - lastSnap > 25) {
      lastSnap = now;
      snapshot(room);
    }
  }
  return {
    get size() { return room.players.size; },
    add(socket, lanAddress, protocol = 2, playerId) {
      const current = room.players.get(socket);
      if (current) {
        confirmSeat(socket, current.slot, lanAddress);
        lobby(room, socket);
        if (room.phase === "playing") {
          send(socket, { type: "items", items: room.items });
          snapshot(room, socket);
        }
        return true;
      }
      if (typeof playerId !== "string" || !/^[0-9a-f]{32}$/.test(playerId)) playerId = undefined;
      if (playerId) {
        const prior = [...room.players.entries()].find(([, p]) => p.playerId === playerId);
        if (prior && prior[0] !== socket) {
          // The same tab arriving on a fresh connection (a reload or transport
          // switch hands the old link's close first, but not always). Hand the
          // seat over instead of refusing, so reconnects never lose progress.
          room.players.delete(prior[0]);
          room.players.set(socket, prior[1]);
          confirmSeat(socket, prior[1].slot, lanAddress);
          lobby(room, socket);
          if (room.phase === "playing") {
            send(socket, { type: "items", items: room.items });
            snapshot(room, socket);
          }
          return true;
        }
      }
      if (mode === "deathsnake" && protocol < 2) {
        send(socket, { type: "error", message: "Reload Orbit Snake to join this Deathsnake room." });
        return false;
      }
      if (room.players.size >= 4 || room.phase === "playing") {
        send(socket, { type: "error", message: room.phase === "playing"
          ? "Race underway. Join after the finish." : "Room is full." });
        return false;
      }
      const used = new Set([...room.players.values()].map((p) => p.slot));
      const slot = [0, 1, 2, 3].find((i) => !used.has(i));
      room.players.set(socket, { slot, life: 0, playerId });
      confirmSeat(socket, slot, lanAddress);
      lobby(room);
      return true;
    },
    input(socket, msg) {
      const p = room.players.get(socket);
      if (!p) return;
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
        // Network events fire even in a background tab whose 30 Hz timer has
        // been throttled to 1 Hz — let each incoming steer pump the sim so a
        // host that loses focus still plays at (nearly) full speed.
        pump();
      }
    },
    remove(socket) {
      const departed = room.players.get(socket);
      if (!room.players.delete(socket) || !room.players.size) return;
      if (![...room.players.values()].some((p) => p.slot === room.host))
        room.host = room.players.values().next().value.slot;
      if (mode === "deathsnake" && room.phase === "playing") {
        finishDeathsnake(new Map([[departed.slot, "left"]]));
        return;
      }
      if (room.phase === "playing" && room.players.size < 2) {
        room.phase = "waiting";
        room.winner = null;
      }
      lobby(room);
    },
    tick() {
      pump();
    },
  };
}
