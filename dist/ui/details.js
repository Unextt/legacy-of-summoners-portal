import { esc, num, pct, chance, stat, statRows, rows, para, block, list, related, link, image, statValue } from './shared.js';

export function chestOdds(D,e,level,kind=e.boss?'boss':e.dungeonOnly?'dungeon':'normal') {
  const rate=e.lv>=8&&Math.abs(level-e.lv)<=14?D.chestRules.loot[kind].chest:0;
  const [ancient,enchanted]=D.chestRules.quality[kind];
  const a=e.lv>=85?ancient/100:0,m=e.lv>=25?enchanted/100:0;
  return {lost:rate*(1-a-m),magic:rate*m,ancient:rate*a};
}

const roles={
  mage:['Навыки наносят магический урон. У профессии увеличен запас маны.','Подготовка ряда заклинаний занимает время.','Следите за запасом маны и используйте контроль либо лечение по ситуации.'],
  warrior:['У профессии повышены атака и защита. Есть физический удар без подготовки.','Защитные специализации и специализации урона решают разные задачи.','Сопоставляйте броню и здоровье с атаками противника. В ветках физического урона полезно проверять точность.'],
  summoner:['Профессия усиливает питомца и открывает связанные с ним умения.','Часть умений требует активного питомца.','Развивайте спутника вместе с героем и сопоставляйте атакующего питомца с лечебным или защитным.']
};
const skillList = skills => skills.length?list(skills.map(s=>s.name+' · '+s.desc+(s.unlock?' · ур. '+s.unlock:'')+(Number.isFinite(s.mp)?' · '+s.mp+' маны':'')+(Number.isFinite(s.cd)?' · перезарядка '+num(s.cd)+' с':''))):'';
const passiveList = rowsData => list(rowsData.map(a=>a.name+' · '+stat(a.stat)+' · ур. '+a.lv+(a.job?', профессия '+a.job:'')+(a.per?' · '+num(a.per)+' за ранг':'')));
function whereItems(D,x) {
  if(x.source)return para(x.source);
  if(x.slot==='wing')return related(D.chests.map(c=>link('chests',c.name,c.id)));
  if(x.slot==='relic')return para('Случайная добыча в охоте, подземельях, редких встречах и разломах при выполнении условий уровня.');
  if(x.dropOnly){
    const special={relic:['dragon','Дракон пепла'],eternal_relic:['eternalTrialBoss','Босс Испытания вечности']};
    if(special[x.id])return related([link('bestiary',special[x.id][1],special[x.id][0])]);
    if(x.id==='rift_watch_belt')return para('Разломы Вечности.');
  }
  if(x.buy&&typeof x.buy==='object')return para('Торговец · '+num(x.buy.value)+' '+x.buy.currency+(x.market?' · есть на аукционе.':'.'));
  if(Number.isFinite(x.buy)&&x.buy>0){
    return para('Торговец · '+num(x.buy)+' золота.')+related((x.drops??[]).map(id=>link('bestiary',D.enemies.find(e=>e.id===id).name,id)));
  }
  if(x.id==='twig')return para('Стартовая экипировка.');
  if(x.slot==='stone')return para('Боевые награды, торговля или обмен в кузнице. Доступный способ зависит от качества камня.');
  return '';
}
export function details(D,section,x) {
  let summary='',body='';
  if(section==='pets'){
    summary=rows([['Роль',x.role],['Редкость',x.rarity],['Базовая атака вида',num(x.atk)],['Интервал атаки',num(x.rules.interval)+' с'],['Единство',stat(x.unity)]]);
    body=block('Способность',para(x.skill?.name??x.rules.skill)+rows([['Авто',x.skill?.auto],['Перезарядка авто',x.skill?.autoCd+' с'],['Вручную',x.skill?.manual],['Перезарядка вручную',x.skill?.manualCd+' с']]))+
      block('Эволюция','<div class="stage-grid">'+x.stages.map(s=>'<div>'+image(s.image)+'<b>Стадия '+s.stage+'</b><small>Предел '+s.cap+' ур.'+(s.evolveAt?' · эволюция с '+s.evolveAt+' ур.':'')+'</small></div>').join('')+'</div>')+
      block('Получение',rows([['Шанс пустой карты после победы',chance(x.drop)],['Базовое приручение',chance(x.chance)],['Купить пустую карту',x.shop===null?'Через добычу':num(x.shop)+' золота'],['Аукцион',x.market?'Есть в каталоге':null]])+
      related(x.sources.map(e=>link('bestiary',e.name+' · '+e.region,e.id))));
  }
  if(section==='items'){
    summary=rows([['Категория',x.category],['Редкость модели',x.rarity],['Требуемый уровень',x.level],['Ранг',x.rank],['Именное свойство',x.description]]);
    body=block(x.statsAt?'Бонусы на '+x.statsAt+' уровне':x.statsAtRank?'Бонусы на предмете '+x.statsAtRank+' ранга':'Базовые характеристики',statRows(x.stats))+
      block('Особые эффекты',statRows(x.effects)+(x.fixed?para(x.fixed.name+' · '+pct(x.fixed.value))+para(x.fixed.desc):''))+
      block('Получение',whereItems(D,x))+(x.set?block('Комплект',related([link('sets',D.sets.find(s=>s.id===x.set)?.name??'Открыть комплект',x.set)])):'');
    if(D.slots[x.slot])body+=block('Экземпляры экипировки',para('Случайная редкость, свойства, камни и заточка меняют показатели конкретного экземпляра.'));
    if(x.slot==='relic')body+=block('Свойства экземпляра',para('Показан закреплённый эффект модели. Дополнительные свойства определяются при выпадении.'));
  }
  if(section==='sets'){
    summary=rows([['Требуемый уровень',x.lv]]);
    body=block('Пороги комплекта',rows(x.tiers.map(t=>[t.count+' предмета',stat(t.stat)+' +'+statValue(t.stat,t.value)])))+
      block('Предметы',related(D.items.filter(i=>i.set===x.id).map(i=>link('items',i.name,i.id))));
  }
  if(section==='bestiary'){
    if(x.category==='Редкие встречи'){
      summary=rows([['Требуемый уровень',x.level],['Вес выбора среди доступных встреч',x.weight],['Награда за встречу',x.reward]]);
      body=block('Условия боя',rows([['Запас здоровья',num(x.hp)+'× от исходной цели'],['Атака',num(x.atk)+'× от исходной цели'],['Волн',x.waves],['Время до побега',x.escape?x.escape+' с':null],['Тяжёлые атаки',x.heavy?'Да':null]])+para('Редкая встреча выбирается среди доступных по уровню. Параметры зависят от исходной цели охоты.'));
    }else{
      summary=rows([['Уровень',x.lv],['Область',x.region],['Тип',x.category]])+statRows(x.stats);
      body=block('Способности',para(x.base?'Редкая версия исходного противника. Ищите случайную встречу после побед в обычной охоте.':x.boss?'Тяжёлая магическая атака с подготовкой. Её можно прервать подходящим навыком.':x.id==='shade'?'Обычные удары Теневой феи наносят магический урон.':'Обычные атаки с указанным интервалом.'))+
        block('Базовая добыча',rows([['Опыт, очки профессии, золото',[x.xp,x.jp,x.gold].map(num).join(' / ')],['Экипировка',x.boss?'100 %':chance(D.dropRates.gear)],['Куб атаки',x.boss?'100 %':chance(D.dropRates.cubes)],
          ['Куб защиты',chance(D.dropRates.armorCubes)],['Зелье лечения',chance(x.loot.potion)],['Куб навыков / карта навыка',chance(D.dropRates.skillCubes)+' / '+chance(D.dropRates.skillCard)],['Обычный камень душ',chance(D.dropRates.stone)],['Карта питомца',x.pet?chance(x.loot.card):null],['Карта босса',x.boss?chance(x.loot.bossCard):null]])+
          para('Базовые значения до бонусов и поправки на уровень.'))+
        block('Где встретить',related([link('world',x.region,'region-'+x.zone),...x.dungeons.map(d=>link('dungeons',d.name,d.id)),...(x.pet?[link('pets','Связанный питомец',x.pet)]:[]),...(x.base?[link('bestiary','Обычная версия',x.base)]:[]),...(x.boss?[link('boss-cards','Карта босса',x.id)]:[])]));
      if(x.lv>=8){
        const base=chestOdds(D,x,x.lv,x.base?'elite':undefined);
        const elite=!x.base&&!x.boss&&!x.dungeonOnly?chestOdds(D,x,x.lv,'elite'):null;
        body+=block('Сундуки за победу',rows(D.chests.map(c=>[c.name,chance(base[c.id])+(elite?' · элита '+chance(elite[c.id]):'')]))+para('Базовые вероятности, если разница уровней героя и врага не превышает 14.'));
      }
    }
  }
  if(section==='boss-cards'){
    summary=rows([['Противник',x.boss],['Область',x.region],['Шанс выпадения',chance(x.chance)],['Гарантия',x.pity+' побед без карты'],['Постоянный бонус',stat(x.passive.stat)+' +'+pct(x.passive.pct)],['Бонус активной карты',stat(x.stat)+' +'+num(x.value)]]);
    body=block('Активная способность',para(x.ability)+para(x.abilityText))+
      block('Ранги',rows(D.bossRanks.thresholds.map((n,i)=>['Ранг '+(i+1),n+' дубликатов · '+stat(x.passive.stat)+' +'+pct(x.passive.pct*D.bossRanks.scales[i])])))+
      block('Коллекционные комплекты',list(x.sets))+block('Противник',related([link('bestiary',x.boss,x.id)]));
  }
  if(section==='world'){
    summary=rows([['Рекомендуемый уровень',x.level],['Город',x.city.name],['Персонаж города',x.city.npc],['Условие открытия',x.condition?'Победить: '+x.condition:null]])+para(x.desc);
    body=block('Поселение',para(x.city.desc))+
      block('Охота',related(x.enemies.map(id=>link('bestiary',D.enemies.find(e=>e.id===id).name,id))))+
      block('Подземелья',related(x.dungeons.map(id=>link('dungeons',D.dungeons.find(e=>e.id===id).name,id))))+
      block('Задания',list(x.quests.map(q=>q.name+' · '+q.desc)));
  }
  if(section==='dungeons'){
    summary=rows([['Рекомендуемый уровень',x.level],['Область',x.region],['Условие входа',x.condition?'Пройти и получить ключ: '+x.condition:null],['Комнат',x.rooms.length]]);
    body=block('Противники по порядку',related(x.rooms.map((id,i)=>link('bestiary',x.enemyNames[i],id))));
  }
  if(section==='rifts'){
    summary=rows([['Рекомендуемый уровень',x.level],['Тема области',x.region.join(', ')]]);
    body=block('Противники',related([...x.mobs,...x.bosses].map(id=>link('bestiary',D.enemies.find(e=>e.id===id).name,id))))+
      block('Вход и маршрут',para('Режим открывается с '+D.riftUnlock+' уровня. Комнаты, выбор наград и модификаторы зависят от конкретного камня разлома.'));
  }
  if(section==='chests'){
    summary=para('Содержит одно крыло. Вероятности качества указаны до гарантии.');
    body=block('Редкость крыла',rows(x.weights.map((n,i)=>[D.chestRules.rarity[i],pct(n)])))+
      block('Гарантия',para('Если серия не принесла качества «'+D.chestRules.rarity[x.minimum]+'» или выше, '+x.pity+'-е открытие в серии даст такое качество или выше.'))+
      block('Получение',list([
        ...Object.values(D.chestRules.meetings).filter(m=>m.bonus===x.id).map(m=>m.name+' · гарантированная награда за победу во встрече'),
        ...(x.id==='magic'?['Обмен 24 пыли небес за зачарованный сундук.']:[]),
        'Шанс за победу зависит от типа боя и уровня цели. Смотрите калькулятор вероятности в этом разделе.'
      ]));
  }
  if(section==='parcels'){
    summary=rows([['Город',x.city],['Область',x.region]]);
    body=block('Награды',list(x.lines))+block('Получение',para('Городские задания и награды за развитие репутации. Выполнение конкретного поручения проверяйте в городе.'));
  }
  if(section==='classes'){
    const race=D.races.find(r=>r.id===x.id),path=D.classes.find(p=>p.id===x.id||p.specs.some(s=>s.id===x.id));
    const spec=path?.id!==x.id&&!race;
    summary=para(x.desc)+(path?rows([['Класс',path.name],['Порог героя',spec?D.specLevel:D.classLevel],['Порог профессии',spec?D.specJob:D.classJob]]):'');
    body=block('Активные навыки',skillList(race?.skills??D.skills.filter(s=>spec?s.spec===x.id||s.path===path.id:s.path===x.id)))+
      block('Пассивные навыки профессии',passiveList(D.passives.filter(a=>a.path===x.id||a.spec===x.id)))+
      block('Мастерство',passiveList(D.growth.filter(a=>a.owner===x.id)))+
      (path?block('Стиль игры и развитие',rows([['Сильные стороны',roles[path.id]?.[0]],['Особенности',roles[path.id]?.[1]],['Рекомендация',roles[path.id]?.[2]]])):'');
  }
  if(section==='skills'){
    summary=para(x.desc)+rows([['Уровень',x.unlock],['Профессия',x.job],['Мана',x.mp],['Подготовка',num(x.cast)+' с'],['Перезарядка',num(x.cd)+' с']]);
  }
  return '<div class="detail-profile">'+(image(x.image,x.name)||'<div aria-hidden="true"></div>')+'<div>'+summary+'</div></div>'+body;
}

export function comparison(section,objects) {
  const labels=section==='pets'?[
    ['Редкость',x=>x.rarity],['Роль',x=>x.role],['Базовая атака',x=>num(x.atk)],
    ['Интервал обычных ударов',x=>num(x.rules?.interval)+' с'],['Единство',x=>stat(x.unity)],
    ['Навык',x=>x.skill?.name],['Перезарядка авто / вручную',x=>x.skill?x.skill.autoCd+' / '+x.skill.manualCd+' с':null],
    ['Автоэффект',x=>x.skill?.auto],['Ручной эффект',x=>x.skill?.manual],['Шанс пустой карты',x=>chance(x.drop)],['Базовое приручение',x=>chance(x.chance)]
  ]:[
    ['Раздел',x=>x.category],['Редкость',x=>x.rarity],['Уровень',x=>x.level],['Ранг',x=>x.rank],
    ...Array.from(new Set(objects.flatMap(x=>Object.keys(x.stats??{})))).map(key=>[stat(key),x=>Number.isFinite(x.stats?.[key])?statValue(key,x.stats[key]):null]),
    ['Особый эффект',x=>x.fixed?.name??x.description],['Уровень расчёта крыльев',x=>x.statsAt],['Ранг предмета для камня',x=>x.statsAtRank]
  ];
  return labels.map(([label,read])=>[label,...objects.map(read)]).filter(row=>row.slice(1).some(value=>value!==null&&value!==undefined));
}
