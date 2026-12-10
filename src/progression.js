export const PROGRESS_KEY = "orbitSnakeProgress";

export const ARENA_RATINGS = {
  reef: { scores:[50,120,240], reward:"dive-kit" },
  crystal: { scores:[35,90,180], reward:"cave-helmet" },
  garden: { scores:[60,140,270], reward:"flower-crown" },
  ice: { scores:[45,110,220], reward:"arctic-hood" },
};

export const COSMETICS = {
  "dive-kit": { name:"Dive Mask & Snorkel", theme:"reef" },
  "cave-helmet": { name:"Miner’s Helmet", theme:"crystal" },
  "flower-crown": { name:"Flower Crown", theme:"garden" },
  "arctic-hood": { name:"Arctic Parka Hood", theme:"ice" },
  "plasma-visor": { name:"Plasma Visor", theme:"crystal" },
  "blast-goggles": { name:"Blast Goggles", theme:"ice" },
};

export const ACHIEVEMENTS = [
  { id:"first-burn", name:"First Burn", weapon:"beam", target:1 },
  { id:"plasma-hunter", name:"Plasma Hunter", weapon:"beam", target:10, reward:"plasma-visor" },
  { id:"first-blast", name:"First Blast", weapon:"bomb", target:1 },
  { id:"blast-specialist", name:"Blast Specialist", weapon:"bomb", target:10, reward:"blast-goggles" },
];

const weapons = [...new Set(ACHIEVEMENTS.map(entry=>entry.weapon))];
const maps = Object.keys(ARENA_RATINGS);
const count = value => Number.isSafeInteger(value) && value > 0 ? value : 0;
export const validCosmetic = value => typeof value==="string" && Object.hasOwn(COSMETICS,value) ? value : null;

export function starsForScore(map, score) {
  return Object.hasOwn(ARENA_RATINGS,map) ? ARENA_RATINGS[map].scores.filter(target=>score>=target).length : 0;
}

function unlocked(data, id) {
  if (id===null) return true;
  return maps.some(map=>ARENA_RATINGS[map].reward===id && starsForScore(map,data.best[map])===3)
    || ACHIEVEMENTS.some(achievement=>achievement.reward===id && data.defeats[achievement.weapon]>=achievement.target);
}

function normalize(raw) {
  const data = {
    best:Object.fromEntries(maps.map(map=>[map,count(raw?.best?.[map])])),
    defeats:Object.fromEntries(weapons.map(weapon=>[weapon,count(raw?.defeats?.[weapon])])),
    equipped:validCosmetic(raw?.equipped),
  };
  if (!unlocked(data,data.equipped)) data.equipped=null;
  return data;
}

export function createProgression(storage) {
  let data = normalize(null);
  let persistent = true;
  function reload() {
    if (!persistent) return;
    try {
      const saved=storage?.getItem(PROGRESS_KEY);
      if (saved!==null && saved!==undefined) data=normalize(JSON.parse(saved));
    } catch {} // The current session can still earn and equip gear.
  }
  function save() {
    try { storage?.setItem(PROGRESS_KEY,JSON.stringify(data)); } catch { persistent=false; }
  }
  reload();
  return {
    reload,
    get equipped() { return data.equipped; },
    best:map=>Object.hasOwn(data.best,map) ? data.best[map] : 0,
    defeats:weapon=>Object.hasOwn(data.defeats,weapon) ? data.defeats[weapon] : 0,
    stars:map=>starsForScore(map,data.best[map]),
    isUnlocked:id=>id===null || !!validCosmetic(id) && unlocked(data,id),
    equip(id) {
      reload();
      if (id!==null && (!validCosmetic(id) || !unlocked(data,id))) return false;
      data.equipped=id;
      save();
      return true;
    },
    recordScore(map, score) {
      if (!Object.hasOwn(ARENA_RATINGS,map) || !count(score)) return null;
      reload();
      const before=data.best[map];
      if (score<=before) return null;
      data.best[map]=score;
      save();
      const stars=starsForScore(map,score);
      if (stars===starsForScore(map,before)) return null;
      return { stars, reward:stars===3 ? ARENA_RATINGS[map].reward : null };
    },
    recordDefeats(weapon, amount=1) {
      if (!weapons.includes(weapon) || !count(amount)) return [];
      reload();
      const before=data.defeats[weapon];
      const after=Math.min(Number.MAX_SAFE_INTEGER,before+amount);
      data.defeats[weapon]=after;
      save();
      return ACHIEVEMENTS.filter(achievement=>achievement.weapon===weapon
        && before<achievement.target && after>=achievement.target);
    },
  };
}
