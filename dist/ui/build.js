import { byName, esc, num, option, pct, stat } from './shared.js';

const resultKeys=['hp','mp','atk','def','resist','crit','critMult','accuracy','evasion','attackSpeed','castSpeed','interval','petAttack','petPower'];
const format=(key,value)=>value==null?'—':['crit','critMult'].includes(key)?pct(value*100):
  ['accuracy','evasion','attackSpeed','castSpeed','petPower'].includes(key)?pct(value):key==='interval'?num(value)+' с':num(value);
const enchantSlots=new Set(['weapon','armor','head','feet']);
const finite=(value,min,max,fallback=min)=>Math.min(max,Math.max(min,Number.isFinite(Number(value))&&value!==''?Math.trunc(Number(value)):fallback));
const own=(values,key)=>Object.hasOwn(values,key);
const field=(label,content)=>'<label class="build-field"><span>'+esc(label)+'</span>'+content+'</label>';
const picker=(name,options,value,empty='Не выбрано')=>'<select name="'+name+'">'+
  (empty?option('',empty,value):'')+options.map(([key,label])=>option(key,label,value)).join('')+'</select>';
const number=(name,value,min,max)=>'<input name="'+name+'" type="number" inputmode="numeric" min="'+min+'" max="'+max+'" value="'+esc(value)+'">';
const defaults=()=>({race:'shadow',level:1,path:'',spec:'',job:1,over:0,pet:'',petLevel:1,petStage:1,petPlus:0,petTraining:0,
  boss:'',bossRank:1,wing:'',mastery:'',masteryRank:0,gear:{}});

export function modelBuild(G,setup) {
  const race=own(G.races,setup.race)?setup.race:Object.keys(G.races)[0];
  const s=G.fresh('Планировщик',race);
  s.lv=finite(setup.level,1,G.MAX_LEVEL);
  if(s.lv>=G.pathLevel(s)&&own(G.paths,setup.path))s.path=setup.path;
  if(s.lv>=G.specLevel(s)&&G.paths[s.path]?.specs.includes(setup.spec))s.spec=setup.spec;
  s.jlv=finite(setup.job,1,G.jobCap(s));
  s.over=finite(setup.over,0,10);
  for(const [slot,configuration] of Object.entries(setup.gear??{})){
    const {id,rarity,plus,grade}=configuration,g=G.gear[id];
    if(!g||g.slot!==slot||g.lv>s.lv)continue;
    if(id!=='twig'&&!(g.fate?G.grantGear(s,id,()=>.2345,true,{lv:s.lv,boss:true}):G.grantGear(s,id)))continue;
    const item=s.items[id];
    // The planner models the selected base, not an arbitrary random affix roll.
    if(g.fate){delete item.lines;delete item.temper;item.rarity=g.fate.rarity;}
    else item.rarity=finite(rarity,0,G.rarityNames.length-1,item.rarity);
    if(g.dropOnly)item.rarity=Math.max(item.rarity,G.rarityOf(G.blankItem(),g));
    item.plus=id!=='twig'&&enchantSlots.has(slot)?finite(plus,0,20):0;
    item.grade=finite(grade,1,10);
    G.equip(s,id);
  }
  if(own(G.pets,setup.pet)){
    const id=G.grantPet(s,setup.pet);
    const p=s.pets[id];
    const stage=finite(setup.petStage,1,3);
    const lv=finite(setup.petLevel,1,s.lv);
    const first=G.petEvolveLevel(p),second=G.petEvolveLevel({...p,stage:2});
    p.stage=Math.min(stage,lv>=second?3:lv>=first?2:1);
    p.lv=Math.min(lv,G.petStageCap(p));
    p.plus=finite(setup.petPlus,0,5);
    p.training.power=finite(setup.petTraining,0,5);
    G.assignPet(s,id,'active');
  }
  if(own(G.bossCards,setup.boss)){
    s.bossCards.push(setup.boss);
    const rank=finite(setup.bossRank,1,G.BossCollection.thresholds.length);
    s.bossCollection.copies[setup.boss]=G.BossCollection.thresholds[rank-1];
    G.equipBossCard(s,setup.boss);
  }
  const wing=G.Echo.catalog[setup.wing];
  if(wing?.slot==='wing'&&wing.level<=s.lv){
    G.Echo.put(s,{model:wing.id,stored:false,locked:false,effects:[]},'planner');
    const id=Object.keys(s.echo.items)[0];
    G.Echo.equip(s,id);
  }
  if(G.PM.quote(s,setup.mastery)?.eligible){
    s.jp=1e7;
    const study=G.PM.catalog[setup.mastery];
    s.professionMastery[setup.mastery]=finite(setup.masteryRank,0,study.cost.length);
  } else if(G.growthQuote(s,setup.mastery)?.eligible){
    s.jp=1e7;
    const study=G.growthCatalog[setup.mastery];
    const rank=finite(setup.masteryRank,0,study.cost.length);
    for(let i=0;i<rank;i++) if(!G.growthTrain(s,setup.mastery))break;
  }
  return {state:s, stats:{...G.stats(s),hp:G.maxHp(s),mp:G.maxMp(s),interval:G.growthInterval(s),
    petAttack:s.activePet?G.petAttack(s,s.activePet):null,petPower:s.activePet?100*G.petPower(s):null}};
}
export function attachPlanner(G,D,parent) {
  const builds=[defaults(),defaults()];
  let active=0, compare=false;
  parent.innerHTML='<div class="tabs" aria-label="Сборки"><button type="button" data-tab="0">Сборка А</button><button type="button" data-tab="1">Сборка Б</button><button type="button" id="build-compare" aria-pressed="false">Сравнение</button></div>'+
    '<div class="build-layout"><form id="build-form" class="build-panel" aria-label="Параметры сборки"></form><section id="build-output" class="build-panel build-result" aria-live="polite"></section></div>';
  const form=parent.querySelector('form'), output=parent.querySelector('#build-output');
  const openSections=new Set(['Основная экипировка']);
  function draw() {
    for(const detail of form.querySelectorAll('details')){
      const label=detail.firstElementChild.textContent;
      if(detail.open)openSections.add(label);
      else openSections.delete(label);
    }
    const z=builds[active],{state:s}=modelBuild(G,z);
    const race=Object.entries(G.races).map(([id,r])=>[id,r.name]);
    const paths=D.classes.map(p=>[p.id,p.name]);
    const spec=D.classes.find(p=>p.id===s.path)?.specs.map(r=>[r.id,r.name])??[];
    const gear=Object.entries(G.slots).map(([slot,label])=>{
      const g=z.gear[slot]??{}, equip=D.items.filter(x=>x.slot===slot&&x.id!=='twig'&&x.level<=s.lv).sort(byName).map(x=>[x.id,x.name+' · ур. '+x.level]);
      const item=G.gear[g.id],stem='gear-'+slot+'-';
      return '<div class="gear-control">'+field(label,picker(stem+'id',equip,item?.lv<=s.lv?g.id:'',slot==='weapon'?'Посох ученика':'Пустой слот'))+
        (item?.lv<=s.lv&&g.id!=='twig'?'<div class="gear-minors">'+field('Редкость',picker(stem+'rarity',G.rarityNames.map((name,i)=>[i,name]).filter(([i])=>item.fate?i===item.fate.rarity:!item.dropOnly||i>=G.rarityOf(G.blankItem(),item)),g.rarity,null))+
          field('Улучшение',number(stem+'grade',g.grade??1,1,10))+(enchantSlots.has(slot)?field('Заточка',number(stem+'plus',g.plus??0,0,20)):'')+'</div>':'')+'</div>';
    }).join('');
    const pet=s.pets[s.activePet];
    const petFields=pet?field('Уровень питомца',number('petLevel',z.petLevel,1,Math.min(s.lv,G.petStageCap(pet))))+
      field('Стадия питомца',picker('petStage',[1,2,3].map(i=>[i,'Стадия '+i]),pet.stage,null))+
      field('Заточка питомца',number('petPlus',z.petPlus,0,5))+field('Тренировка мощи',number('petTraining',z.petTraining,0,5)):'';
    const masteries=[...Object.entries(G.PM.catalog).filter(([id])=>G.PM.quote(s,id)?.eligible),...Object.entries(G.growthCatalog).filter(([id])=>G.growthQuote(s,id)?.eligible)];
    const activeMastery=masteries.find(([id])=>id===z.mastery)?.[1];
    parent.querySelectorAll('[data-tab]').forEach((el,i)=>el.setAttribute('aria-pressed',String(i===active)));
    parent.querySelector('#build-compare').setAttribute('aria-pressed',String(compare));
    form.innerHTML='<h2>Параметры сборки '+(active?'Б':'А')+'</h2><div class="build-fields">'+
      field('Раса',picker('race',race,z.race,null))+field('Уровень героя',number('level',z.level,1,G.MAX_LEVEL))+
      field('Класс',picker('path',s.lv>=G.pathLevel(s)?paths:[],s.path,s.lv>=G.pathLevel(s)?'Искатель':'С '+G.pathLevel(s)+' уровня'))+
      field('Специализация',picker('spec',s.lv>=G.specLevel(s)?spec:[],s.spec,s.lv>=G.specLevel(s)?'Без специализации':'С '+G.specLevel(s)+' уровня'))+
      field('Уровень профессии',number('job',s.jlv,1,G.jobCap(s)))+field('Перекачка профессии',number('over',s.over,0,10))+'</div>'+
      '<details class="styled" '+(openSections.has('Основная экипировка')?'open':'')+'><summary>Основная экипировка</summary><div class="build-fields gear-fields">'+gear+'</div></details>'+
      '<details class="styled" '+(openSections.has('Питомец и дополнительные бонусы')?'open':'')+'><summary>Питомец и дополнительные бонусы</summary><div class="build-fields">'+
      field('Активный питомец',picker('pet',D.pets.slice().sort(byName).map(p=>[p.id,p.name]),z.pet,'Без питомца'))+petFields+
      field('Крылья',picker('wing',D.items.filter(i=>i.slot==='wing'&&i.level<=s.lv).sort(byName).map(i=>[i.id,i.name]),z.wing,'Без крыльев'))+
      field('Активная карта босса',picker('boss',D.bossCards.slice().sort(byName).map(c=>[c.id,c.name]),z.boss,'Без карты'))+
      (z.boss?field('Ранг карты',number('bossRank',z.bossRank,1,G.BossCollection.thresholds.length)):'')+
      field('Пассивное мастерство',picker('mastery',masteries.map(([id,m])=>[id,m.name]),z.mastery,'Без мастерства'))+
      (activeMastery?field('Ранг мастерства',number('masteryRank',z.masteryRank,0,activeMastery.cost.length)):'')+'</div></details>'+
      '<aside>Ограничения по уровню учтены. Требования предыдущей профессии считаются выполненными.</aside>';
    output.innerHTML='<h2>'+(compare?'Сравнение сборок':'Итоговые характеристики')+'</h2>'+displayResults()+
      '<p class="build-help">Формулы '+esc(D.version)+'. Характеристики вне боя; атака питомца до защиты цели.</p><button class="button subdued" id="copy-build" type="button">Скопировать в сборку '+(active?'А':'Б')+'</button><p class="build-help" id="build-feedback" role="status"></p>';
  }
  function displayResults(){
    const a=modelBuild(G,builds[compare?0:active]).stats,b=compare?modelBuild(G,builds[1]).stats:null;
    return '<table id="build-stats"><thead><tr><th scope="col">Характеристика</th><th scope="col">'+(compare?'А':'Значение')+'</th>'+
      (compare?'<th scope="col">Б</th><th scope="col">Б − А</th>':'')+'</tr></thead><tbody>'+resultKeys.map(k=>{
      const label={petAttack:'Базовая атака питомца',petPower:'Коэффициент питомца'}[k]||stat(k);
      const delta=b&&a[k]!=null&&b[k]!=null?b[k]-a[k]:null;
      return '<tr data-stat="'+k+'"><th scope="row">'+label+'</th><td>'+format(k,a[k])+'</td>'+
        (compare?'<td>'+format(k,b[k])+'</td><td class="'+(delta>0?'positive':delta<0?'negative':'')+'">'+(delta>0?'+':'')+format(k,delta)+'</td>':'')+'</tr>';
    }).join('')+'</tbody></table>';
  }
  form.addEventListener('submit',e=>e.preventDefault());
  form.addEventListener('change',event=>{
    const f=event.target,z=builds[active],value=f.type==='number'?finite(f.value,Number(f.min),Number(f.max)):f.value;
    if(f.name.startsWith('gear-')){
      const [,slot,key]=f.name.split('-');
      if(key==='id'){
        const g=G.gear[value];
        z.gear[slot]={id:value,rarity:g?G.rarityOf(G.blankItem(),g):0,plus:0,grade:1};
      }else z.gear[slot][key]=Number(value);
    }else{
      z[f.name]=value;
      if(f.name==='path'){z.spec='';z.job=1;z.mastery='';}
      if(f.name==='spec'){z.job=1;z.mastery='';}
      if(f.name==='mastery')z.masteryRank=value?1:0;
      if(f.name==='pet'){z.petLevel=z.level;z.petStage=z.level>=100?3:z.level>=50?2:1;}
      if(f.name==='level'){
        if(value<D.classLevel)z.path='';
        if(value<D.specLevel)z.spec='';
        for(const [slot,g] of Object.entries(z.gear))if(G.gear[g.id]?.lv>value)delete z.gear[slot];
        if(G.Echo.catalog[z.wing]?.level>value)z.wing='';
        z.petLevel=Math.min(z.petLevel,value);
      }
    }
    const focus=f.name;
    draw();
    form.elements.namedItem(focus)?.focus({preventScroll:true});
  });
  parent.addEventListener('click',event=>{
    const el=event.target.closest('button');
    if(!el)return;
    if(el.matches('[data-tab]')){active=Number(el.dataset.tab);draw();}
    if(el.id==='build-compare'){compare=!compare;draw();}
    if(el.id==='copy-build'){
      builds[1-active]=JSON.parse(JSON.stringify(builds[active]));
      compare=true;draw();
      output.querySelector('#build-feedback').textContent='Сборка скопирована.';
      output.querySelector('#copy-build').focus({preventScroll:true});
    }
  });
  draw();
}
