import { GOAL, MAX_LENGTH, MODE_NAMES, CURRENT_ROOM_PROTOCOL, READY_ROOM_PROTOCOL, CUBE_ROOM_PROTOCOL, PIRATE_ROOM_PROTOCOL, SUPERFRUIT_INTERVAL_SECONDS } from "./race-rules.js";
import { COSMETICS, MULTIPLAYER_ACHIEVEMENT } from "./progression.js";

import { newPlayerId, roomPlayerId } from "./room-identity.js";

const rules = {
  harvest: "First to 100 points wins. A collision with terrain or another snake costs 10 points.",
  deathsnake: `First crash ends the round. Grow four segments per fruit and one every four seconds. Every ${SUPERFRUIT_INTERVAL_SECONDS / 60} minutes, a Superfruit doubles the collector’s length up to ${MAX_LENGTH} segments.`,
};
function crashDetails(result, nameOf) {
  const causes = { wall: "hit the boundary", shoal: "hit a shoal", terrain: "hit the terrain", tree: "hit the oak", traffic: "hit a car", cargo: "hit a cargo shuttle", "station-laser": "was zapped by a security laser", sunward: "was swept up by a Sun Ward", body: "hit another snake", self: "hit their own tail", "head-on": "collided head-on", burned: "burned to the tail", bombed: "was caught in a blast", left: "left the room" };
  return result.out.map(({ slot, cause }) => nameOf(slot) + " " + (causes[cause] ?? "crashed")).join(" · ") + ".";
}
function survivalResult(result, nameOf) {
  const names = result.survivors.map(nameOf);
  const verdict = names.length ? names.join(" & ") + (names.length === 1 ? " wins!" : " survive!") : "Draw!";
  return verdict + " " + crashDetails(result, nameOf);
}

export function setupRooms(game) {
  const raceUrl = import.meta.env.VITE_RACE_URL;
  const peerRooms = import.meta.env.VITE_PAGES_BUILD === "true" && !raceUrl;
  const params = new URLSearchParams(location.search);
  const cubePreset = params.get("pvp") === "cube";
  const invite = params.get("room");
  let attempt = 0;
  const dialog = document.querySelector("#race-dialog");
  const outcome = document.querySelector("#race-outcome");
  const outcomeTitle = document.querySelector("#race-outcome-title");
  const outcomeDetail = document.querySelector("#race-outcome-detail");
  const outcomeReward = document.querySelector("#race-outcome-reward");
  const pirateProgress = document.querySelector("#race-pirate-progress");
  const powerGuide = [...document.querySelectorAll(".power-guide [data-room-mode]")];
  const {name:pirateTitle, target:pirateTarget, reward:pirateReward}=MULTIPLAYER_ACHIEVEMENT;
  let pirateAtStart = 0;
  const joinPanel = document.querySelector("#race-entry");
  const lobby = document.querySelector("#race-lobby");
  const roster = document.querySelector("#room-members");
  const info = document.querySelector("#room-info");
  const readyControls = document.querySelector("#race-ready-controls");
  const readyStatus = document.querySelector("#race-ready-status");
  const readyButton = document.querySelector("#race-ready");
  const start = document.querySelector("#race-start");
  const field = document.querySelector("#room-input");
  const identity = document.querySelector("#race-profile");
  const raceSetup = document.querySelector("#race-setup");
  const habitatButton = document.querySelector("#race-map-toggle");
  const cubePreview = document.querySelector("#cube-preview");
  const board = document.querySelector("#standings");
  const countdownPanel = document.querySelector("#race-countdown");
  const countdownLabel = countdownPanel.querySelector("span");
  const countdownNumber = countdownPanel.querySelector("strong");
  let socket,
    joined = false,
    slot,
    code,
    phase,
    boardText = "";
  const scores = new Map();
  let countdown = 0, countdownTimer;
  let inviteHost, mode, roomMap, roomSeed, roomProtocol, hostSlot, localReady = false;
  const canChooseClass = () => joined && phase !== "playing";
  const canChangeMap = () => canChooseClass() && hostSlot === slot;
  const modes = document.querySelector("#room-modes");
  if (cubePreset && !invite) modes.querySelector('[value="deathsnake"]').checked=true;
  const selectedMode = () => modes.querySelector(":checked").value;
  function displayRules() {
    const cube = roomMap === "cube" || (!joined && cubePreset && !invite);
    cubePreview.hidden = !cube || phase === "playing";
    document.querySelector("#room-rules").textContent = rules[mode] + (cube
      ? " All six walls close in. Your body slides inward, and head strikes still count as crashes." : "");
  }
  function displayMode(value) {
    mode = value === "deathsnake" ? value : "harvest";
    document.querySelector("#room-title").textContent = MODE_NAMES[mode];
    for (const tip of powerGuide) tip.hidden = tip.dataset.roomMode !== mode;
    displayRules();
  }
  function displayPirateProgress() {
    const current = game.pirateCredits();
    const oldHost = roomProtocol < PIRATE_ROOM_PROTOCOL;
    pirateProgress.hidden = !joined || phase === "playing" || current >= pirateTarget;
    if (!pirateProgress.hidden) pirateProgress.textContent = `${pirateTitle} · ${current} / ${pirateTarget} · `
      + (oldHost ? "Rival knockouts count here. Use an updated host for win credit."
        : "Earn rival knockouts or win Deathsnake rounds.");
  }
  modes.onchange = () => displayMode(selectedMode());
  displayMode(selectedMode());
  function clearCountdown() {
    countdown = 0;
    clearTimeout(countdownTimer);
    countdownPanel.hidden = true;
  }
  function showCountdown(seconds) {
    if (seconds === countdown) return;
    countdown = seconds;
    clearTimeout(countdownTimer);
    countdownPanel.classList.toggle("go", !seconds);
    countdownLabel.hidden = !seconds;
    countdownNumber.textContent = seconds || "Go!";
    countdownPanel.hidden = false;
    if (!seconds) {
      game.go(mode);
      countdownTimer = setTimeout(clearCountdown, 650);
    }
  }
  function open() {
    game.pause();
    displayPirateProgress();
    if (!dialog.open) dialog.showModal();
  }
  outcome.addEventListener("click", () => outcome.close());
  outcome.addEventListener("close", () => {
    if (joined && phase === "finished" && !outcome.open) open();
  });
  function close() {
    attempt++;
    steerTimer(false);
    const old = socket;
    socket = null;
    old?.close();
    if (joined) {
      joined = false;
      game.leave();
    }
    joined = false;
    phase = null;
    roomMap = roomProtocol = null;
    localReady = false;
    clearCountdown();
    boardText = "";
    board.textContent = "";
    board.hidden = true;
    joinPanel.hidden = false;
    identity.hidden = false;
    lobby.hidden = true;
    readyControls.hidden = true;
    start.disabled = true;
    info.textContent = "";
    displayPirateProgress();
    outcome.close();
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
    socket = null;
    const roomCode = field.value.trim().toUpperCase();
    const playerId = type === "create" ? newPlayerId() : roomPlayerId(roomCode);
    const profile = game.profile();
    if (!profile.name) {
      info.textContent = "Enter a display name before you can race.";
      document.querySelector("#racer-name").focus();
      return;
    }
    const map = type === "create" && cubePreset ? "cube" : game.map();
    const request = { type, protocol:CURRENT_ROOM_PROTOCOL, code:roomCode, playerId, profile, map, seed:game.layoutSeed(), mode:selectedMode() };
    info.textContent = "Connecting…";
    function receive(m) {
      if (attempt !== id) return;
      if (m.type === "error") {
        info.textContent = m.message;
        return;
      }
      if (m.type === "joined") {
        if (joined) return;
        if (!(m.protocol >= READY_ROOM_PROTOCOL))
          return disconnected("The room host or server needs the latest Orbit Snake build for Ready Up.");
        if ((m.map === "cube" || (type === "create" && map === "cube")) && !(m.protocol >= CUBE_ROOM_PROTOCOL))
          return disconnected("The room host or server needs the latest Orbit Snake build for Iron Reliquary.");
        if (!Number.isInteger(m.seed)) {
          info.textContent = "The room host needs the latest Orbit Snake build.";
          return;
        }
        joined = true;
        roomPlayerId(m.code, playerId);
        inviteHost = m.lanAddress;
        slot = m.slot;
        code = m.code;
        roomMap = m.map;
        roomSeed = m.seed;
        roomProtocol = m.protocol;
        game.roomHabitat(roomMap);
        joinPanel.hidden = true;
        lobby.hidden = false;
        document.querySelector("#room-code").textContent = code;
        displayMode(m.mode);
        game.join(m.map, slot, mode, m.seed);
      }
      if (!joined) return;
      if (m.type === "lobby") {
        const before = phase;
        phase = m.phase;
        hostSlot = m.host;
        if (typeof m.map === "string" && Number.isInteger(m.seed) && (m.map !== roomMap || m.seed !== roomSeed)) {
          roomMap = m.map;
          roomSeed = m.seed;
          game.roomHabitat(roomMap);
        }
        displayRules();
        displayPirateProgress();
        raceSetup.hidden = phase === "playing";
        habitatButton.disabled = !canChangeMap();
        habitatButton.querySelector("small").textContent = hostSlot === slot ? "Habitat" : "Host habitat";
        if (phase === "finished" && before === "playing") {
          const won = m.result ? m.result.survivors.includes(slot) : m.winner === slot;
          game.finish(won);
          outcomeTitle.textContent = m.result?.survivors.length === 0 ? "Draw" : won ? "You win" : "You lose";
          outcomeDetail.textContent = m.result ? crashDetails(m.result, game.racerName) : "";
          outcomeDetail.hidden = !m.result;
          const credit = Math.min(pirateTarget,game.pirateCredits());
          outcomeReward.hidden = credit <= pirateAtStart;
          outcomeReward.textContent = outcomeReward.hidden ? "" : credit === pirateTarget
            ? COSMETICS[pirateReward].name + " unlocked"
            : `${pirateTitle} · ${credit} / ${pirateTarget} (+${credit-pirateAtStart})`;
          dialog.close();
          outcome.showModal();
        }
        if (phase === "playing" && before !== phase) {
          scores.clear();
          pirateAtStart = game.pirateCredits();
        }
        document.querySelector("#back-race").hidden = phase !== "playing";
        identity.hidden = phase === "playing"; // identity is lobby-only: locked mid-match
        if (m.profiles) game.profiles(m.profiles, m.phase !== "playing"); // mid-race echoes record for next match, never re-skin
        const ready = new Set(m.ready);
        localReady = ready.has(slot);
        roster.replaceChildren(...m.members.map(i => {
          const row = document.createElement("li");
          const name = document.createElement("span");
          name.textContent = game.racerName(i) + (i === slot ? " (you)" : "")
            + (phase === "finished" && mode === "harvest" ? " · " + (scores.get(i) || 0) : "");
          row.append(name);
          if (phase !== "playing") {
            const status = document.createElement("span");
            status.className = "racer-ready-status";
            status.dataset.ready = ready.has(i);
            status.textContent = ready.has(i) ? "Ready" : "Not ready";
            row.append(status);
          }
          return row;
        }));
        game.members(m.members);
        readyControls.hidden = phase === "playing";
        readyButton.dataset.ready = localReady;
        readyButton.textContent = localReady ? "Cancel ready" : "Ready up";
        start.hidden = m.host !== slot;
        start.disabled = !m.canStart;
        start.textContent = phase === "finished" ? "Play again" : mode === "deathsnake" ? "Start Deathsnake" : "Start race";
        const readiness = m.canStart ? (m.host === slot ? "Everyone is ready." : "Waiting for the host to start.")
          : ready.size + " of " + m.members.length + " ready";
        if (readyStatus.textContent !== readiness) readyStatus.textContent = readiness;
        info.textContent =
          phase === "finished"
            ? (m.result ? survivalResult(m.result, game.racerName) : game.racerName(m.winner) + " wins!")
            : m.members.length < 2
              ? (peerRooms && m.host === slot ? "Share the code and keep this game open while hosting." : "Waiting for a second racer.")
              : "";
        if (phase === "playing") {
          showCountdown(m.countdown ?? 0);
          if (before !== "playing") {
            outcome.close();
            boardText = "";
            game.start(roomMap,roomSeed);
            if (!countdown) game.go(mode);
            dialog.close();
            board.hidden = false;
            steerTimer(true);
          }
        } else {
          clearCountdown();
          steerTimer(false);
          game.bombs([]);
          game.portals([]);
          board.hidden = phase !== "finished";
          if (!outcome.open && !dialog.open) dialog.showModal();
        }
      }
      if (m.type === "map-blocked") info.textContent = m.message;
      if (m.type === "countdown" && phase === "playing") showCountdown(m.seconds);
      if (m.type === "items") game.items(m.items);
      if (m.type === "drop") game.drop(m.item);
      if (m.type === "ability") game.ability(m.slot, m.id);
      if (m.type === "bomb-blast") game.bombBlast(m.bomb,m.victims,slot);
      if (m.type === "bomb-blocked") game.bombBlocked();
      if (m.type === "portal-impact") game.portalImpact(m);
      if (m.type === "portal-transit") game.portalTransit(m);
      if (m.type === "tunnel") game.tunnel(m.slot, m.at);
      if (m.type === "frost-impact") game.frostImpact(m,m.slots.includes(slot));
      if (m.type === "pickup") game.pickup(m, slot);
      if (m.type === "pirate-progress") {
        game.pirateProgress(m.series,m.total);
        if (phase !== "playing") displayPirateProgress();
      }
      if (m.type === "frame") {
        if (roomProtocol < PIRATE_ROOM_PROTOCOL) {
          const knockouts = m.players.find(p=>p.slot===slot)?.knockouts;
          if (Array.isArray(knockouts)) game.pirateProgress(knockouts[0],knockouts[1]);
        }
        game.frame(m.players, slot, m.fruitMoves, m.frost, m.cityTime ?? m.tombTime ?? m.stationTime ?? m.cubeTime);
        game.bombs(m.bombs ?? []);
        game.portals(m.portals ?? []);
        // Which walls stand sealed and which have been blasted open. Where they
        // sit is derived from the arena on both sides, so this is all of it.
        if (m.secrets) game.secrets(m.secrets);
        for (const p of m.players) scores.set(p.slot, p.score);
        const byLength = mode === "deathsnake";
        const lines = [...m.players]
          .sort((a, b) => (byLength ? b.length - a.length : b.score - a.score) || a.slot - b.slot)
          .map(
            (p) =>
              game.racerName(p.slot) +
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
  readyButton.onclick = () => {
    if (canChooseClass()) socket?.send({ type: "ready", ready: !localReady });
  };
  start.onclick = () => {
    if (hostSlot === slot && canChooseClass() && !start.disabled) socket?.send({ type: "start" });
  };
  if (invite) field.value = invite.toUpperCase().slice(0, 6);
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
  const latest=[0,0], neutral=[0,0,0], lastAxes=[0,0,0];
  let lastInput=-Infinity, sendTimer=0;
  function pumpInput(time) {
    if (phase !== "playing" || !socket) return;
    // Read the axes live, not last-frame values: in a frozen tab the rAF
    // loop never refreshes, but key events keep landing in the keyboard set.
    const live = dialog.open || countdown ? neutral : game.input ? game.input() : latest;
    const [x,y,b=0]=live;
    const changed=Math.abs(x-lastAxes[0])>.012 || Math.abs(y-lastAxes[1])>.012 || b!==lastAxes[2];
    if (time-lastInput<(changed ? 20 : 75)) return;
    lastInput=time;
    lastAxes[0]=x;lastAxes[1]=y;lastAxes[2]=b;
    socket.send({type:"steer",x,y,b});
  }
  function steerTimer(on) {
    if (on && !sendTimer) {
      lastInput=-Infinity;
      sendTimer=setInterval(()=>pumpInput(performance.now()),30);
    }
    else if (!on && sendTimer) {
      clearInterval(sendTimer);
      sendTimer = 0;
    }
  }
  return {
    openInvite() { if (invite || cubePreset) open(); },
    activate() { if (phase === "playing" && !countdown && !dialog.open) socket?.send({ type:"act" }); },
    get mode() { return mode; },
    get joined() {
      return joined;
    },
    get playing() {
      return phase === "playing" && !countdown;
    },
    get countingDown() { return phase === "playing" && countdown > 0; },
    get habitat() { return roomMap; },
    get supportsCube() { return joined && roomProtocol>=CUBE_ROOM_PROTOCOL; },
    canChooseClass,
    canChangeMap,
    chooseMap(map) {
      if (canChangeMap() && map !== roomMap) socket?.send({ type:"map", map });
    },
    shareProfile() {
      if (joined) socket?.send({ type: "profile", ...game.profile() });
    },
    tick(time, x, y) {
      latest[0] = x;
      latest[1] = y;
      pumpInput(time);
    },
  };
}
