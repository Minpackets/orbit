// A save file is the browser's own storage in a portable envelope, not a second
// schema. Every key here is read at startup and run through the game's own
// normalizers (progression.js reshapes anything it finds), so the format only
// needs to say WHICH keys travel and what makes each one safe to write back.

export const SAVE_APP = "orbit-snake";
export const SAVE_VERSION = 1;
const MAX_FILE_BYTES = 1 << 20; // the whole save is a few kilobytes

const wholeNumber = value => /^\d{1,15}$/.test(value) && Number.isSafeInteger(Number(value));
const smallNumber = value => /^\d{1,3}$/.test(value);
const jsonObject = value => {
  try { const parsed = JSON.parse(value); return !!parsed && typeof parsed === "object" && !Array.isArray(parsed); }
  catch { return false; }
};

export const SAVE_KEYS = {
  orbitSnakeProgress: jsonObject, // achievements, bests, unlocks (see PROGRESS_KEY)
  orbitSnakeBest: wholeNumber,
  orbitSnakeSkin: smallNumber,
  orbitSnakeClass: smallNumber,
  orbitRacerName: value => value.length <= 16, // the room field slices at 16
  orbitSnakeMix: jsonObject,
};

// Only keys that exist and pass their check ride along: a value the game would
// discard on read is not worth carrying between machines.
export function collectSave(storage, now = new Date()) {
  const values = {};
  for (const key of Object.keys(SAVE_KEYS)) {
    let value;
    try { value = storage.getItem(key); } catch { continue; }
    if (typeof value === "string" && SAVE_KEYS[key](value)) values[key] = value;
  }
  return { app: SAVE_APP, version: SAVE_VERSION, exportedAt: now.toISOString(), values };
}

export function parseSave(text) {
  if (typeof text !== "string" || text.length > MAX_FILE_BYTES)
    return { ok: false, error: "That file is too big to be a save." };
  let raw;
  try { raw = JSON.parse(text); } catch { return { ok: false, error: "That file is not a JSON save." }; }
  if (!raw || typeof raw !== "object" || Array.isArray(raw))
    return { ok: false, error: "That file is not a save document." };
  if (raw.app !== SAVE_APP) return { ok: false, error: "That file is not an Orbit Snake save." };
  if (raw.version !== SAVE_VERSION)
    return { ok: false, error: `Save version ${raw.version} is not supported.` };
  const values = raw.values;
  if (!values || typeof values !== "object" || Array.isArray(values))
    return { ok: false, error: "That save has no data to import." };
  for (const [key, value] of Object.entries(values)) {
    if (!Object.hasOwn(SAVE_KEYS, key))
      return { ok: false, error: `Unknown save entry "${key}".` };
    if (typeof value !== "string" || !SAVE_KEYS[key](value))
      return { ok: false, error: `Save entry "${key}" is not something the game can read.` };
  }
  return { ok: true, save: { ...raw, values } };
}

// A replacement, not a merge: keys the file omits are cleared so the browser
// ends up reading exactly like the machine the file came from.
export function applySave(storage, values) {
  for (const key of Object.keys(SAVE_KEYS)) {
    if (Object.hasOwn(values, key)) storage.setItem(key, values[key]);
    else storage.removeItem(key);
  }
}

export function saveFileName(save, now = new Date()) {
  const date = new Date(save?.exportedAt);
  const stamp = (Number.isNaN(date.getTime()) ? now : date).toISOString().slice(0, 10);
  return `orbit-snake-save-${stamp}.json`;
}
