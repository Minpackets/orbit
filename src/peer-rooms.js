import { Peer } from "peerjs";
import { createRace } from "./race-engine.js";

const roomId = code => "orbit-snake-race-v1-" + code;
const newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(3)),
  byte => byte.toString(16).padStart(2, "0")).join("").toUpperCase();

export function connectPeerRoom(request, receive, disconnected) {
  const hosting = request.type === "create";
  const code = hosting ? newCode() : request.code.toUpperCase();
  const peer = new Peer(hosting ? roomId(code) : undefined, { secure: true });
  const local = {};
  let closed = false, guest, race, timer;
  const timeout = setTimeout(() => fail(hosting
    ? "Could not open a room. Try creating one again."
    : "Could not reach the host. Keep their game open and try again on a different network."), 25000);

  function close() {
    if (closed) return;
    closed = true;
    clearTimeout(timeout);
    clearInterval(timer);
    peer.destroy();
  }
  function fail(message) {
    if (closed) return;
    close();
    disconnected(message);
  }
  function deliver(message) {
    if (closed) return;
    if (message?.type === "joined") clearTimeout(timeout);
    if (message?.type === "error") return fail(message.message);
    receive(message);
  }
  function broadcastTo(player, message) {
    if (player === local) deliver(message);
    else if (player.open && (message.type !== "frame" || player.dataChannel.bufferedAmount < 65536))
      player.send(message);
  }

  peer.on("open", () => {
    if (closed || race || guest) return;
    if (hosting) {
      race = createRace(code, request.map, broadcastTo, request.mode);
      race.add(local);
      timer = setInterval(() => race.tick(), 1000 / 30);
    } else {
      guest = peer.connect(roomId(code), { reliable: true, serialization: "json", metadata: { protocol: 2 } });
      guest.on("data", deliver);
      guest.on("close", () => fail("The host left the room. Create or join another race."));
      guest.on("error", () => fail("Lost the connection to the host."));
    }
  });
  peer.on("connection", connection => {
    connection.on("open", () => {
      if (!race || !race.add(connection, undefined, connection.metadata?.protocol ?? 1)) connection.close({ flush: true });
    });
    connection.on("data", message => {
      if (message && typeof message === "object") race?.input(connection, message);
    });
    connection.on("close", () => { if (!closed) race?.remove(connection); });
    connection.on("error", () => { race?.remove(connection); connection.close(); });
  });
  peer.on("error", error => {
    if (error.type === "peer-unavailable") {
      if (!hosting) fail("Room unavailable. Check the code or ask the host for a new invite.");
    } else if (error.type === "unavailable-id") {
      fail("That room code is in use. Tap Create room again.");
    } else {
      fail("Could not connect to multiplayer. Check your connection and try again.");
    }
  });
  peer.on("disconnected", () => {
    if (!closed && !peer.destroyed) peer.reconnect();
  });
  return {
    close,
    send(message) {
      if (closed) return;
      if (hosting) race?.input(local, message);
      else if (guest?.open) guest.send(message);
    },
  };
}
