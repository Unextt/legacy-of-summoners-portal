import { esc, num, chance, pct, stat, date, clock, clean, byName, image, option, href, link, related, compareTable, repoCommit, setSnapshotRevision, snapshotAsset } from './shared.js';
import { chestOdds, details, comparison } from './details.js';
import { guides } from './guide.js';

const GAME_LAUNCHER='https://unextt.github.io/legacy-of-summoners/';
const main=document.querySelector('main');
const searchDialog=document.querySelector('#search-dialog');
const detailDialog=document.querySelector('#detail-dialog');
const nav=document.querySelector('#header-nav');
const menu=document.querySelector('#menu-toggle');
const short={
  codex:'Энциклопедия',classes:'Классы и навыки',skills:'Активные навыки',pets:'Питомцы',items:'Предметы',sets:'Комплекты экипировки',
  bestiary:'Бестиарий','boss-cards':'Карты боссов',world:'Мир игры',dungeons:'Подземелья',rifts:'Разломы Вечности',
  chests:'Сундуки и сокровища',parcels:'Городские награды',news:'Новости и обновления',guide:'Руководство игрока',build:'Калькулятор персонажа'
};
const descriptions={
  codex:'Классы, питомцы, экипировка и противники опубликованной версии игры.',
  classes:'Расы, профессии, специализации и требования из игры.',
  skills:'Активные умения героя с требованиями, затратами маны и временем перезарядки.',
  pets:'Найдите спутника, изучите его способности и сравните с другими питомцами.',
  items:'Оружие, броня, аксессуары, крылья, реликвии и ресурсы.',
  sets:'Состав комплектов и бонусы за экипированные части.',
  bestiary:'Здоровье, атака, особенности и возможная добыча существ Эпохи.',
  'boss-cards':'Пассивные бонусы, активные способности и коллекционные наборы.',
  world:'Путь от Леса пробуждения к Вечному престолу. Откройте область, чтобы узнать о городе, противниках и подземельях.',
  dungeons:'Уровни входа, необходимые ключи и противники каждой комнаты.',
  rifts:'Темы маршрутов и обитатели повторяемых испытаний.',
  chests:'Условия получения, вероятности наград и гарантии открытия.',
  parcels:'Городские наборы, сокровищницы и содержимое наград по регионам.',
  news:'Последний патч и архив опубликованных обновлений.',
  guide:'Начало игры, развитие героя, торговля и подготовка к испытаниям.',
  build:'Выберите параметры двух героев и сравните их характеристики по игровым формулам.'
};
const sideSections=['classes','pets','items','sets','bestiary','boss-cards','world','dungeons','rifts','chests','parcels'];
const artCards=new Set(['pets','boss-cards']);
const places=new Set(['world','dungeons','rifts']);
const comparable=new Set(['pets','items']);
const filters=new Map();
const selections={pets:[],items:[]};
let db, catalogs, guideData, index, activePage='', localDetail='', generation=0;
const pageSize=20;

function routes() {
  const raw=location.hash.slice(1).replace(/^\//,'').split('/');
  try{return [decodeURIComponent(raw[0]??''),decodeURIComponent(raw[1]??'')];}
  catch{return ['',''];}
}
function setMenu(open){nav.dataset.open=String(open);menu.setAttribute('aria-expanded',String(open));}
menu.addEventListener('click',()=>setMenu(menu.getAttribute('aria-expanded')!=='true'));
document.addEventListener('keydown',event=>{if(event.key==='Escape')setMenu(false);});
document.querySelector('#open-search').addEventListener('click',()=>{
  if(!db)return;
  searchDialog.showModal();
  const input=document.querySelector('#global-query');
  input.focus();input.select();search();
});
for(const dialog of [detailDialog,searchDialog]){
  dialog.addEventListener('click',event=>{if(event.target===dialog)dialog.close();});
}
detailDialog.addEventListener('close',()=>{
  if(!localDetail||detailDialog.open)return;
  const [section,id]=routes();
  if(id&&section===localDetail)history.replaceState(null,'',href(section));
  localDetail='';
});
document.addEventListener('click',event=>{
  const close=event.target.closest('[data-close]');
  if(close)document.getElementById(close.dataset.close).close();
  if(event.target.closest('a[href^="#/"]')){
    setMenu(false);
    if(searchDialog.open)searchDialog.close();
    if(detailDialog.open){localDetail='';detailDialog.close();}
  }
});
document.querySelector('#global-query').addEventListener('input',search);
function intro(section,parent){
  return '<header class="intro"><div class="shell"><div class="crumb">'+link('','Главная')+'<span aria-hidden="true">/</span>'+
    (parent?link(parent,short[parent])+'<span aria-hidden="true">/</span>':'')+'<span>'+short[section]+'</span></div><h1>'+short[section]+'</h1>'+
    '<p>'+descriptions[section]+'</p></div></header>';
}
const sidebar=section=>'<nav class="side-nav" aria-label="Разделы энциклопедии">'+sideSections.map(key=>
  '<a href="'+href(key)+'"'+(section===key||section==='skills'&&key==='classes'?' aria-current="page"':'')+'>'+short[key]+'</a>').join('')+'</nav>';
const body=(section,content)=>'<div class="shell catalog-layout">'+sidebar(section)+'<div class="catalog-content">'+content+'</div></div>';
const title=(name,kicker='',text='')=>'<div>'+(kicker?'<span class="eyebrow">'+esc(kicker)+'</span>':'')+'<h2>'+esc(name)+'</h2>'+(text?'<p>'+esc(text)+'</p>':'')+'</div>';
function feature(section,titleText,description,art,tag='',portrait=false) {
  return '<a class="feature'+(portrait?' portrait':'')+'" href="'+href(section)+'">'+image(art)+(tag?'<span class="feature-tag">'+esc(tag)+'</span>':'')+
    '<h3>'+esc(titleText)+'</h3><p>'+esc(description)+'</p></a>';
}
function home(){
  const D=db, wyrm=D.pets.find(x=>x.id==='wyrm')??D.pets.at(-1), summoner=D.classes.find(x=>x.id==='summoner')??D.classes[0];
  return '<section class="hero"><div class="shell hero-inner"><div class="hero-copy"><span class="kicker">Одиночная фэнтези-RPG</span>'+
    '<h1>Наследие<br><em>призывателей</em></h1><p>За стенами городов Эпохи скрываются древние силы. Выберите свой путь, приручите спутника и отправляйтесь за добычей в земли, где ещё помнят имена титанов.</p>'+
    '<div class="hero-actions"><a class="button gold" data-game-launch href="'+esc(GAME_LAUNCHER)+'" target="_blank" rel="noopener">Играть бесплатно</a><a class="button subdued" href="#/codex">Открыть энциклопедию</a></div>'+
    '<small class="hero-platform">В лаунчере дождитесь проверки обновлений. Если предложено закрыть окна игры, откройте лаунчер снова. · <a class="plain-link" href="'+esc(D.installUrl)+'" target="_blank" rel="noopener">Установить для игры офлайн</a></small></div><span class="scene-caption">'+esc(D.zones[2].city.name)+'</span></div></section>'+
    '<a class="release-strip" href="#/news"><div class="shell"><span class="release-version">'+esc(D.version)+'</span><strong class="release-title">'+esc(D.subtitle)+'</strong><span class="release-more">Последнее обновление</span></div></a>'+
    '<section class="section"><div class="shell"><header class="section-head">'+title('Выберите свой путь','Мир Эпохи')+'<a class="button subdued" href="#/codex">Энциклопедия</a></header><div class="feature-grid">'+
    feature('classes','Классы и навыки',num(D.classes.length)+' профессии · '+num(D.classes.flatMap(p=>p.specs).length)+' специализаций',summoner.image,'Герой',true)+
    feature('pets','Книга питомцев',num(D.pets.length)+' видов, три стадии эволюции, боевые способности',wyrm.stages[2].image,'Спутники',true)+
    feature('world','Мир и подземелья',num(D.zones.length)+' областей · '+num(D.dungeons.length)+' подземелий',D.mainArt.horizon,'Путешествие')+'</div></div></section>'+
    '<section class="section"><div class="shell"><div class="split"><div><span class="eyebrow">Добыча и испытания</span><h2>Разломы Вечности</h2><p>Испытайте сборку в разломах. Изучите уровни входа и противников, прежде чем выбрать маршрут.</p><a class="button subdued" href="#/rifts">Открыть разломы</a></div>'+
    image(D.mainArt.horizon,'Цитадель Вечного престола')+'</div></div></section>'+
    '<section class="section"><div class="shell"><header class="section-head">'+title('Игровые скриншоты')+'</header><div class="gallery">'+
    D.screens.map((s,i)=>'<button type="button" data-screen="'+i+'">'+image(s.image,s.name)+'<span>'+esc(s.name)+'</span></button>').join('')+
    '</div>'+(D.screens.length?'<p class="gallery-note">Интерфейс опубликованной '+esc(D.version)+'.</p>':'')+'</div></section>';
}
function codex(){
  const D=db;
  const entries=[
    ['classes','Профессии, специализации и навыки',D.classes[0].image,true],
    ['pets','Питомцы и пути приручения',D.pets.at(-1).stages[2].image,true],
    ['items','Экипировка, крылья и реликвии',D.items.find(i=>i.id==='w5-7')?.image,true],
    ['bestiary','Здоровье, атаки и добыча',D.enemies.find(e=>e.id==='dragon')?.image,true],
    ['boss-cards','Коллекция боссов и наборы',D.bossCards.at(-1).image,true],
    ['world','Карта мира и поселения',D.mainArt.evening,false],
    ['chests','Содержимое и вероятности',D.chests.at(-1).image,true],
    ['build','Две сборки в одном расчёте',D.classes.at(-1).image,true],
    ['guide','От первой охоты до разломов',D.mainArt.horizon,false]
  ];
  return intro('codex')+'<div class="shell section"><div class="feature-grid">'+entries.map(([key,text,art,portrait])=>feature(key,short[key],text,art,'',portrait)).join('')+'</div></div>';
}
const tierColor={'Обычный':'#cec0ac','Необычный':'#9ed0a0','Редкий':'#9ac7f3','Эпический':'#d6aaf8','Исключительный':'#d6aaf8','Легендарный':'#ecc482','Мифический':'#f3a29b'};
function entry(section,x) {
  const caption = section==='classes'&&x.job?'JLv '+x.job:x.rarity??x.category??x.region??(section==='boss-cards'?x.boss:x.city?.name??x.summary??x.desc);
  const lvl=x.level??x.lv??x.unlock;
  const captionText=[caption,lvl?'ур. '+lvl:null].filter(Boolean).join(' · ');
  const emblem=x.emblem?'<span class="profession-emblem">'+image(x.emblem)+'</span>':'';
  const fallback=x.ability?'К':section==='parcels'?'Н':'◇';
  return '<article class="entry"><button type="button" class="entry-open" data-entry="'+esc(section)+':'+esc(x.id)+'">'+
    '<div class="entry-art">'+(image(x.image)||'<span class="type-fallback" aria-hidden="true">'+fallback+'</span>')+emblem+'</div>'+
    '<div class="entry-text"><strong>'+esc(x.name)+'</strong>'+(captionText?'<small class="rarity"'+(tierColor[x.rarity]?' style="--rarity:'+tierColor[x.rarity]+'"':'')+'>'+esc(captionText)+'</small>':'')+'</div></button>'+
    (comparable.has(section)?'<button type="button" class="compare-pick" data-pick="'+esc(x.id)+'" aria-label="Сравнить '+esc(x.name)+'" aria-pressed="'+selections[section].includes(x.id)+'">'+(selections[section].includes(x.id)?'В сравнении':'Добавить к сравнению')+'</button>':'')+'</article>';
}
const routeTabs=(section,sections)=>'<nav class="tabs" aria-label="Связанные разделы">'+sections.map(k=>
  '<a class="'+(k===section?'active':'')+'" href="'+href(k)+'">'+short[k]+'</a>').join('')+'</nav>';
function worldMap(){
  return '<div class="world-map" aria-label="Области по порядку открытия">'+db.zones.map(z=>
    '<a href="'+href('world',z.id)+'">'+image(z.thumb)+'<strong>'+esc(z.name)+'</strong><span>Ур. '+z.level+'</span></a>').join('')+'</div>';
}
function classes(){
  const D=db;
  return intro('classes','codex')+body('classes',
    routeTabs('classes',['classes','skills'])+D.classes.map(p=>'<section class="class-panel"><header><div class="profession-preview">'+image(p.image,p.name)+
      '<span class="profession-emblem">'+image(p.emblem)+'</span></div><div><h2>'+esc(p.name)+'</h2><p>'+esc(p.desc)+'</p>'+
      '<p class="profession-requirement">Ур. '+p.level+' · JLv '+p.job+'</p><button class="button subdued" type="button" data-entry="classes:'+esc(p.id)+'">Навыки класса</button></div></header>'+
      '<div class="catalog-grid">'+p.specs.map(r=>entry('classes',r)).join('')+'</div></section>').join('')+
    '<div class="class-panel race-panel"><h2>Расы</h2><div class="deck">'+D.races.map(r=>entry('classes',r)).join('')+'</div></div>');
}
function filterValues(data,field){
  return [...new Set(data.map(x=>x[field]).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'ru'));
}
function filterState(section){
  if(!filters.has(section))filters.set(section,{query:'',sort:'default',category:'',rarity:'',page:0});
  return filters.get(section);
}
function catalog(section){
  const values=catalogs[section],q=filterState(section);
  const cat=filterValues(values,section==='boss-cards'?'region':section==='parcels'?'city':section==='pets'?'role':'category');
  const rarity=filterValues(values,'rarity');
  const tabs=places.has(section)?routeTabs(section,['world','dungeons','rifts']):
    ['items','sets'].includes(section)?routeTabs(section,['items','sets']):
    ['chests','parcels'].includes(section)?routeTabs(section,['chests','parcels']):
    section==='skills'?routeTabs(section,['classes','skills']):'';
  const world=section==='world'?worldMap():'';
  const bossSets=section==='boss-cards'?'<div class="catalog-block"><h2>Коллекционные комплекты</h2><div class="guide-list">'+db.bossSets.map(s=>
    '<details class="guide-card"><summary>'+esc(s.name)+' · '+esc(stat(s.stat))+' +'+pct(s.pct)+'</summary>'+related(s.ids.map(id=>link(section,db.bossCards.find(c=>c.id===id).name,id)))+'</details>').join('')+'</div></div>':'';
  return intro(section,section==='world'?'':'codex')+body(section,tabs+world+
    '<div id="catalog-tools" class="catalog-tools">'+
    '<label>Поиск в разделе<input type="search" name="query" placeholder="Введите название" value="'+esc(q.query)+'"></label>'+
    (cat.length>1?'<label>'+(section==='pets'?'Роль':section==='boss-cards'?'Область':section==='parcels'?'Город':'Категория')+
      '<select name="category">'+option('','Все',q.category)+cat.map(x=>option(x,x,q.category)).join('')+'</select></label>':'')+
    (rarity.length>1?'<label>Редкость<select name="rarity">'+option('','Любая',q.rarity)+rarity.map(x=>option(x,x,q.rarity)).join('')+'</select></label>':'')+
    '<label>Сортировка<select name="sort">'+[['default','По умолчанию'],['name','По названию'],['level','По уровню'],['descending','Уровень по убыванию']].map(([key,name])=>option(key,name,q.sort)).join('')+'</select></label></div>'+
    '<div id="catalog-result"></div>'+bossSets+(section==='chests'?chestCalculator():''));
}
function drawCatalog(section,restoreId){
  const host=main.querySelector('#catalog-result');
  if(!host)return;
  const q=filterState(section), categoryKey=section==='boss-cards'?'region':section==='parcels'?'city':section==='pets'?'role':'category';
  let values=catalogs[section].filter(x=>(!q.query||clean(searchText(x)).includes(clean(q.query)))&&
    (!q.category||x[categoryKey]===q.category)&&(!q.rarity||x.rarity===q.rarity));
  if(q.sort==='name')values.sort(byName);
  const level=x=>x.level??x.lv??x.unlock??0;
  if(q.sort==='level')values.sort((a,b)=>level(a)-level(b)||byName(a,b));
  if(q.sort==='descending')values.sort((a,b)=>level(b)-level(a)||byName(a,b));
  const pages=Math.max(1,Math.ceil(values.length/pageSize));
  q.page=Math.max(0,Math.min(pages-1,q.page));
  const pick=selections[section]?.map(id=>catalogs[section].find(x=>x.id===id))??[];
  host.innerHTML='<div class="catalog-meta" role="status">Найдено: '+values.length+'</div>'+
    (pick.length?'<div class="compare-bar"><p>'+pick.map(x=>esc(x.name)).join(' · ')+'</p><div class="compare-actions"><button type="button" class="button subdued" data-compare '+(pick.length<2?'disabled':'')+'>Сравнить</button><button type="button" class="button subdued" data-clear>Очистить</button></div></div>':'')+
    (values.length?'<div class="catalog-grid '+(artCards.has(section)?'cards':places.has(section)?'places':'')+'">'+
      values.slice(q.page*pageSize,(q.page+1)*pageSize).map(x=>entry(section,x)).join('')+'</div>':'<p class="message">По этим условиям ничего не найдено.</p>')+
    (pages>1?'<div class="pager"><button class="button subdued" type="button" data-page="-1" '+(q.page===0?'disabled':'')+'>Назад</button><span>'+ (q.page+1)+' / '+pages+'</span><button class="button subdued" type="button" data-page="1" '+(q.page===pages-1?'disabled':'')+'>Далее</button></div>':'');
  if(restoreId)Array.from(host.querySelectorAll('[data-pick]')).find(el=>el.dataset.pick===restoreId)?.focus({preventScroll:true});
}
function chestCalculator(){
  const D=db, e=D.enemies.find(e=>e.lv>=8&&!e.boss);
  return '<div class="catalog-block chest-table"><h2>Шанс получить сундук за победу</h2><p>Базовые шансы для выбранной цели и уровня героя. Редкие встречи могут давать дополнительную награду.</p>'+
    '<div id="chest-controls" class="chest-fields"><label class="chest-field">Противник<select id="chest-enemy">'+D.enemies.filter(x=>x.lv&&!x.base).map(x=>option(x.id,x.name+' · ур. '+x.lv,e.id)).join('')+
    '</select></label><label class="chest-field">Уровень героя<input id="chest-level" type="number" inputmode="numeric" min="1" max="'+D.maxLevel+'" value="'+e.lv+'"></label></div><div id="chest-output" aria-live="polite"></div></div>';
}
function drawChest(){
  const D=db, target=main.querySelector('#chest-output');
  if(!target)return;
  const e=D.enemies.find(x=>x.id===main.querySelector('#chest-enemy').value);
  const level=Number(main.querySelector('#chest-level').value);
  if(!Number.isInteger(level)||level<1||level>D.maxLevel){target.textContent='Укажите уровень от 1 до '+D.maxLevel+'.';return;}
  const values=chestOdds(D,e,level),elite=!e.boss&&!e.dungeonOnly?chestOdds(D,e,level,'elite'):null;
  target.innerHTML=compareTable(elite?['Обычный','Элитный']:['Шанс'],D.chests.map(c=>[c.name,chance(values[c.id]),...(elite?[chance(elite[c.id])]:[])]));
}
function releaseBullets(D){
  if(D.version==='V0.21.2')return [
    'Исправлено состояние раскрывающихся блоков «Общие ограничения эффектов» и «Сравнение с надетым» у реликвий и крыльев.',
    'В отчёте о победе появились уведомления о полученных реликвиях и сундуках. У реликвий указан источник получения.'
  ];
  return D.news.releaseNotes;
}
function news(){
  const D=db, current=D.news.publishedHistory.find(r=>r.sha===D.commit);
  return intro('news')+'<div class="shell section"><div class="news-list"><article class="news-feature"><div><span class="eyebrow">'+esc(current?date(current.date):D.version)+'</span>'+
    '<h2>'+esc(D.version+' · '+D.subtitle)+'</h2>'+
    (releaseBullets(D).length?'<ul>'+releaseBullets(D).map(n=>'<li>'+esc(n)+'</li>').join('')+'</ul>':'')+
    '<p><a class="plain-link" href="'+repoCommit(D.commit)+'">Исходный коммит обновления</a></p></div>'+image(D.mainArt.hero)+'</article>'+
    D.news.archive.map(a=>'<details class="news-card"><summary>'+esc(a.name)+'</summary><div class="notes-grid">'+a.sections.map(s=>'<section><h3>'+esc(s.title)+'</h3><ul>'+
      s.lines.map(l=>'<li>'+esc(l)+'</li>').join('')+'</ul></section>').join('')+'</div><a href="'+repoCommit(D.commit,a.path)+'">Запись в репозитории</a></details>').join('')+
    '<section class="catalog-block"><h2>История публикаций</h2><ol class="history">'+D.news.publishedHistory.map(r=>'<li><strong>'+esc(r.version||r.sha.slice(0,7))+'</strong><span>'+esc(r.title)+' <small>'+esc(date(r.date))+'</small></span><a class="plain-link" href="'+esc(r.url)+'">Деплой</a></li>').join('')+'</ol></section></div></div>';
}
function guide(id) {
  return intro('guide')+'<div class="shell section guide-list">'+guideData.map((g,i)=>
    '<details class="guide-card" id="guide-'+esc(g.id)+'" '+(id===g.id||!id&&i===0?'open':'')+'><summary>'+esc(g.name)+'</summary>'+
    g.body.map(p=>'<p>'+esc(p)+'</p>').join('')+related(g.links.map(([key,label,record])=>link(key,label,record)))+'</details>').join('')+'</div>';
}
function inCatalog(section,id){return catalogs[section]?.find(x=>x.id===id);}
function show(titleText,html){
  document.querySelector('#detail-title').textContent=titleText;
  document.querySelector('#detail-body').innerHTML=html;
  if(!detailDialog.open)detailDialog.showModal();
  detailDialog.scrollTop=0;
}
function showDetail(section,id){
  const rec=inCatalog(section,id);
  if(!rec)return;
  localDetail=section;
  show(rec.name,details(db,section,rec));
}
function searchText(x){
  return [x.name,x.desc,x.ability,x.category,x.rarity,x.role,x.region,x.city?.name,x.city,x.skill?.name,x.source,x.version].flat().filter(v=>typeof v==='string').join(' ');
}
function search(){
  if(!index)return;
  const input=document.querySelector('#global-query');
  const target=document.querySelector('#search-results'), words=clean(input.value).split(/\s+/).filter(Boolean);
  if(!words.length){target.innerHTML='<p class="message">Введите название предмета, питомца, навыка или области.</p>';return;}
  const results=index.filter(x=>words.every(w=>x.text.includes(w))).sort((a,b)=>Number(clean(b.name).startsWith(words[0]))-Number(clean(a.name).startsWith(words[0]))||byName(a,b));
  target.innerHTML=results.length?results.slice(0,30).map(x=>'<a href="'+href(x.section,x.routeId)+'"><span>'+esc(x.name)+'</span><small>'+short[x.section]+'</small></a>').join(''):'<p class="message">Ничего не найдено.</p>';
}
async function route(){
  if(!db)return;
  const current=++generation,[section,id]=routes();
  const same=activePage===section&&!!id;
  if(!same){
    activePage=section;
    localDetail='';
    if(detailDialog.open)detailDialog.close();
    document.title=section&&short[section]?short[section]+' — Наследие призывателей':'Наследие призывателей — официальный портал';
    nav.querySelectorAll('a').forEach(el=>{
      const key=el.getAttribute('href').slice(2);
      const selected=key===section||key==='codex'&&['classes','skills','pets','items','sets','bestiary','boss-cards','chests','parcels'].includes(section)||
        key==='world'&&places.has(section);
      if(selected)el.setAttribute('aria-current','page');else el.removeAttribute('aria-current');
    });
    if(!section)main.innerHTML=home();
    else if(section==='codex')main.innerHTML=codex();
    else if(section==='classes')main.innerHTML=classes();
    else if(section==='news')main.innerHTML=news();
    else if(section==='guide')main.innerHTML=guide(id);
    else if(section==='build'){
      main.innerHTML=intro('build')+'<div class="shell section" id="planner"><p class="message">Загружаем формулы игры…</p></div>';
      try{
        const [{Game},{attachPlanner}]=await Promise.all([import('../snapshot/engine.js?v='+db.engineHash),import('./build.js')]);
        if(current!==generation)return;
        attachPlanner(Game,db,main.querySelector('#planner'));
      }catch(error){if(current===generation){console.error(error);main.querySelector('#planner').textContent='Калькулятор временно недоступен. Обновите страницу.';}}
    }else if(catalogs[section]){
      main.innerHTML=catalog(section);
      drawCatalog(section);drawChest();
    }else{
      main.innerHTML='<div class="shell section"><h1>Раздел не найден</h1><p>'+link('codex','Открыть энциклопедию')+'</p></div>';
    }
    if(location.hash!=='#content'){main.focus({preventScroll:true});window.scrollTo({top:0,behavior:'instant'});}
  }
  if(section==='guide'&&id){
    const detail=document.getElementById('guide-'+id);
    if(detail){detail.open=true;detail.scrollIntoView({block:'start'});}
  } else if(section==='news'&&id==='archive'){
    main.querySelector('.history')?.scrollIntoView({block:'start'});
  } else if(id)showDetail(section,id);
}
window.addEventListener('hashchange',()=>{if(location.hash!=='#content')route();});
main.addEventListener('input',event=>{
  const input=event.target;
  if(input.closest('#chest-controls')){drawChest();return;}
  if(!input.closest('#catalog-tools'))return;
  const q=filterState(activePage);
  q[input.name]=input.value;q.page=0;drawCatalog(activePage);
});
main.addEventListener('click',event=>{
  const button=event.target.closest('button');
  if(!button)return;
  if(button.dataset.entry){
    const split=button.dataset.entry.indexOf(':');
    const section=button.dataset.entry.slice(0,split),id=button.dataset.entry.slice(split+1);
    history.pushState(null,'',href(section,id));
    showDetail(section,id);
  }
  if(button.dataset.screen!==undefined){
    const s=db.screens[Number(button.dataset.screen)];
    show(s.name,'<img class="gallery-full" src="'+esc(snapshotAsset(s.image))+'" alt="'+esc(s.name)+'">');
  }
  if(button.dataset.pick){
    const list=selections[activePage],id=button.dataset.pick,i=list.indexOf(id);
    if(i===-1){
      if(list.length===2)list.shift();
      list.push(id);
    }else list.splice(i,1);
    drawCatalog(activePage,id);
  }
  if(button.hasAttribute('data-clear')){
    selections[activePage].length=0;drawCatalog(activePage);
    main.querySelector('#catalog-tools input')?.focus({preventScroll:true});
  }
  if(button.hasAttribute('data-compare')){
    const chosen=selections[activePage].map(id=>inCatalog(activePage,id));
    if(chosen.length===2)show('Сравнение',compareTable(chosen.map(x=>x.name),comparison(activePage,chosen)));
  }
  if(button.dataset.page){
    filterState(activePage).page+=Number(button.dataset.page);
    drawCatalog(activePage);
    main.querySelector('#catalog-result .entry-open')?.focus({preventScroll:true});
    main.querySelector('#catalog-tools')?.scrollIntoView({block:'start'});
  }
});
try{
  const response=await fetch('snapshot/catalog.json',{cache:'no-cache'});
  if(!response.ok)throw Error('catalog '+response.status);
  db=await response.json();
  if(db.schema!==1)throw Error('unsupported catalog format');
  setSnapshotRevision(db.commit.slice(0,12)+'-'+Date.parse(db.syncedAt));
  for(const anchor of document.querySelectorAll('[data-game-launch]'))anchor.href=GAME_LAUNCHER;
  guideData=guides(db);
  catalogs={
    classes:[...db.classes,...db.classes.flatMap(x=>x.specs),...db.races],
    skills:[...db.skills,...db.races.flatMap(r=>r.skills.map(s=>({...s,id:r.id+'-'+s.id,name:s.name+' · '+r.name})))],
    pets:db.pets,items:db.items,sets:db.sets,bestiary:db.enemies,'boss-cards':db.bossCards,world:db.zones,
    dungeons:db.dungeons,rifts:db.rifts,chests:db.chests,parcels:db.parcels
  };
  index=Object.entries(catalogs).flatMap(([section,rows])=>rows.map(x=>({section,routeId:x.id,name:x.name,text:clean(searchText(x))})));
  index.push(...guideData.map(g=>({section:'guide',routeId:g.id,name:g.name,text:clean([g.name,...g.body].join(' '))})));
  index.push({section:'news',routeId:'',name:db.version+' · '+db.subtitle,text:clean([db.version,db.subtitle,...db.news.releaseNotes].join(' '))});
  document.querySelector('#sync-status').textContent='Игра '+db.version+' · Синхронизация '+clock(db.syncedAt);
  document.querySelector('#source-link').href=repoCommit(db.commit);
  await route();
}catch(error){
  console.error(error);
  main.innerHTML='<p class="loading" role="alert">Каталог временно недоступен. Обновите страницу или <a class="plain-link" href="https://unextt.github.io/legacy-of-summoners/" target="_blank" rel="noopener">запустите игру</a>.</p>';
}
