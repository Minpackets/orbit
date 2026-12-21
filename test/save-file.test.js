import test from "node:test";
import assert from "node:assert/strict";
import { PROGRESS_KEY, createProgression } from "../src/progression.js";
import { SAVE_KEYS, applySave, collectSave, parseSave, saveFileName } from "../src/save-file.js";

function memoryStorage(initial) {
  const saved = new Map(initial);
  return {
    getItem: key => saved.get(key) ?? null,
    setItem: (key, value) => { saved.set(key, String(value)); },
    removeItem: key => { saved.delete(key); },
  };
}

test("a save carries exactly the game's own keys", t => {
  const storage = memoryStorage([[PROGRESS_KEY, "{}"], ["orbitSnakeBest", "4200"],
    ["orbit-room-seats", "[]"], ["orbitUnrelated", "x"]]);
  const save = collectSave(storage, new Date("2026-12-21T10:00:00Z"));
  assert.equal(save.app, "orbit-snake");
  assert.equal(save.version, 1);
  assert.equal(save.exportedAt, "2026-12-21T10:00:00.000Z");
  assert.deepEqual(Object.keys(save.values).sort(), ["orbitSnakeBest", PROGRESS_KEY]);
});

test("collect leaves out values the game itself would discard", t => {
  const storage = memoryStorage([["orbitSnakeBest", "NaN"], ["orbitSnakeMix", "[1,2]"],
    ["orbitRacerName", "x".repeat(40)], ["orbitSnakeSkin", "1e40"]]);
  assert.deepEqual(collectSave(storage).values, {});
});

test("a save round-trips through the file into another browser", t => {
  const mine = memoryStorage([[PROGRESS_KEY, JSON.stringify({ best: { reef: 2400 } })],
    ["orbitSnakeBest", "2400"], ["orbitSnakeClass", "2"], ["orbitSnakeMix", '{"music":40}']]);
  const theirs = memoryStorage([["orbitSnakeSkin", "5"], ["orbitSnakeMix", '{"music":100}'],
    ["orbitUnrelated", "keep"]]);
  const parsed = parseSave(JSON.stringify(collectSave(mine)));
  assert.ok(parsed.ok, parsed.error);
  applySave(theirs, parsed.save.values);
  assert.equal(theirs.getItem(PROGRESS_KEY), mine.getItem(PROGRESS_KEY));
  assert.equal(theirs.getItem("orbitSnakeBest"), "2400");
  assert.equal(theirs.getItem("orbitSnakeClass"), "2");
  assert.equal(theirs.getItem("orbitSnakeMix"), '{"music":40}');
  // A replacement, not a merge: the file's machine never chose a skin, so this
  // one should not pretend it did...
  assert.equal(theirs.getItem("orbitSnakeSkin"), null);
  // ...but keys outside the whitelist are nobody's business.
  assert.equal(theirs.getItem("orbitUnrelated"), "keep");
});

test("an imported progression reads through the game's own normalizer", t => {
  const mine = memoryStorage();
  createProgression(mine).recordScore("reef", 2000);
  const parsed = parseSave(JSON.stringify(collectSave(mine)));
  assert.ok(parsed.ok, parsed.error);
  const theirs = memoryStorage();
  applySave(theirs, parsed.save.values);
  assert.equal(createProgression(theirs).stars("reef"), 3);
});

test("imports reject files that are not saves", t => {
  const rejected = [
    ["not json at all", "a file that is not JSON"],
    ['{"app":"snake-orbit","version":1,"values":{}}', "another game's file"],
    ['{"app":"orbit-snake","version":2,"values":{}}', "a save from the future"],
    ['{"app":"orbit-snake","version":1}', "a document with no data"],
    ['{"app":"orbit-snake","version":1,"values":[]}', "data as an array"],
    ['{"app":"orbit-snake","version":1,"values":{"orbitSnakeBest":"NaN"}}', "an unparsable best"],
    ['{"app":"orbit-snake","version":1,"values":{"orbitSnakeBest":9}}', "a value that is not a string"],
    ['{"app":"orbit-snake","version":1,"values":{"orbitRacerName":"' + "x".repeat(64) + '"}}', "an impossible name"],
    ['{"app":"orbit-snake","version":1,"values":{"orbitCheats":"all wins"}}', "an unknown entry"],
  ];
  for (const [text, why] of rejected) assert.ok(!parseSave(text).ok, `missed: ${why}`);
  assert.ok(!parseSave(JSON.stringify({ app: "orbit-snake", version: 1, values: { orbitRacerName: "y".repeat(1 << 20) } })).ok,
    "a file past the size cap");
});

test("every collected value survives its own validator", t => {
  // The whitelist and the checks are the whole format; drift between the two
  // would strand keys that collect drops but no machine can import.
  for (const key of Object.keys(SAVE_KEYS)) {
    const storage = memoryStorage();
    storage.setItem(key, key === PROGRESS_KEY || key === "orbitSnakeMix" ? "{}"
      : key === "orbitRacerName" ? "LOGAN" : "3");
    const parsed = parseSave(JSON.stringify(collectSave(storage)));
    assert.ok(parsed.ok, `${key}: ${parsed.error}`);
    assert.ok(Object.hasOwn(parsed.save.values, key), `${key} never rode along`);
  }
});

test("file names carry the export date and nothing stranger", t => {
  assert.equal(saveFileName({ exportedAt: "2026-12-21T10:00:00.000Z" }), "orbit-snake-save-2026-12-21.json");
  assert.equal(saveFileName({ exportedAt: "garbage" }, new Date("2026-01-02T23:00:00Z")), "orbit-snake-save-2026-01-02.json");
});
