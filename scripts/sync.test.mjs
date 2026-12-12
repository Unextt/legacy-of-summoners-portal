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
