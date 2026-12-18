import assert from 'node:assert/strict';

export function readLootRules(engine) {
  const win=engine.indexOf('function win('), damage=engine.indexOf('function rollEnemyDamage(');
  assert(win>=0&&damage>win,'Missing source rule: battle reward window');
  const runtimeWin=engine.slice(win,damage);
  const gearHelper=engine.indexOf('function battleGearReward(');
  // Older releases roll equipment inline in victory; newer ones share this
  // helper across online and offline victories. Read only the active path.
  const delegated=/\bbattleGearReward\(s,e,f,rewardRun,/.test(runtimeWin);
  assert(!delegated||gearHelper>=0&&gearHelper<win,'Missing source rule: battleGearReward');
  const runtimeGear=delegated?engine.slice(gearHelper,win):runtimeWin;
  const readRate=(expression,name,source=runtimeWin)=>{
    const raw=source.match(expression)?.[1];
    assert(raw!==undefined,'Missing source rule: '+name);
    return Number(raw);
  };
  // The gate is the chance of any stone. The level-based picker controls
  // which stone is awarded, not the chance of entering this exact branch.
  const stoneRules=[...runtimeWin.matchAll(/if\(rng\(\)<(0?\.\d+)\)\{const st=(?:stoneDropPick\(e\.lv,rng\(\)\)|Object\.keys\(stoneTypes\)[^;{}]*);[^{}]*?s\[st\]\+\+/g)];
  assert(stoneRules.length>0,'Missing source rule: stone');
  assert(stoneRules.length===1,'Ambiguous source rule: stone');
  const dropRates={
    cubes:readRate(/rng\(\)<(\.\d+)\|\|e\.boss\)\{s\.cubes/, 'attack cube'),
    armorCubes:readRate(/rng\(\)<(\.\d+)\)\{s\.armorCubes/, 'armor cube'),
    skillCubes:readRate(/rng\(\)<(\.\d+)\)\{s\.skillCubes/, 'skill cube'),
    stone:Number(stoneRules[0][1]),
    skillCard:readRate(/rng\(\)<(\.\d+)\)\{const keys=Object\.keys\(skills\)/, 'skill card'),
    gear:readRate(/e\.boss\|\|rng\(\)<(\.\d+)\)\{const list=Object\.keys\(gear\)/, 'equipment',runtimeGear),
    eternalRelic:readRate(/e\.id==='eternalTrialBoss'&&rng\(\)<(\.\d+)\?'eternal_relic'/,'eternal relic',runtimeGear)
  };
  const rule=runtimeGear.match(/const list=Object\.keys\(gear\)\.filter\((k=>[^;]+)\);const (?:k|legacy)=e\.id/);
  assert(rule,'Missing equipment drop pool');
  return {dropRates,gearRule:rule[1]};
}
