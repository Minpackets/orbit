import { RACERS, GOAL } from "./race-rules.js";

export function setupRooms(game) {
  const raceUrl = import.meta.env.VITE_RACE_URL;
  if (import.meta.env.VITE_PAGES_BUILD === "true" && !raceUrl) {
    document.querySelectorAll("[data-open-race]").forEach(button => button.remove());
    return null;
  }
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
  let inviteHost;
  function open() {
    game.pause();
    if (!dialog.open) dialog.showModal();
  }
  function close() {
    const old = socket;
    socket = null;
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
  }
  function connect(type) {
    if (type === "join" && !/^[0-9a-f]{6}$/i.test(field.value.trim())) {
      info.textContent = "Enter the six-character room code.";
      field.focus();
      return;
    }
    socket?.close();
    const ws = new WebSocket(
      raceUrl || ((location.protocol === "https:" ? "wss://" : "ws://") + location.host + "/race"),
    );
    socket = ws;
    info.textContent = "Connecting…";
    ws.onopen = () =>
      ws.send(
        JSON.stringify({ type, code: field.value.trim(), map: game.map() }),
      );
    ws.onmessage = (e) => {
      if (socket !== ws) return;
      const m = JSON.parse(e.data);
      if (m.type === "error") {
        info.textContent = m.message;
        return;
      }
      if (m.type === "joined") {
        joined = true;
        inviteHost = m.lanAddress;
        slot = m.slot;
        code = m.code;
        joinPanel.hidden = true;
        lobby.hidden = false;
        document.querySelector("#room-code").textContent = code;
        game.join(m.map, slot);
      }
      if (m.type === "lobby") {
        const before = phase;
        phase = m.phase;
        if (phase === "finished" && before === "playing") game.finish(m.winner === slot);
        if (phase === "playing" && before !== phase) scores.clear();
        document.querySelector("#back-race").hidden = phase !== "playing";
        document.querySelector("#room-members").textContent = m.members
          .map(
            (i) =>
              RACERS[i].name +
              (i === slot ? " (you)" : "") +
              (phase === "finished" ? " " + (scores.get(i) || 0) : ""),
          )
          .join(" · ");
        game.members(m.members);
        start.hidden = m.host !== slot || phase === "playing";
        start.disabled = m.members.length < 2;
        start.textContent = phase === "finished" ? "Race again" : "Start race";
        info.textContent =
          phase === "finished"
            ? RACERS[m.winner].name + " wins!"
            : m.members.length < 2
              ? "Waiting for a second racer."
              : m.host === slot
                ? "Ready to race."
                : "Waiting for the host.";
        if (phase === "playing") {
          if (before !== "playing") {
            boardText = "";
            game.start();
            dialog.close();
            board.hidden = false;
          }
        } else {
          board.hidden = phase !== "finished";
          dialog.showModal();
        }
      }
      if (m.type === "items") game.items(m.items);
      if (m.type === "pickup") game.pickup(m, slot);
      if (m.type === "frame") {
        game.frame(m.players, slot);
        for (const p of m.players) scores.set(p.slot, p.score);
        const lines = [...m.players]
          .sort((a, b) => b.score - a.score || a.slot - b.slot)
          .map(
            (p) =>
              RACERS[p.slot].name +
              (p.slot === slot ? " (you)" : "") +
              "  " +
              p.score,
          );
        const next = lines.join("   ·   ");
        if (next !== boardText) {
          board.textContent = next;
          boardText = next;
        }
      }
    };
    ws.onclose = () => {
      if (socket !== ws) return;
      close();
      open();
      info.textContent =
        "Connection closed. Create or join a room to reconnect.";
    };
    ws.onerror = () => {
      info.textContent = "Could not reach the room server.";
    };
  }
  document.querySelectorAll("[data-open-race]").forEach(
    (button) =>
      (button.onclick = () => {
        open();
        if (phase === "playing")
          info.textContent = "Race in progress · First to " + GOAL;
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
  start.onclick = () => socket?.send(JSON.stringify({ type: "start" }));
  const invite = new URLSearchParams(location.search).get("room");
  if (invite) {
    field.value = invite.toUpperCase().slice(0, 6);
    open();
  }
  document.querySelector("#copy-invite").onclick = async () => {
    const url = new URL(location.href);
    if (inviteHost) url.hostname = inviteHost;
    url.searchParams.set("room", code);
    try {
      await navigator.clipboard.writeText(url.href);
      info.textContent = "Invite link copied.";
    } catch {
      info.textContent =
        "Share room code " + code + " with a friend on this server.";
    }
  };
  let lastInput = -1;
  return {
    get joined() {
      return joined;
    },
    get playing() {
      return phase === "playing";
    },
    tick(time, x, y) {
      if (
        phase !== "playing" ||
        time - lastInput < 50 ||
        socket?.readyState !== 1
      )
        return;
      lastInput = time;
      socket.send(
        JSON.stringify({
          type: "steer",
          x: dialog.open ? 0 : x,
          y: dialog.open ? 0 : y,
        }),
      );
    },
  };
}
