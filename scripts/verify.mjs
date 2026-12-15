import { readFile, readdir, stat } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { modelBuild } from '../dist/ui/build.js';

const root=resolve(process.argv[2]??'dist/snapshot');
const D=JSON.parse(await readFile(join(root,'catalog.json'),'utf8'));
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
assert.equal(D.schema,1);
assert.match(D.commit,/^[a-f0-9]{40}$/);
assert.match(D.version,/^V\d+\.\d+(?:\.\d+)?$/);
assert.equal(D.screens.length,5,'Missing screenshots of the published game');
for(const screen of D.screens){
  assert.equal(screen.version,D.version,'Screenshot version differs from the catalog');
  assert.match(screen.image,/^snapshot\/qa\/portal-gallery\/[^/]+\.png$/);
}
assert.equal(D.installUrl,'https://unextt.github.io/legacy-of-summoners/');
assert.equal(D.gameUrl,D.installUrl,'Every portal play link must target the update-checking PWA launcher');
assert.ok(Number.isFinite(Date.parse(D.syncedAt)));
assert.ok(Number.isFinite(D.riftUnlock)&&D.riftUnlock>=1);
const manifest=D.assets;
for(const [path,digest] of Object.entries(manifest)){
  assert.match(path,/^(?:assets|qa)\/[\w./-]+\.(?:png|webp|jpg)$/);
  assert.ok(!path.includes('..'));
  const bytes=await readFile(join(root,path));
  assert.equal(hash(bytes),digest,path);
  assert.ok(bytes.length<1024*1024*10,path);
}
const paths=new Set();
function checkAssets(value){
  if(typeof value==='string'&&value.startsWith('snapshot/')){
    const asset=value.slice('snapshot/'.length);
    assert.ok(Object.hasOwn(manifest,asset),'Image absent from manifest: '+value);
    paths.add(asset);
  }else if(value&&typeof value==='object')Object.values(value).forEach(checkAssets);
}
checkAssets(D);
assert.equal(paths.size,Object.keys(manifest).length,'Unused game artwork in snapshot');
const engine=await readFile(join(root,'engine.js'),'utf8');
assert.ok(engine.endsWith('\nexport { Game };\n'));
assert.equal(hash(engine.slice(0,-'\nexport { Game };\n'.length)),D.engineHash);
assert.ok(!/\b(?:fetch|XMLHttpRequest|navigator\.serviceWorker|localStorage|document\.cookie)\s*(?:\(|\.)/.test(engine),'Engine depends on outside I/O');
const { Game:G }=await import(pathToFileURL(join(root,'engine.js')).href);
const idSet=rows=>new Set(rows.map(x=>x.id));
for(const [key,expected] of [
  ['pets',Object.keys(G.pets)],['items',Object.keys(G.gear)],['skills',Object.keys(G.skills)],['enemies',G.enemies.map(x=>x.id)],
  ['dungeons',Object.keys(G.dungeons)],['rifts',Object.keys(G.Rifts.themes)],['bossCards',Object.keys(G.bossCards)],['chests',Object.keys(G.Echo.chest)],
  ['classes',Object.keys(G.paths)],['sets',Object.keys(G.setCatalog)]
]){
  const ids=idSet(D[key]);
  assert.equal(ids.size,D[key].length,'Duplicate id in '+key);
  for(const id of expected)assert.ok(ids.has(id),'Missing '+key+'/'+id);
}
for(const c of D.classes){
  assert.deepEqual(c.specs.map(s=>s.id),G.paths[c.id].specs);
  for(const [card,isSpec] of [[c,false],...c.specs.map(s=>[s,true])]){
    assert.equal(card.name,isSpec?G.specs[card.id].name:G.paths[card.id].name);
    assert.ok(card.image&&card.emblem&&card.desc&&card.level>0&&card.job>0,'Missing published game UI fields: '+card.id);
    assert.equal(card.job,isSpec?D.specJob:D.classJob);
    assert.ok(card.level>=(isSpec?D.specLevel:D.classLevel));
  }
}
for(const zone of D.zones){
  assert.ok(zone.enemies.every(id=>idSet(D.enemies).has(id))&&zone.dungeons.every(id=>idSet(D.dungeons).has(id)),zone.id);
}
for(const x of D.bossCards)assert.equal(x.abilityText,G.BossSignature.describe(x.id));
for(const x of D.chests)assert.deepEqual(x.weights,G.Echo.chest[x.id].weights);
const versions=D.news.publishedHistory;
assert.ok(Array.isArray(versions));
assert.ok(versions.every(x=>/^[a-f0-9]{40}$/.test(x.sha)&&/^https:\/\/github\.com\/Unextt\/legacy-of-summoners\/actions\/runs\/\d+$/.test(x.url)&&Number.isFinite(Date.parse(x.date))));
if(versions.length)assert.equal(versions.find(x=>x.sha===D.commit)?.version,D.version);
const baseline=G.fresh('Исходные формулы');
const h=modelBuild(G,{race:baseline.race}).stats;
assert.equal(h.hp,G.maxHp(baseline));
assert.equal(h.mp,G.maxMp(baseline));
assert.equal(h.atk,G.attack(baseline));
let builds=0;
for(const race of D.races)for(const path of D.classes)for(const spec of path.specs){
  const gear=Object.fromEntries(Object.keys(G.slots).map(slot=>[slot,{
    id:Object.entries(G.gear).filter(([,g])=>g.slot===slot).sort(([,a],[,b])=>b.lv-a.lv)[0][0],rarity:5,plus:10,grade:5
  }]));
  const x=modelBuild(G,{level:D.maxLevel,race:race.id,path:path.id,spec:spec.id,job:15,gear,
    pet:D.pets.at(-1).id,petLevel:D.maxLevel,petStage:3,petPlus:2,petTraining:2,boss:D.bossCards.at(-1).id,bossRank:3,
    wing:D.items.filter(x=>x.slot==='wing').at(-1).id});
  assert.equal(x.state.spec,spec.id);
  assert.equal(G.equipped(x.state).length,Object.keys(G.slots).length);
  assert.equal(x.stats.hp,G.maxHp(x.state));
  assert.equal(x.stats.atk,G.attack(x.state));
  assert.ok(x.state.activePet&&x.state.echo.worn.wing&&x.state.bossCard,'Build omitted a selected bonus');
  assert.ok(Object.values(x.stats).every(Number.isFinite),'Build has invalid stats');
  builds++;
}
for(const [id,g] of Object.entries(G.gear)){
  const row=D.items.find(x=>x.id===id);
  if(row.forgeGroup!==undefined){assert.equal(row.forgeGroup,g.rank,id+' forge group');assert.equal(row.rank,1+[10,20,30,40,50,65,80,90,100,110,120,135,150].filter(n=>g.lv>=n).length,id+' display rank');}else assert.equal(row.rank,g.rank,id+' legacy rank');
  if(g.art32)assert.equal(row.image,'snapshot/assets/equipment/loot32/'+g.art32+'.webp',id);
  if(g.fate){
    assert.equal(row.image,'snapshot/assets/fate/hero/'+id+'.webp',id);
    assert.ok(row.source&&row.drops.length===0,id+' source');
    const x=modelBuild(G,{level:D.maxLevel,gear:{[g.slot]:{id,rarity:0,plus:0,grade:1}}});
    assert.ok(G.equipped(x.state).includes(id),id+' planner');
    assert.equal(G.rarityOf(x.state.items[id],g),g.fate.rarity,id+' rarity');
  }
}
console.log('PASS '+D.version+' | '+Object.keys(manifest).length+' images | '+builds+' class/race formula scenarios');
