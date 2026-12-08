import { RACERS, GOAL, MODE_NAMES } from "./race-rules.js";

import { newPlayerId, roomPlayerId } from "./room-identity.js";

const rules = {
  harvest: "First to 100 points wins. A collision with terrain or another snake costs 10 points.",
  deathsnake: "First crash ends the round. Grow four segments per fruit and one every four seconds. Dodge snakes, your own tail and the arena walls.",
};
function survivalResult(result) {
  const names = result.survivors.map(slot => RACERS[slot].name);
  const verdict = names.length ? names.join(" & ") + (names.length === 1 ? " wins!" : " survive!") : "Draw!";
  const causes = { wall: "hit the boundary", shoal: "hit a shoal", body: "hit another snake", self: "hit their own tail", "head-on": "collided head-on", left: "left the room" };
  return verdict + " " + result.out.map(({ slot, cause }) => RACERS[slot].name + " " + causes[cause]).join(" · ") + ".";
}

export function setupRooms(game) {
  const raceUrl = import.meta.env.VITE_RACE_URL;
  const peerRooms = import.meta.env.VITE_PAGES_BUILD === "true" && !raceUrl;
  let attempt = 0;
  const dialog = document.querySelector("#race-dialog");
  const joinPanel = document.querySelector("#race-entry");
  const lobby = document.querySelector("#race-lobby");
  const info = document.querySelector("#room-info");
  const start = document.querySelector("#race-start");
  const field = document.querySelector("#room-input");
  const board = document.querySelector("#standings");
  let socket,
    joined = false,
    slot,
    code,
    phase,
    boardText = "";
  const scores = new Map();
  let inviteHost, mode, tabChannel;
  const modes = document.querySelector("#room-modes");
  const selectedMode = () => modes.querySelector(":checked").value;
  function displayMode(value) {
    mode = value === "deathsnake" ? value : "harvest";
    document.querySelector("#room-title").textContent = MODE_NAMES[mode];
    document.querySelector("#room-rules").textContent = rules[mode];
  }
  modes.onchange = () => displayMode(selectedMode());
  displayMode(selectedMode());
  function open() {
    game.pause();
    if (!dialog.open) dialog.showModal();
  }
  function close() {
    attempt++;
    const old = socket;
    socket = null;
    tabChannel?.close();
    tabChannel = null;
    old?.close();
    if (joined) {
      joined = false;
      game.leave();
    }
    joined = false;
    phase = null;
    boardText = "";
    board.textContent = "";
    board.hidden = true;
    joinPanel.hidden = false;
    lobby.hidden = true;
    info.textContent = "";
    dialog.close();
    displayMode(selectedMode());
  }
  async function connect(type) {
    if (type === "join" && !/^[0-9a-f]{6}$/i.test(field.value.trim())) {
      info.textContent = "Enter the six-character room code.";
      field.focus();
      return;
    }
    const id = ++attempt;
    socket?.close();
    tabChannel?.close();
    tabChannel = null;
    socket = null;
    const roomCode = field.value.trim().toUpperCase();
    const playerId = type === "create" ? newPlayerId() : roomPlayerId(roomCode);
    const request = { type, protocol: 3, code: roomCode, playerId, map: game.map(), mode: selectedMode() };
    info.textContent = "Connecting…";
    function watchTabs(room) {
      if (!window.BroadcastChannel) return;
      try {
        tabChannel = new BroadcastChannel("orbit-seat-" + room);
      } catch {
        return; // The room still checks the player token if tab messaging is unavailable.
      }
      tabChannel.onmessage = event => {
        if (attempt !== id) return;
        if (event.data === "joining" && joined) tabChannel.postMessage("occupied");
        if (event.data === "occupied" && !joined)
          disconnected("You’re already in this room in another tab. Return to that tab to play.");
      };
      if (!joined) tabChannel.postMessage("joining");
    }
    if (type === "join") watchTabs(roomCode);
    function receive(m) {
      if (attempt !== id) return;
      if (m.type === "error") {
        info.textContent = m.message;
        return;
      }
      if (m.type === "joined") {
        if (joined) return;
        joined = true;
        roomPlayerId(m.code, playerId);
        if (type === "create") watchTabs(m.code);
        inviteHost = m.lanAddress;
        slot = m.slot;
        code = m.code;
        joinPanel.hidden = true;
        lobby.hidden = false;
        document.querySelector("#room-code").textContent = code;
        displayMode(m.mode);
        game.join(m.map, slot, mode);
      }
      if (m.type === "lobby") {
        const before = phase;
        phase = m.phase;
        if (phase === "finished" && before === "playing") game.finish(m.result ? m.result.survivors.includes(slot) : m.winner === slot);
        if (phase === "playing" && before !== phase) scores.clear();
        document.querySelector("#back-race").hidden = phase !== "playing";
        document.querySelector("#room-members").textContent = m.members
          .map(
            (i) =>
              RACERS[i].name +
              (i === slot ? " (you)" : "") +
              (phase === "finished" && mode === "harvest" ? " " + (scores.get(i) || 0) : ""),
          )
          .join(" · ");
        game.members(m.members);
        start.hidden = m.host !== slot || phase === "playing";
        start.disabled = m.members.length < 2;
        start.textContent = phase === "finished" ? "Play again" : mode === "deathsnake" ? "Start Deathsnake" : "Start race";
        info.textContent =
          phase === "finished"
            ? (m.result ? survivalResult(m.result) : RACERS[m.winner].name + " wins!")
            : m.members.length < 2
              ? (peerRooms && m.host === slot ? "Share the code and keep this game open while hosting." : "Waiting for a second racer.")
              : m.host === slot
                ? "Ready to race."
                : "Waiting for the host.";
        if (phase === "playing") {
          if (before !== "playing") {
            boardText = "";
            game.start(mode);
            dialog.close();
            board.hidden = false;
          }
        } else {
          board.hidden = phase !== "finished";
          if (!dialog.open) dialog.showModal(); // re-showing an open modal throws
        }
      }
      if (m.type === "items") game.items(m.items);
      if (m.type === "pickup") game.pickup(m, slot);
      if (m.type === "frame") {
        game.frame(m.players, slot);
        for (const p of m.players) scores.set(p.slot, p.score);
        const byLength = mode === "deathsnake";
        const lines = [...m.players]
          .sort((a, b) => (byLength ? b.length - a.length : b.score - a.score) || a.slot - b.slot)
          .map(
            (p) =>
              RACERS[p.slot].name +
              (p.slot === slot ? " (you)" : "") +
              "  " +
              (byLength ? p.length + " seg" : p.score),
          );
        const next = lines.join("   ·   ");
        if (next !== boardText) {
          board.textContent = next;
          boardText = next;
        }
      }
    }
    function disconnected(message) {
      if (attempt !== id) return;
      close();
      open();
      info.textContent = message;
    }
    try {
      if (peerRooms) {
        const { connectPeerRoom } = await import("./peer-rooms.js");
        if (attempt === id) socket = connectPeerRoom(request, receive, disconnected, message => {
          if (attempt === id && !joined) info.textContent = message;
        });
      } else {
        const ws = new WebSocket(raceUrl || ((location.protocol === "https:" ? "wss://" : "ws://") + location.host + "/race"));
        const send = message => {
          if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(message));
        };
        socket = { close: () => ws.close(), send };
        ws.onopen = () => send(request);
        ws.onmessage = event => receive(JSON.parse(event.data));
        ws.onclose = () => disconnected("Connection closed. Create or join a room to reconnect.");
        ws.onerror = () => disconnected("Could not reach the room server. Try again.");
      }
    } catch {
      disconnected("Could not open multiplayer. Check your connection and try again.");
    }
  }
  document.querySelectorAll("[data-open-race]").forEach(
    (button) =>
      (button.onclick = () => {
        open();
        if (phase === "playing")
          info.textContent = mode === "deathsnake" ? "Deathsnake in progress · First crash ends the round" : "Race in progress · First to " + GOAL;
      }),
  );
  document.querySelector("#create-room").onclick = () => connect("create");
  document.querySelector("#join-form").onsubmit = (e) => {
    e.preventDefault();
    connect("join");
  };
  document.querySelector("#exit-room").onclick = close;
  document.querySelector("#back-race").onclick = () => dialog.close();
  dialog.addEventListener("cancel", (e) => {
    if (joined) {
      e.preventDefault();
      if (phase === "playing") dialog.close();
    } else close();
  });
  start.onclick = () => socket?.send({ type: "start" });
  const invite = new URLSearchParams(location.search).get("room");
  if (invite) {
    field.value = invite.toUpperCase().slice(0, 6);
    open();
  }
  document.querySelector("#copy-invite").onclick = async () => {
    const url = new URL(location.href);
    if (inviteHost && !raceUrl) url.hostname = inviteHost;
    url.searchParams.set("room", code);
    try {
      await navigator.clipboard.writeText(url.href);
      info.textContent = "Invite link copied.";
    } catch {
      info.textContent =
        "Share room code " + code + " with a friend on this server.";
    }
  };
  let lastInput = -1, latest = [0, 0], sendTimer = 0;
  function pumpInput(time) {
    if (phase !== "playing" || !socket) {
      clearInterval(sendTimer);
      sendTimer = 0;
      return;
    }
    if (time - lastInput < 50) return;
    lastInput = time;
    socket.send({
      type: "steer",
      x: dialog.open ? 0 : latest[0],
      y: dialog.open ? 0 : latest[1],
    });
  }
  return {
    get mode() { return mode; },
    get joined() {
      return joined;
    },
    get playing() {
      return phase === "playing";
    },
    tick(time, x, y) {
      latest[0] = x;
      latest[1] = y;
      // rAF starves in a background tab, which used to freeze a player's
      // input on the way out of the browser. A timer keeps the packets
      // flowing (even throttled) so the sim always sees their steering.
      if (!sendTimer) sendTimer = setInterval(() => pumpInput(performance.now()), 40);
      pumpInput(time);
    },
  };
}
