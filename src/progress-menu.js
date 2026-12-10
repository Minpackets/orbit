import { ACHIEVEMENTS, ARENA_RATINGS, COSMETICS, MULTIPLAYER_ACHIEVEMENT, PROGRESS_KEY, starsForScore } from "./progression.js";

const weaponNames = { beam:"Beam", bomb:"bombs" };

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

export function createProgressMenu(store,maps,onEquip,drawGear) {
  const dialog=document.querySelector("#progress-dialog");
  const tabs=[...dialog.querySelectorAll("[data-progress-tab]")];
  const notice=document.querySelector("#progress-notice");
  const rating=document.querySelector("#run-rating");
  const gearList=document.querySelector("#gear-options");
  const equipButton=document.querySelector("#gear-equip");
  const mapRatings=[...document.querySelectorAll(".map-option[data-map]")].map(button=>{
    const label=element("span","map-rating");
    button.querySelector("strong").parentElement.append(label);
    return { map:button.dataset.map, label };
  });
  let active="habitats", selected=null, noticeTimer;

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
    function cardFor(achievement,score,description,symbol) {
      const {target,reward}=achievement;
      const current=Math.min(target,score);
      const complete=current>=target;
      const card=element("article","progress-card");
      card.dataset.complete=String(complete);
      const top=element("div","progress-card-top");
      const medal=element("span","progress-medal",complete?"✓":symbol);
      medal.setAttribute("aria-hidden","true");
      const title=element("div");
      title.append(element("strong","",achievement.name),element("small","progress-secondary",description));
      top.append(medal,title,element("span","achievement-count",complete?"Earned":current+" / "+target));
      const meter=element("progress","achievement-meter");
      meter.max=target;
      meter.value=current;
      meter.setAttribute("aria-label",achievement.name);
      card.append(top,meter);
      if(reward) card.append(element("small","progress-reward","Reward · "+COSMETICS[reward].name));
      return card;
    }
    const solo=ACHIEVEMENTS.map(achievement=>cardFor(achievement,store.defeats(achievement.weapon),
      "Defeat "+achievement.target+(achievement.target===1?" patrol":" patrols")+" with "+weaponNames[achievement.weapon],
      achievement.weapon==="beam"?"✦":"✹"));
    const pirate=cardFor(MULTIPLAYER_ACHIEVEMENT,store.knockouts,
      "Score "+MULTIPLAYER_ACHIEVEMENT.target+" rival knockouts", "⚓");
    document.querySelector("#progress-achievements").replaceChildren(
      element("h3","progress-category","Solo"),...solo,element("h3","progress-category","Multiplayer"),pirate,
    );
  }

  function requirement(id) {
    if (!id) return "";
    for (const [map,{scores,reward}] of Object.entries(ARENA_RATINGS)) {
      if (reward===id) return "Earn "+scores[2].toLocaleString()+" points in "+maps[map].title;
    }
    const achievement=ACHIEVEMENTS.find(entry=>entry.reward===id);
    if (id===MULTIPLAYER_ACHIEVEMENT.reward) return "Earn "+MULTIPLAYER_ACHIEVEMENT.name+" in multiplayer";
    return achievement ? "Earn "+achievement.name : "";
  }

  function updateGear() {
    const item=COSMETICS[selected];
    const equipped=store.equipped===selected;
    const unlocked=store.isUnlocked(selected);
    drawGear(selected);
    document.querySelector("#gear-name").textContent=item?.name ?? "No gear";
    document.querySelector("#gear-requirement").textContent=unlocked ? "" : requirement(selected);
    equipButton.textContent=equipped?"Equipped":unlocked?"Equip":"Locked";
    equipButton.disabled=equipped || !unlocked;
    for (const button of gearList.children) {
      const id=button.dataset.gear || null;
      button.setAttribute("aria-pressed",String(id===selected));
      button.querySelector("small").textContent=id===store.equipped?"Equipped":store.isUnlocked(id)?"Unlocked":"Locked";
    }
  }

  for(const id of [null,...Object.keys(COSMETICS)]) {
    const button=element("button","gear-option");
    button.type="button";
    button.dataset.gear=id ?? "";
    button.append(element("strong","",COSMETICS[id]?.name ?? "No gear"),element("small",""));
    button.addEventListener("click",()=>{ selected=id; updateGear(); });
    gearList.append(button);
  }
  equipButton.addEventListener("click",()=>{
    if (!store.equip(selected)) return;
    onEquip(store.equipped);
    updateGear();
  });

  function render() {
    for (const tab of tabs) {
      const name=tab.dataset.progressTab;
      tab.setAttribute("aria-pressed",String(name===active));
      document.querySelector("#progress-"+name).hidden=name!==active;
    }
    if (active==="habitats") habitatsPanel();
    else if (active==="achievements") achievementsPanel();
    else updateGear();
  }

  for (const tab of tabs) tab.addEventListener("click",()=>{
    active=tab.dataset.progressTab;
    render();
  });

  document.querySelector("#open-progress").addEventListener("click",()=>{
    selected=store.equipped;
    dialog.showModal();
    render();
  });
  window.addEventListener("storage",event=>{
    if(event.key!==PROGRESS_KEY) return;
    store.reload();
    syncRatings();
    onEquip(store.equipped);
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
