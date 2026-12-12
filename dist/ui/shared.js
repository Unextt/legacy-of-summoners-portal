export const esc = value => String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[char]);
export const nf = new Intl.NumberFormat('ru-RU',{maximumFractionDigits:2});
export const num = value => Number.isFinite(value)?nf.format(value):'—';
export const pct = value => Number.isFinite(value)?num(value)+' %':'—';
export const chance = value => Number.isFinite(value)?pct(value*100):'—';
export const date = value => value?new Intl.DateTimeFormat('ru-RU',{dateStyle:'long',timeZone:'Europe/Moscow'}).format(new Date(value)):'';
export const clock = value => new Intl.DateTimeFormat('ru-RU',{dateStyle:'medium',timeStyle:'short',timeZone:'Europe/Moscow'}).format(new Date(value))+' МСК';
export const byName = (a,b) => a.name.localeCompare(b.name,'ru');
export const clean = value => String(value??'').toLocaleLowerCase('ru').replace(/ё/g,'е').trim();
export const statNames = {atk:'Атака',def:'Защита',hp:'Здоровье',mp:'Мана',magic:'Магическая сила',resist:'Сопротивление',crit:'Шанс критического удара',critMult:'Множитель крита',
  accuracy:'Точность',evasion:'Уклонение',attackSpeed:'Скорость атаки',castSpeed:'Скорость колдовства',interval:'Интервал атаки',
  pet:'Сила питомца',petPct:'Сила питомца',leech:'Возврат здоровья от ударов',potion:'Усиление лечения зельем',regen:'Восстановление маны',
  hpRegen:'Восстановление здоровья',mpRegen:'Восстановление маны',lifesteal:'Похищение жизни',petPower:'Сила питомца',linkedRegen:'Связанное восстановление',
  ordinaryGuard:'Защита от обычных ударов',healPower:'Сила исцеления',magicPen:'Пробивание магической защиты',directPower:'Прямой урон',
  xp:'Опыт',jp:'Очки профессии',gold:'Золото',riftHeavy:'Защита от тяжёлых атак разлома',phys:'Физический урон',physical:'Физический урон',boss:'Урон по боссам',dungeon:'Урон в подземельях',
  critDamage:'Критический урон',guard:'Сопротивление урону',maxHp:'Максимум здоровья',maxMp:'Максимум маны'};
export const stat = key => statNames[key] || key;
export const percentStats = new Set(['accuracy','evasion','attackSpeed','castSpeed','crit','critMult','pet','petPct','leech','riftHeavy']);
export const statValue = (key,n) => percentStats.has(key)?pct(n):key==='interval'?num(n)+' с':num(n);
export const rows = entries => {
  const cleanEntries=entries.filter(([,v])=>v!==undefined&&v!==null&&v!=='');
  return cleanEntries.length?'<table><tbody>'+cleanEntries.map(([k,v])=>'<tr><th scope="row">'+esc(k)+'</th><td>'+esc(v)+'</td></tr>').join('')+'</tbody></table>':'';
};
export const statRows = (values,allPercent=false) => rows(Object.entries(values||{}).map(([k,v])=>[stat(k),allPercent?pct(v):statValue(k,v)]));
export const block = (title,html) => html?'<section class="detail-block"><h3>'+esc(title)+'</h3>'+html+'</section>':'';
export const para = text => text?'<p>'+esc(text)+'</p>':'';
export const list = values => values?.length?'<ul>'+values.map(value=>'<li>'+esc(value)+'</li>').join('')+'</ul>':'';
let snapshotRevision='';
export function setSnapshotRevision(value){snapshotRevision=value;}
export function snapshotAsset(path){
  return path&&snapshotRevision&&path.startsWith('snapshot/')?path+'?v='+encodeURIComponent(snapshotRevision):path;
}
export const image = (path,alt='',eager=false) => path?'<img src="'+esc(snapshotAsset(path))+'" alt="'+esc(alt)+'" '+(eager?'fetchpriority="high"':'loading="lazy" decoding="async"')+'>':'';
export const option = (value,label,selected) => '<option value="'+esc(value)+'"'+(String(value)===String(selected)?' selected':'')+'>'+esc(label)+'</option>';
export const repos = 'https://github.com/Unextt/legacy-of-summoners';
export const repoCommit = (sha,path='') => repos+(path?'/blob/'+sha+'/'+path:'/commit/'+sha);
export const href = (section,id) => '#/'+section+(id?'/'+encodeURIComponent(id):'');
export const link = (section,label,id) => '<a href="'+href(section,id)+'">'+esc(label)+'</a>';
export const related = links => links.length?'<div class="related">'+links.join('')+'</div>':'';
export const compareTable = (titles,entries) => '<table><thead><tr><th scope="col">Параметр</th>'+titles.map(t=>'<th scope="col">'+esc(t)+'</th>').join('')+'</tr></thead><tbody>'+entries.map(([key,...values])=>'<tr><th scope="row">'+esc(key)+'</th>'+values.map(value=>'<td>'+esc(value??'—')+'</td>').join('')+'</tr>').join('')+'</tbody></table>';
