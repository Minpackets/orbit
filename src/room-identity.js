// Identities live in sessionStorage: one per browser tab. A reload keeps a tab
// in its seat, while a second tab is honestly a second player — that makes
// local two-tab games (and any cross-device flow) behave the same everywhere.
export function newPlayerId() {
  try {
    let id = sessionStorage.getItem("orbit-player-id");
    if (!id) {
      id = Array.from(crypto.getRandomValues(new Uint8Array(16)),
        byte => byte.toString(16).padStart(2, "0")).join("");
      sessionStorage.setItem("orbit-player-id", id);
    }
    return id;
  } catch {
    return Array.from(crypto.getRandomValues(new Uint8Array(16)),
      byte => byte.toString(16).padStart(2, "0")).join("");
  }
}

const storageKey = "orbit-room-seats";
export function roomPlayerId(code, assignedId) {
  const fallback = assignedId || newPlayerId();
  try {
    const seats = JSON.parse(sessionStorage.getItem(storageKey) || "[]");
    const id = assignedId || seats.find(seat => seat.code === code)?.id || fallback;
    const recent = seats.filter(seat => seat.code !== code).slice(-31);
    sessionStorage.setItem(storageKey, JSON.stringify([...recent, { code, id }]));
    return id;
  } catch {
    return fallback;
  }
}
