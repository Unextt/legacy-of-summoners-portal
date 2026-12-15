import { copyFile, mkdir, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { rmSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { loadGame } from './game-source.mjs';
import { installSnapshot } from './snapshot.mjs';

const [gameDir, destination, historyFile] = process.argv.slice(2);
if (!gameDir || !destination) throw Error('Usage: node scripts/export-game.mjs GAME_CHECKOUT SNAPSHOT_DIR [VERIFIED_RELEASES_JSON]');
const game = resolve(gameDir);
const target = resolve(destination);
const stage = target + '.candidate-' + process.pid;
const screenStage = stage + '.screens';
process.on('exit',()=>{
  rmSync(stage,{recursive:true,force:true});
  rmSync(screenStage,{recursive:true,force:true});
});
const git = (...args) => execFileSync('git', args, {cwd:game,encoding:'utf8'}).trim();
const read = file => readFile(join(game,file),'utf8');
const sha = value => createHash('sha256').update(value).digest('hex');
const assert = (ok, message) => { if (!ok) throw Error(message); };
const expose = obj => Object.entries(obj).map(([id,row])=>({id,...row}));
const text = value => String(value??'').trim();
const assetManifest = {};

assert(!git('status','--porcelain','--untracked-files=no'),'Source checkout contains tracked changes');
const commit = git('rev-parse','HEAD');
const { G, A, html, launch, engine, version, subtitle, dropPool } = await loadGame(game);
const demo = G.fresh('Энциклопедия');
const stock = G.fresh('Проверка ассортимента');
stock.lv=G.MAX_LEVEL;
stock.gold=1e7;
stock.crystals=1e7;
const has = (obj,key) => Object.hasOwn(obj,key);

async function asset(path, required=true, root=game) {
  if (!path) {
    if (required) throw Error('Artwork mapping is missing');
    return null;
  }
  assert(/^(assets|qa)\/[a-zA-Z0-9._/-]+\.(?:png|webp|jpg)$/.test(path) && !path.includes('..'),'Unsafe artwork path '+path);
  const bytes = await readFile(join(root,path)).catch(error=>{
    if (!required && error.code==='ENOENT') return null;
    throw error;
  });
  if (!bytes) return null;
  if (!has(assetManifest,path)) {
    assert(bytes.length>100 && bytes.length<10*1024*1024 && (
      bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])) ||
      bytes.toString('ascii',0,4)==='RIFF' && bytes.toString('ascii',8,12)==='WEBP' ||
      bytes[0]===255 && bytes[1]===216
    ),'Invalid artwork '+path);
    const file = join(stage,path);
    await mkdir(dirname(file),{recursive:true});
    await writeFile(file,bytes);
    assetManifest[path]=sha(bytes);
  }
  return 'snapshot/'+path;
}
const itemArt = async (id,slot) => asset(A.gear(G,id) || A.lookup('equipment',id) || A.lookup('equipment',{
  weapon:'staff',armor:'robe',head:'hood',feet:'boots',ring:'ring',belt:'belt'
}[slot]));
const itemStats = ['atk','def','hp','magic','mp'];
const statEntries = (record,keys=itemStats) => Object.fromEntries(keys.filter(k=>Number.isFinite(record[k])).map(k=>[k,record[k]]));
const role = id => ({attack:'Атака',guard:'Защита',heal:'Лечение'})[G.Echo.petStyle(id)];
const zoneName = index => G.zones[index]?.name;
const enemyName = id => G.enemies.find(e=>e.id===id)?.name;
const dungeonsByEnemy = id => expose(G.dungeons).filter(d=>d.rooms.includes(id));
const runtimeWin=engine.slice(engine.indexOf('function win('),engine.indexOf('function rollEnemyDamage('));
const readRate=(expression,name)=>{
  const raw=runtimeWin.match(expression)?.[1];
  assert(raw!==undefined,'Missing source rule: '+name);
  return Number(raw);
};
const dropRates={
  cubes:readRate(/rng\(\)<(\.\d+)\|\|e\.boss\)\{s\.cubes/, 'attack cube'),
  armorCubes:readRate(/rng\(\)<(\.\d+)\)\{s\.armorCubes/, 'armor cube'),
  skillCubes:readRate(/rng\(\)<(\.\d+)\)\{s\.skillCubes/, 'skill cube'),
  stone:readRate(/rng\(\)<(\.\d+)\)\{const st=Object\.keys\(stoneTypes\)/, 'stone'),
  skillCard:readRate(/rng\(\)<(\.\d+)\)\{const keys=Object\.keys\(skills\)/, 'skill card'),
  gear:readRate(/e\.boss\|\|rng\(\)<(\.\d+)\)\{const list=Object\.keys\(gear\)/, 'equipment'),
  eternalRelic:readRate(/e\.id==='eternalTrialBoss'&&rng\(\)<(\.\d+)\?'eternal_relic'/,'eternal relic')
};
const rule=runtimeWin.match(/const list=Object\.keys\(gear\)\.filter\((k=>[^;]+)\);const (?:k|legacy)=e\.id/);
assert(rule,'Missing equipment drop pool');
const gearPool=(enemy)=>dropPool(enemy,rule[1]);

async function releases() {
  const files = ['RELEASE_V0122_RC1.md','V0.14_HANDOFF.md',...(await readdir(join(game,'docs'))).filter(f=>/^(?:V0\d+[-_](?:RELEASE|LIVING-WORLD|UI10-RC1)|R14_RC2_RELEASE)\.md$/.test(f)).map(f=>'docs/'+f)];
  const publishedHistory=historyFile?JSON.parse(await readFile(historyFile,'utf8')):[];
  assert(Array.isArray(publishedHistory),'Invalid release history');
  const archive=[];
  for(const path of files) {
    const body=await read(path);
    const heading=body.split('\n').find(x=>x.startsWith('# '))?.slice(2)||basename(path);
    const versionLabel=heading.match(/V(0\.\d+(?:\.\d+)?)/i)?.[0]||path.match(/V0(\d{2})/i)?.[1]?.replace(/^/,'V0.');
    if(!versionLabel)continue;
    const sections=[];
    let current=null;
    for(const line of body.split('\n')){
      if(/^#{2,3} /.test(line)){
        const title=line.replace(/^#+ /,'').trim();
        current=/qa|ci\b|провер|воспроиз|приёмк|git|публикац|руководство сборк|блокер|артефакт|следующ|кандидат|roadmap/i.test(title)?null:{title,lines:[]};
        if(current) sections.push(current);
      }else if(current && /^[-*] \S|^\d+\. \S/.test(line) && !/\bCI\b|\bSHA\b|[0-9a-f]{28,}|\bmain\b|^[-*] \x60(?:qa|docs)\//i.test(line)){
        current.lines.push(line.replace(/^(?:[-*]|\d+\.) /,'').replace(/\x60/g,'').replace(/\*\*/g,'').trim());
      }
    }
    const clean=sections.filter(section=>section.lines.length).slice(0,8).map(x=>({...x,lines:x.lines.slice(0,10)}));
    if(!clean.length && /V017_RELEASE/i.test(path)){
      const scope=body.split("## Scope")[1]?.trim().split(String.fromCharCode(10))[0];
      if(scope)clean.push({title:'Коллекция боссов',lines:[scope]});
    }
    if(clean.length) archive.push({id:'doc-'+path.replace(/[^\w]+/g,'-'),name:heading.replace(/\s*RC[12]\b/g,''),version:versionLabel.toUpperCase(),sections:clean,path});
  }
  return {archive,publishedHistory};
}

const news = await releases();
const mainArt = {
  logo:await asset('assets/r11art/menu-logo.webp'),
  portal:await asset('assets/r11art/menu.webp'),
  hero:await asset('assets/city/panorama-2.webp'),
  evening:await asset('assets/city/panorama-3.webp'),
  horizon:await asset('assets/city/panorama-13.webp')
};
const galleryPath='qa/portal-gallery';
const rendered=join(screenStage,galleryPath);
console.log(execFileSync(process.execPath,[join(import.meta.dirname,'game-gallery.cjs'),game,rendered],{encoding:'utf8'}).trim());
const launchPath=launch.match(/<a\s+href="([a-z0-9._/-]+[.]html)"[^>]*>Войти в игру<\/a>/i)?.[1];
assert(launchPath&&!launchPath.startsWith('/')&&!launchPath.includes('..'),'Game launch URL changed');
const gameRoot='https://unextt.github.io/legacy-of-summoners/';
const {professions:readProfessions,races:readRaces}=JSON.parse(await readFile(join(rendered,'professions.json'),'utf8'));
assert(readRaces.length===Object.keys(G.races).length,'Game race selection differs from engine');
const raceCards=[];
for(const race of readRaces){
  const r=G.races[race.id];
  assert(r?.name===race.name&&race.summary&&race.description,'Game race card differs from engine: '+race.id);
  raceCards.push({...r,id:race.id,desc:race.description,summary:race.summary,image:await asset(race.image),
    skills:await Promise.all(G.raceSlots.map(async id=>{
      const a=G.racialSkill({...demo,race:race.id},id);
      return {id,...a,image:await asset(A.skill(id),false)};
    }))});
}

async function classRecord(card,entry) {
  assert(card.name===entry?.name&&card.description&&card.level>0&&card.job>0,'Game profession card differs from engine: '+card.id);
  return {id:card.id,name:card.name,desc:card.description,image:await asset(card.image),emblem:await asset(card.emblem),
    level:card.level,job:card.job};
}
const classCards=[];
for(const card of readProfessions){
  const gameClass=G.paths[card.id];
  assert(gameClass && gameClass.specs.every((id,i)=>card.specs[i]?.id===id)&&card.specs.length===gameClass.specs.length,'Game specialization list differs from engine: '+card.id);
  const specs=await Promise.all(card.specs.map(spec=>classRecord(spec,G.specs[spec.id])));
  classCards.push({...await classRecord(card,gameClass),specs});
}
const skills=[];
for(const a of expose(G.skills)) skills.push({...a,image:await asset(A.skill(a.id),false)});
const pets=[];
for(const p of expose(G.pets)){
  const m=G.petMeta[p.id], mature=G.newPet(p.id), base=G.newPet(p.id);
  mature.stage=2;
  const stages=[];
  for(let stage=1;stage<=3;stage++){
    stages.push({stage,cap:G.petStageCap({...base,stage}),evolveAt:stage<3?G.petEvolveLevel(stage===1?base:mature):null,image:await asset(A.pet(p.id,stage))});
  }
  pets.push({...p,id:p.id,rarity:m.tier,role:role(p.id),unity:m.unity,image:await asset(A.petBookCard(p.id)),stages,
    rules:G.petRules[p.id],skill:G.individualPetSkills[p.id],
    drop:p.drop??.22,shop:m.dropOnly?null:m.price,
    shopRequirement:G.petShopQuote?G.petShopQuote(G.fresh('Portal'),p.id).requirement||null:null,
    market:Object.values(G.tradeGoods).some(v=>v.pet===p.id),
    sources:G.enemies.filter(e=>e.pet===p.id).map(e=>({id:e.id,name:e.name,region:zoneName(e.zone),level:e.lv}))
  });
}
const gear=[];
// The rank-aware launcher uses a separate visual progression; old snapshots remain compatible.
const rankAware=html.includes('function gearDisplayRank(g)');
const displayRank=lv=>1+[10,20,30,40,50,65,80,90,100,110,120,135,150].filter(n=>lv>=n).length;
for(const g of expose(G.gear)){
  const shopState={...stock,owned:[...stock.owned],items:{...stock.items},extraGear:{...stock.extraGear}};
  gear.push({id:g.id,name:g.name,slot:g.slot,category:G.slots[g.slot],level:g.lv,rank:rankAware?displayRank(g.lv):g.rank,forgeGroup:rankAware?g.rank:undefined,
    stats:statEntries(g),rarity:G.rarityNames[G.rarityOf(G.blankItem(),g)],dropOnly:!!g.dropOnly,
    buy:G.buy(shopState,g.id)?g.price:null,description:G.namedCatalog[g.id]?.name,
    drops:G.enemies.filter(e=>gearPool(e).includes(g.id)).map(e=>e.id),
    effects:G.namedCatalog[g.id]?.effects,set:G.setFamily(g.id),
    source:g.fate?({elite:'Элитные враги',boss:'Боссы',dungeon:'Подземелья',rift:'Разломы'}[g.fate.source]+' · особая добыча'):undefined,
    image:await itemArt(g.id,g.slot)
  });
}
const echo=[];
const riftAliases={riftSeal:'r4-8',riftHeart:'r4-4',riftHourglass:'r5-8'};
for(const m of Object.values(G.Echo.catalog)){
  const fullStats=m.slot==='wing'?G.Echo.wingBonuses({...demo,lv:G.MAX_LEVEL},m.id):{};
  echo.push({id:m.id,name:m.name,slot:m.slot,category:m.slot==='wing'?'Крылья':'Реликвии',level:m.level,tier:m.tier,
    rarity:G.Echo.rarity[m.tier],image:await asset(A.echo(riftAliases[m.id]??m.id,m.slot)),
    stats:fullStats,statsAt:m.slot==='wing'?G.MAX_LEVEL:null,
    fixed:m.fixed?G.Echo.effects[m.fixed]:null,
    source:m.source==='eternalRifts'?'Разломы Вечности':G.Echo.meetings[m.source]?.name??null
  });
}
const resources=[];
for(const [id,title] of Object.entries({potions:'Зелье лечения',...G.materials,mirror:'Зеркало приручения',petPowder:'Защитный порошок питомца',gold:'Золото',crystals:'Кристаллы',souls:'Энергия душ',stamina:'Выносливость'})){
  const state={...stock,owned:[...stock.owned],items:{...stock.items},extraGear:{...stock.extraGear}};
  const buy=G.buy(state,id==='potions'?'potion':id);
  resources.push({id:'resource-'+id,name:G.tradeGoods[id]?.name||title,slot:'resource',category:id==='potions'?'Расходуемые':'Материалы и ресурсы',
    image:await asset(A.resource(id),false),market:G.tradeGoods[id]?.base, buy:buy?(stock.gold!==state.gold?{value:stock.gold-state.gold,currency:'золота'}:{value:stock.crystals-state.crystals,currency:'кристалла(ов)'}):null});
}
for(const t of expose(G.stoneTypes)){
  resources.push({id:t.id,name:t.name,slot:'stone',category:'Камни душ',rarity:G.stoneQualityNames[t.quality],level:G.stoneLevels[t.quality],
    rank:rankAware?undefined:t.minRank,forgeGroup:rankAware?t.minRank:undefined,stats:{[t.stat]:G.stoneValue(t.id,t.minRank)},statsAtRank:t.minRank,
    image:await asset(A.resource(t.family)||('assets/resource/'+t.family+'.png'),false)});
}
for(const [id,name] of [['dungeonKey','Ключ подземелья'],['hiddenKey','Ключ скрытого подземелья']]){
  resources.push({id,name,slot:'key',category:'Материалы и ресурсы',image:await asset(A.resource(id)),source:'Ключи для следующих подземелий выдаются за прохождение связанных подземелий.'});
}
for(const pet of pets) resources.push({id:'petcard-'+pet.id,name:'Карта питомца · '+pet.name,slot:'petcard',category:'Материалы и ресурсы',rarity:pet.rarity,
  image:await asset(A.petCard(pet.id)),source:pet.sources.map(v=>v.name).join(', '),pet:pet.id});
for(const skill of skills) resources.push({id:'skillcard-'+skill.id,name:'Карта навыка · '+skill.name,slot:'skillcard',category:'Материалы и ресурсы',image:skill.image,
  source:'Карты навыков можно получить в боях. Карты одного вида объединяются для усиления навыка.'});
const enemies=[];
for(const e of G.enemies){
  const [interval,def,resist]=G.enemyRules[e.id];
  enemies.push({...e,image:await asset(A.enemy(e)),region:zoneName(e.zone),dungeons:dungeonsByEnemy(e.id).map(d=>({id:d.id,name:d.name})),
    stats:{hp:e.hp,atk:e.atk,def,resist,interval},loot:{xp:e.xp,jp:e.jp,gold:e.gold,card:e.pet?(G.pets[e.pet].drop??.22):null,bossCard:G.bossCards[e.id]?.chance??null,potion:G.CITY_POTION_DROP},
    category:e.boss?'Боссы':e.dungeonOnly?'Стражи подземелий':'Обычные противники',
    gearDrops:gearPool(e)
  });
}
const eliteAttack=engine.match(/s\.fight\.elite\?\(e\.lv<=15\?([\d.]+):([\d.]+)\):1\)/);
assert(eliteAttack,'Elite attack formula changed');
for(const e of enemies.filter(x=>!x.boss&&!x.dungeonOnly)){
  const s=G.fresh('Противник');
  s.lv=Math.max(5,e.lv-3);
  if(e.lv<s.lv-5 || e.lv>s.lv+3)continue;
  const zone=G.zones[e.zone];
  s.lv=Math.max(s.lv,zone.lv);
  if(zone.requires)s.bosses.push(zone.requires);
  s.encounterMeta.pending={kind:'elite',enemy:e.id};
  assert(G.encounterAccept(s),'Elite variant incompatible: '+e.id);
  enemies.push({...e,id:'elite-'+e.id,name:'Редкий: '+e.name,category:'Элитные противники',base:e.id,
    stats:{...e.stats,hp:s.fight.hp,atk:e.stats.atk*Number(eliteAttack[e.lv<=15?1:2])}});
}
for(const m of expose(G.Echo.meetings)){
  enemies.push({...m,id:'meeting-'+m.id,image:await asset(A.echo(m.id,'meeting')),category:'Редкие встречи',
    reward:G.Echo.chest[m.bonus]?.name??(m.bonus==='relic'?'Реликвия':'Карта питомца повышенного качества')});
}
const zones=[];
for(const [i,z] of G.zones.entries()){
  zones.push({id:'region-'+i,number:i,...z,level:z.lv,condition:enemyName(z.requires),city:G.cities[i],
    image:await asset(A.cityPanorama(i)),thumb:await asset(A.region(i)),
    enemies:G.enemies.filter(e=>e.zone===i&&!e.dungeonOnly).map(e=>e.id),
    dungeons:expose(G.dungeons).filter(d=>d.zone===i).map(d=>d.id),
    quests:expose(G.quests).filter(q=>q.city===i).map(({id,name,desc,need})=>({id,name,desc,need}))
  });
}
const dungeons=[];
for(const d of expose(G.dungeons)){
  dungeons.push({...d,level:d.lv,region:zoneName(d.zone),condition:G.dungeons[d.requires]?.name,
    image:await asset(A.dungeon(d.id)),enemyNames:d.rooms.map(enemyName)});
}
const rifts=expose(G.Rifts.themes).map(x=>({...x,level:G.Rifts.levels[x.tier],image:zones[x.zones[0]].image,region:x.zones.map(zoneName)}));
const bossCards=[];
for(const c of expose(G.bossCards)){
  const a=G.BossCollection.catalog[c.id],sig=G.BossSignature.catalog[c.id];
  bossCards.push({...c,image:await asset('assets/boss-cards/'+c.id+'.webp'),boss:enemyName(c.id),
    region:zoneName(G.enemies.find(e=>e.id===c.id).zone),passive:a,ability:sig.name,
    abilityText:G.BossSignature.describe(c.id),pity:G.BossCollection.limit(c.id),
    sets:G.BossSignature.sets.filter(s=>s.ids.includes(c.id)).map(s=>s.name)
  });
}
const parcels=[];
for(const zone of zones)for(const kind of Object.keys(G.City.parcelKinds)){
  const key=kind+':'+zone.number,p=G.City.parcelData(key);
  if(!p) continue;
  const city={...G.fresh('Справочник наград'),lv:G.MAX_LEVEL,zone:zone.number};
  city.cityStory.parcels[key]=1;
  const rewards=G.City.openParcel(city,key,()=>.5);
  assert(rewards?.lines?.length,'City parcel payload changed: '+key);
  parcels.push({id:key,name:p.name,kind,region:zone.name,city:zone.city.name,lines:kind==='gear'?['Один случайный подходящий предмет экипировки. Вариант зависит от уровня области и героя.']:rewards.lines});
}

const screens=[];
for(const [file,name] of [
  ['entry','Стартовый экран'],
  ['battle','Бой с Князем тумана'],
  ['inventory','Инвентарь'],
  ['pets','Питомцы'],
  ['city','Гавань Туманов']
]){
  const image=await asset(galleryPath+'/'+file+'.png',true,screenStage);
  screens.push({image,name,version});
}
const releaseNotes=[];
for(const ref of news.publishedHistory){
  if(ref.sha===commit && ref.title) releaseNotes.push(ref.title);
  if(ref.sha===commit && ref.notes) releaseNotes.push(...ref.notes);
}
const data={
  schema:1,version,subtitle,commit,syncedAt:new Date().toISOString(),engineHash:sha(engine),
  gameUrl:gameRoot, installUrl:gameRoot, mainArt,screens,
  maxLevel:G.MAX_LEVEL, riftUnlock:G.Rifts.unlock, classLevel:G.pathLevel(demo),classJob:G.pathJob(demo),specLevel:G.specLevel(demo),specJob:G.specJob(demo),
  limits:{offline:G.OFFLINE_LIMIT,trade:G.TRADE_OFFLINE_LIMIT,pets:G.PET_LIMIT,inventory:G.ITEM_LIMIT},
  races:raceCards,classes:classCards,skills,passives:expose(G.PM.catalog),growth:Object.entries(G.growthCatalog).map(([id,row])=>({...row,owner:row.id,id})),pets,
  items:[...gear,...echo,...resources],sets:expose(G.setCatalog),enemies,zones,dungeons,rifts,bossCards,bossSets:G.BossSignature.sets,
  bossRanks:{thresholds:G.BossCollection.thresholds,scales:G.BossCollection.scales},
  dropRates, chests:await Promise.all(expose(G.Echo.chest).map(async c=>({...c,image:await asset(A.echo(c.id,'chest'))}))),
  parcels,chestRules:{loot:G.Echo.loot,quality:G.Echo.chestQuality,rarity:G.Echo.rarity,meetings:G.Echo.meetings},
  news:{...news,releaseNotes},rarityNames:G.rarityNames,slots:G.slots,assets:assetManifest
};
assert(!['items','classes','races','pets','skills','enemies','zones','dungeons','bossCards','chests'].some(k=>!data[k].length),'A core catalog is empty');
for(const k of ['items','pets','skills','enemies','zones','dungeons','bossCards','chests','parcels']) {
  assert(new Set(data[k].map(x=>x.id)).size===data[k].length,'Duplicate identifiers: '+k);
}
assert(zones.length===G.cities.length&&bossCards.length===Object.keys(G.BossCollection.catalog).length,'Broken zone/boss-card references');
assert(chestTablesValid(data.chests),'Invalid chest weights or pity range');
assert(html.includes('function worldChestOdds') && G.stats(demo).atk===G.attack(demo) && Number.isFinite(G.maxHp(demo)),'Game API smoke test failed');
function chestTablesValid(chests){return chests.every(c=>c.weights.every(w=>w>=0&&Number.isFinite(w))&&Math.abs(c.weights.reduce((a,b)=>a+b,0)-100)<1e-6&&c.minimum<c.weights.length&&c.pity>0);}
await mkdir(stage,{recursive:true});
await writeFile(join(stage,'engine.js'),engine+'\nexport { Game };\n');
await writeFile(join(stage,'catalog.json'),JSON.stringify(data));
await copyFile(join(game,'ASSET-CREDITS.md'),join(stage,'asset-credits.md'));
console.log(execFileSync('python3',[join(import.meta.dirname,'optimize-art.py'),stage],{encoding:'utf8'}).trim());
await installSnapshot(stage,target);
console.log(JSON.stringify({version,commit,engineHash:data.engineHash,assets:Object.keys(assetManifest).length,counts:Object.fromEntries(['classes','pets','items','enemies','zones','dungeons','rifts','bossCards','chests','parcels'].map(k=>[k,data[k].length]))}));
