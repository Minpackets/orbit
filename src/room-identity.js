// Room-scoped tokens let both transports recognize a second tab without a login.
export function newPlayerId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)),
    byte => byte.toString(16).padStart(2, "0")).join("");
}

const storageKey = "orbit-room-seats";
export function roomPlayerId(code, assignedId) {
  const fallback = assignedId || newPlayerId();
  try {
    const seats = JSON.parse(localStorage.getItem(storageKey) || "[]");
    const id = assignedId || seats.find(seat => seat.code === code)?.id || fallback;
    const recent = seats.filter(seat => seat.code !== code).slice(-31);
    localStorage.setItem(storageKey, JSON.stringify([...recent, { code, id }]));
    return id;
  } catch {
    return fallback;
  }
}
