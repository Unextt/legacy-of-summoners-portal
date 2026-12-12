import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { GIT, PAGES, fetchBytes, githubRuns, historyFromRuns, selectRelease, verifyLive } from './release-source.mjs';

const root=resolve(import.meta.dirname,'..');
const work=join(root,'.sync');
const target=join(root,'dist','snapshot');
const tracked=await readFile(join(target,'catalog.json'),'utf8').then(JSON.parse,error=>{
  if(error.code==='ENOENT') return null;
  throw error;
});
const output=process.env.GITHUB_OUTPUT;
function run(command,args,cwd=root){
  const result=spawnSync(command,args,{cwd,encoding:'utf8',stdio:['ignore','pipe','inherit']});
  if(result.error||result.status!==0)throw result.error??Error(command+' exited with '+result.status);
  return result.stdout.trim();
}
const probe=process.argv.includes('--probe');
function changed(value,reason){
  console.log(reason);
  const key=probe?'build_needed':'changed';
  return output?writeFile(output,key+'='+value+'\n',{flag:'a'}):undefined;
}
const {sha,runs}=await githubRuns();
const release=selectRelease(sha,runs);
if(!release){
  await changed(false,'Game main has no successful GitHub Pages deployment. The existing portal stays live.');
  process.exit(0);
}
if(!process.argv.includes('--refresh')){
  let installed=tracked?.commit;
  if(process.argv.includes('--published')){
    try{
      const current=JSON.parse(await fetchBytes('https://unextt.github.io/legacy-of-summoners-portal/snapshot/catalog.json?portal-sync='+sha));
      installed=current.schema===1?current.commit:null;
    }catch{installed=null;}
  }
  if(installed===sha){
    await changed(false,'The verified deployment is already in the portal snapshot.');
    process.exit(0);
  }
}
if(probe){
  await changed(true,'A new verified Pages revision can be assembled: '+sha);
  process.exit(0);
}
await mkdir(work,{recursive:true});
const temp=await mkdtemp(join(work,'sync-'));
try{
  const game=join(temp,'game');
  run('git',['clone','--quiet','--depth','1','--branch','main',GIT,game]);
  if(run('git',['rev-parse','HEAD'],game)!==sha)throw Error('Game main changed during synchronization. The next run will retry.');
  const checked=['index.html','summoners-v010c-demo.html','r10e-assets.js','sw.js'];
  const contents=Object.fromEntries(await Promise.all(checked.map(async path=>[path,await readFile(join(game,path))])));
  const published=Object.fromEntries(await Promise.all(checked.map(async path=>[path,await fetchBytes(PAGES+path+'?portal-sync='+sha)])));
  verifyLive(contents,published);
  const recent=await historyFromRuns(runs,tracked?.news.publishedHistory);
  if(!recent.some(r=>r.sha===sha))throw Error('Latest published revision is missing from release history');
  const history=join(temp,'history.json');
  await writeFile(history,JSON.stringify(recent));
  const candidate=join(temp,'snapshot');
  console.log(run(process.execPath,['scripts/export-game.mjs',game,candidate,history]));
  console.log(run(process.execPath,['scripts/verify.mjs',candidate]));
  if(process.argv.includes('--check-only')){
    await changed(false,'Verified a dry run. The existing snapshot was kept.');
  }else{
    const {installSnapshot}=await import('./snapshot.mjs');
    await installSnapshot(candidate,target);
    await changed(true,'Verified and installed game snapshot '+sha);
  }
}finally{await rm(temp,{recursive:true,force:true});}
