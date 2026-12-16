import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, mkdir, rename, readFile, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { installSnapshot } from './snapshot.mjs';
import { eligibleRun, selectRelease, verifyLive } from './release-source.mjs';

const old='1'.repeat(40),next='2'.repeat(40);
const run=(head_sha,patch={})=>({id:42,name:'pages build and deployment',event:'dynamic',head_branch:'main',status:'completed',conclusion:'success',head_sha,
  head_repository:{full_name:'Unextt/legacy-of-summoners'},...patch});

test('accepts a successful Pages deployment of current game main',()=>{
  assert.equal(selectRelease(next,[run(old),run(next)]).head_sha,next);
});
test('rejects dev, failed, incomplete, another repository and stale deployments',()=>{
  const results=[run(old),run(next,{head_branch:'dev/demo'}),run(next,{conclusion:'failure'}),run(next,{status:'in_progress'}),run(next,{head_repository:{full_name:'Example/Fork'}}),run(next,{name:'Tests'})];
  assert.equal(selectRelease(next,results),null);
  assert.ok(eligibleRun(results[0]));
  assert.ok(results.slice(1).every(r=>!eligibleRun(r)));
});
test('checks published bytes rather than game version text only',()=>{
  const verified={ 'index.html':Buffer.from('Version 2'), 'engine':Buffer.from('atk=10') };
  verifyLive(verified,verified);
  assert.throws(()=>verifyLive(verified,{...verified,engine:Buffer.from('atk=11')}),/engine/);
  assert.throws(()=>verifyLive(verified,{'index.html':verified['index.html']}),/engine/);
});
test('replaces healthy snapshot and rolls back an interrupted installation',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'portal-sync-test-'));
  const target=join(dir,'snapshot'),fixture=join(dir,'candidate');
  try{
    await mkdir(target);
    await writeFile(join(target,'catalog.json'),'previous');
    await assert.rejects(installSnapshot(fixture,target),/ENOENT/);
    assert.equal(await readFile(join(target,'catalog.json'),'utf8'),'previous');
    await mkdir(fixture);
    await writeFile(join(fixture,'catalog.json'),'updated');
    await installSnapshot(fixture,target);
    assert.equal(await readFile(join(target,'catalog.json'),'utf8'),'updated');
  }finally{await rm(dir,{recursive:true,force:true});}
});

test('player release notes are concise, version-scoped and independent of commit messages',async()=>{
  const {playerReleaseNotes}=await import('../dist/ui/release-copy.js');
  const current={version:'V0.24',news:{releaseNotes:['PET.24.2 — internal commit']}};
  const notes=playerReleaseNotes(current);
  assert.equal(notes.length,5);
  assert.ok(notes.some(s=>s.includes('28 видов')));
  assert.ok(notes.some(s=>s.includes('84 формы')));
  assert.ok(notes.every(s=>s.length<150&&!s.includes('PET.24.2')));
  assert.deepEqual(playerReleaseNotes({version:'V0.99',news:current.news}),[]);
  assert.deepEqual(playerReleaseNotes({version:'V0.99',news:{archive:[{version:'V0.99',sections:[{lines:['Новые задания']}]}]}}),['Новые задания']);
  assert.ok(playerReleaseNotes({version:'V0.23'}).every(s=>!s.includes('28 видов')));
});

test('exports the loot pool without depending on the order of game modules',async()=>{
  const {exposeDropPool}=await import('./game-source.mjs');
  const vm=await import('node:vm');
  for(const middle of ['Aura,','Dominion,Aura,','']) {
    const engine='const Game = (() => { const gear={a:1,b:2},LivingWorld={},Dominion={},Aura={},WorldChat={},WorldEconomy={}; return {LivingWorld,'+middle+'WorldChat,WorldEconomy}; })();';
    const pool=vm.runInNewContext(exposeDropPool(engine,"k=>k===e.id")+'\nGame.portalDropPool;');
    assert.deepEqual(Array.from(pool({id:'b'})),['b']);
  }
  assert.throws(()=>exposeDropPool('const Game={}',"k=>true"),/anchor/);
});
