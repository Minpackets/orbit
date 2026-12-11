import { ACHIEVEMENTS, ALL_STAR_ACHIEVEMENT, ARENA_RATINGS, COSMETICS, MULTIPLAYER_ACHIEVEMENT,
  PETS, PROGRESS_KEY, SOLO_SCORE_ACHIEVEMENT, starsForScore } from "./progression.js";
import { LETTER_HUNTS, SNAKE_LETTERS } from './letter-hunt.js';

const weaponNames = { beam:"Beam", bomb:"bombs" };
const highSocietyRequirement = "Score "+SOLO_SCORE_ACHIEVEMENT.target.toLocaleString()+" points in one solo run";
const grandTourRequirement = "Earn three solo stars in every habitat";

function element(tag,className,text) {
  const node=document.createElement(tag);
  if (className) node.className=className;
  if (text!==undefined) node.textContent=text;
  return node;
}

function stars(amount) {
  const node=element("span","rating-stars");
  node.setAttribute("aria-label",amount+" out of 3 stars");
  node.role="img";
  for (let i=0;i<3;i++) {
    const star=element("span",i<amount?"earned":"","★");
    star.setAttribute("aria-hidden","true");
    node.append(star);
  }
  return node;
}

export function createProgressMenu(store,maps,onEquip,drawPreview) {
  const dialog=document.querySelector("#progress-dialog");
  const tabs=[...dialog.querySelectorAll("[data-progress-tab]")];
  const notice=document.querySelector("#progress-notice");
  const rating=document.querySelector("#run-rating");
  const mapRatings=[...document.querySelectorAll(".map-option[data-map]")].map(button=>{
    const label=element("span","map-rating");
    button.querySelector("strong").parentElement.append(label);
    return { map:button.dataset.map, label };
  });
  let active="habitats", noticeTimer;

  function syncRatings() {
    for (const {map,label} of mapRatings) label.replaceChildren(stars(store.stars(map)));
  }

  function habitatsPanel() {
    const cards=Object.entries(ARENA_RATINGS).map(([map,{scores,reward}])=>{
      const card=element("article","progress-card");
      card.dataset.theme=map;
      const top=element("div","progress-card-top");
      const thumb=element("span","map-thumb "+map+"-thumb");
      const title=element("div");
      const best=store.best(map);
      title.append(element("strong","",maps[map].title),element("small","progress-secondary",best?"Solo best "+best.toLocaleString():"No solo record yet"));
      top.append(thumb,title,stars(store.stars(map)));
      const goals=element("div","star-goals");
      for(const [i,score] of scores.entries()){
        const goal=element("span",best>=score?"reached":"");
        const points=score.toLocaleString();
        goal.setAttribute("aria-label",(i+1)+" stars at "+points+" points");
        goal.append(element("b","", "★".repeat(i+1)),element("span","",points));
        goals.append(goal);
      }
      const label=store.isUnlocked(reward)?"Unlocked ":"Three-star reward ";
      const item=element("small","progress-reward");
      item.append(element("span","",label),element("strong","",COSMETICS[reward].name));
      card.append(top,goals,item);
      return card;
    });
    document.querySelector("#progress-habitats").replaceChildren(...cards);
  }

  function achievementsPanel() {
    function cardFor(achievement,score,description,symbol,reward) {
      const {target}=achievement;
      const current=Math.min(target,score);
      const complete=current>=target;
      const card=element("article","progress-card");
      card.dataset.complete=String(complete);
      const top=element("div","progress-card-top");
      const medal=element("span","progress-medal",complete?"✓":symbol);
      medal.setAttribute("aria-hidden","true");
      const title=element("div");
      title.append(element("strong","",achievement.name),element("small","progress-secondary",description));
      top.append(medal,title,element("span","achievement-count",complete?"Earned":current.toLocaleString()+" / "+target.toLocaleString()));
      const meter=element("progress","achievement-meter");
      meter.max=target;
      meter.value=current;
      meter.setAttribute("aria-label",achievement.name);
      card.append(top,meter);
      if(reward) card.append(element("small","progress-reward","Reward · "+reward));
      return card;
    }
    const solo=ACHIEVEMENTS.map(achievement=>cardFor(achievement,store.defeats(achievement.weapon),
      "Defeat "+achievement.target+(achievement.target===1?" patrol":" patrols")+" with "+weaponNames[achievement.weapon],
      achievement.weapon==="beam"?"✦":"✹",COSMETICS[achievement.reward]?.name));
    const hunts=Object.entries(LETTER_HUNTS).map(([map,{name,time,pet}])=>{
      const best=store.letterTime(map);
      const target=SNAKE_LETTERS.length;
      return cardFor({name,target},best ? target : 0,best
        ? "Best time · "+(best/1000).toFixed(1)+"s"
        : "Spell SNAKE in order in "+time+"s", "S",PETS[pet].name+" · "+PETS[pet].species);
    });
    const highSociety=cardFor(SOLO_SCORE_ACHIEVEMENT,store.soloBest,
      highSocietyRequirement, "★", COSMETICS[SOLO_SCORE_ACHIEVEMENT.reward].name);
    const {pet,target}=ALL_STAR_ACHIEVEMENT;
    const grandTour=cardFor(ALL_STAR_ACHIEVEMENT,store.isPetUnlocked(pet) ? target : store.threeStarHabitats,
      grandTourRequirement,"★",PETS[pet].name+" · "+PETS[pet].species);
    const pirate=cardFor(MULTIPLAYER_ACHIEVEMENT,store.knockouts,
      "Score "+MULTIPLAYER_ACHIEVEMENT.target+" rival knockouts", "⚓",COSMETICS[MULTIPLAYER_ACHIEVEMENT.reward].name);
    document.querySelector("#progress-achievements").replaceChildren(
      element("h3","progress-category","Solo scoring"),highSociety,grandTour,
      element("h3","progress-category","Solo letter hunts"),...hunts,element("h3","progress-category","Solo combat"),...solo,
      element("h3","progress-category","Multiplayer"),pirate,
    );
  }

  function gearRequirement(id) {
    if (!id) return "";
    if (id===SOLO_SCORE_ACHIEVEMENT.reward) return highSocietyRequirement;
    for (const [map,{scores,reward}] of Object.entries(ARENA_RATINGS)) {
      if (reward===id) return "Earn "+scores[2].toLocaleString()+" points in "+maps[map].title;
    }
    const achievement=ACHIEVEMENTS.find(entry=>entry.reward===id);
    if (id===MULTIPLAYER_ACHIEVEMENT.reward) return "Earn "+MULTIPLAYER_ACHIEVEMENT.name+" in multiplayer";
    return achievement ? "Earn "+achievement.name : "";
  }

  function equipmentPanel(kind,items,equippedId,isUnlocked,equip,requirement) {
    const list=document.querySelector("#"+kind+"-options");
    const canvas=document.querySelector("#"+kind+"-preview");
    const equipButton=document.querySelector("#"+kind+"-equip");
    const name=document.querySelector("#"+kind+"-name");
    const hint=document.querySelector("#"+kind+"-requirement");
    const empty=kind==="pet" ? "No pet" : "No gear";
    let selected=equippedId();

    function update() {
      const item=items[selected];
      const equipped=equippedId()===selected;
      const unlocked=isUnlocked(selected);
      drawPreview(canvas,kind,selected);
      name.textContent=item?.species ? item.name+" · "+item.species : item?.name ?? empty;
      hint.textContent=unlocked ? "" : requirement(selected);
      equipButton.textContent=equipped?"Equipped":unlocked?"Equip":"Locked";
      equipButton.disabled=equipped || !unlocked;
      for (const button of list.children) {
        const id=button.dataset[kind] || null;
        button.setAttribute("aria-pressed",String(id===selected));
        button.querySelector("small").textContent=id===equippedId()?"Equipped":isUnlocked(id)?"Unlocked":"Locked";
      }
    }
    for (const id of [null,...Object.keys(items)]) {
      const button=element("button","gear-option");
      button.type="button";
      button.dataset[kind]=id ?? "";
      button.append(element("strong","",items[id]?.name ?? empty),element("small",""));
      button.addEventListener("click",()=>{ selected=id; update(); });
      list.append(button);
    }
    equipButton.addEventListener("click",()=>{
      if (!equip(selected)) return;
      onEquip(kind,equippedId());
      update();
    });
    return {selectEquipped(){selected=equippedId();}, update};
  }
  const gear=equipmentPanel("gear",COSMETICS,()=>store.equipped,store.isUnlocked,store.equip,gearRequirement);
  const pets=equipmentPanel("pet",PETS,()=>store.equippedPet,store.isPetUnlocked,store.equipPet,
    id=>id===ALL_STAR_ACHIEVEMENT.pet ? grandTourRequirement
      : "Finish the letter hunt in "+Object.entries(LETTER_HUNTS).filter(([,hunt])=>hunt.pet===id)
        .map(([map])=>maps[map].title).join(" or "));

  function render() {
    for (const tab of tabs) {
      const name=tab.dataset.progressTab;
      tab.setAttribute("aria-pressed",String(name===active));
      document.querySelector("#progress-"+name).hidden=name!==active;
    }
    if (active==="habitats") habitatsPanel();
    else if (active==="achievements") achievementsPanel();
    else if (active==="gear") gear.update();
    else pets.update();
  }

  for (const tab of tabs) tab.addEventListener("click",()=>{
    active=tab.dataset.progressTab;
    render();
  });

  document.querySelector("#open-progress").addEventListener("click",()=>{
    gear.selectEquipped();
    pets.selectEquipped();
    dialog.showModal();
    render();
  });
  window.addEventListener("storage",event=>{
    if(event.key!==PROGRESS_KEY) return;
    store.reload();
    syncRatings();
    onEquip("gear",store.equipped);
    onEquip("pet",store.equippedPet);
    if(dialog.open) render();
  });
  syncRatings();
  return {
    syncRatings,
    showRating(map,score) {
      rating.replaceChildren(stars(starsForScore(map,score)),element("span","",maps[map].title+" · Peak "+score.toLocaleString()));
      rating.hidden=false;
    },
    clearRating() { rating.hidden=true; },
    announce(title,description) {
      notice.querySelector("strong").textContent=title;
      notice.querySelector("small").textContent=description;
      notice.hidden=false;
      clearTimeout(noticeTimer);
      noticeTimer=setTimeout(()=>{notice.hidden=true;},3200);
    },
  };
}
