import assert from 'node:assert/strict';
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { execFileSync, spawnSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { selectRelease, verifyLive } from './release-source.mjs';
import { installSnapshot } from './snapshot.mjs';
import { modelBuild } from '../dist/ui/build.js';

const root=resolve(import.meta.dirname,'..');
const base=resolve(process.argv[2]??'');
const work=join(root,'.sync');
await mkdir(work,{recursive:true});
const temp=await mkdtemp(join(work,'fixture-'));
const fixture=join(temp,'source'),candidate=join(temp,'candidate'),stable=join(temp,'stable');
const engine='summoners-v010c-demo.html';
const portrait='assets/pet-r134/wolf/wolf_s1.webp';
const read=(dir,file)=>readFile(join(dir,file));
const json=directory=>read(directory,'catalog.json').then(JSON.parse);
const git=(cwd,...args)=>execFileSync('git',args,{cwd,encoding:'utf8'}).trim();
const commit=message=>{
  git(fixture,'add','--all');
  git(fixture,'-c','user.name=Portal fixture','-c','user.email=fixture@example.invalid','commit','-qm',message);
  return git(fixture,'rev-parse','HEAD');
};
const write=(file,content)=>writeFile(join(fixture,file),content);
const replace=async(file,pattern,value)=>{
  const old=(await read(fixture,file)).toString('utf8');
  const next=old.replace(pattern,value);
  assert.notEqual(next,old,file+' fixture did not change');
  await write(file,next);
};
const run=(file,args,fail=false)=>{
  const result=spawnSync(process.execPath,[join(root,'scripts',file),...args],{cwd:root,encoding:'utf8'});
  if(fail){assert.notEqual(result.status,0); assert.match(result.stderr,/Missing game asset: [^\n]*wolf_s1[.]webp|ENOENT[^\n]*wolf_s1[.]webp/);return;}
  assert.equal(result.status,0,result.stderr);
  console.log(result.stdout.trim());
};
try{
  git(temp,'clone','--quiet','--shared','--no-tags',base,fixture);
  const old=await json(join(root,'dist','snapshot'));
  await mkdir(stable);
  await writeFile(join(stable,'catalog.json'),JSON.stringify(old));
  const originalVersion=(await read(fixture,'sw.js')).toString('utf8').match(/const VERSION = "(V[\d.]+)"/)?.[1];
  assert.ok(originalVersion,'Missing original game version');
  for(const name of ['index.html',engine,'sw.js'])await replace(name,new RegExp(originalVersion.replaceAll('.','\\.'),'g'),'V0.99.99');
  await replace(engine,"name:'Серый волк',icon:'🐺',atk:7","name:'Тестовый волк',icon:'🐺',atk:17");
  await replace(engine,"const paths={mage:{name:'Маг'","const paths={mage:{name:'Тестовый маг'");
  // Recent builds render this value from the embedded RU dictionary.
  // Change the simulated UI and engine together just like a real rename.
  const mageName=/("path\.mage\.name":\s*\[\s*)"Маг"/;
  if((await read(fixture,engine)).includes('"path.mage.name"')){
    await replace(engine,mageName,'$1"Тестовый маг"');
    await replace('i18n.js',mageName,'$1"Тестовый маг"');
  }
  await replace(engine,'Math.floor((100+(s.lv-1)*23','Math.floor((113+(s.lv-1)*23');
  await copyFile(join(fixture,'assets/pet-r134/skel/skel_s1.webp'),join(fixture,portrait));
  const sha=commit('Test game-only release');
  const record={id:123,name:'pages build and deployment',event:'dynamic',head_branch:'main',status:'completed',conclusion:'success',head_sha:sha,
    head_repository:{full_name:'Unextt/legacy-of-summoners'}};
  assert.equal(selectRelease(sha,[{...record,head_branch:'dev/fixture'}]),null);
  assert.equal(selectRelease(sha,[{...record,conclusion:'failure'}]),null);
  assert.equal(selectRelease(sha,[record]).head_sha,sha);
  const checked=['index.html',engine,'r10e-assets.js','sw.js'];
  const reference=Object.fromEntries(await Promise.all(checked.map(async name=>[name,await read(fixture,name)])));
  assert.throws(()=>verifyLive(reference,{...reference,[engine]:Buffer.from('stale cache')}),/differs/);
  verifyLive(reference,reference);
  const history=join(temp,'history.json');
  await writeFile(history,JSON.stringify([{sha,id:record.id,title:'Тестовый релиз',version:'V0.99.99',date:new Date().toISOString(),url:'https://github.com/Unextt/legacy-of-summoners/actions/runs/123'}]));
  run('export-game.mjs',[fixture,candidate,history]);
  run('verify.mjs',[candidate]);
  const next=await json(candidate);
  assert.equal(next.version,'V0.99.99');
  assert.equal(next.gameUrl,'https://unextt.github.io/legacy-of-summoners/');
  assert.equal(next.gameUrl,next.installUrl);
  assert.equal(next.pets.find(x=>x.id==='wolf').atk,17);
  assert.equal(next.classes.find(x=>x.id==='mage').name,'Тестовый маг');
  const k=next.pets.find(x=>x.id==='wolf').stages[0].image.replace(/^snapshot\//,'');
  assert.notEqual(next.assets[k],old.assets[k]);
  assert.notEqual(next.engineHash,old.engineHash);
  const {Game}=await import(pathToFileURL(join(candidate,'engine.js')));
  assert.equal(modelBuild(Game,{race:'shadow'}).stats.hp,113);
  await installSnapshot(candidate,stable);
  assert.equal((await json(stable)).version,'V0.99.99');
  await rm(join(fixture,portrait));
  commit('Test invalid missing artwork');
  run('export-game.mjs',[fixture,candidate],true);
  assert.equal((await json(stable)).engineHash,next.engineHash);
  assert.equal((await json(join(root,'dist','snapshot'))).version,old.version);
  console.log('PASS synthetic game release – version, pet, artwork, formulas, gate, atomic rollback');
}finally{await rm(temp,{recursive:true,force:true});}
