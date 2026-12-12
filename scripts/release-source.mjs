import { createHash } from 'node:crypto';

export const REPO='Unextt/legacy-of-summoners';
export const GIT='https://github.com/'+REPO+'.git';
export const PAGES='https://unextt.github.io/legacy-of-summoners/';
const shaPattern=/^[0-9a-f]{40}$/;
const versionPattern=/\bV0\.\d+(?:\.\d+)?\b/i;
const api='https://api.github.com/repos/'+REPO;

export function eligibleRun(run) {
  return run?.name==='pages build and deployment'&&run.event==='dynamic'&&
    run.head_branch==='main'&&run.status==='completed'&&run.conclusion==='success'&&
    run.head_repository?.full_name?.toLowerCase()===REPO.toLowerCase()&&shaPattern.test(run.head_sha)&&Number.isSafeInteger(run.id);
}
export function selectRelease(main, runs) {
  if(!shaPattern.test(main))throw Error('Invalid game main SHA');
  return runs.find(run=>eligibleRun(run)&&run.head_sha===main)??null;
}
export function digest(data){return createHash('sha256').update(data).digest('hex');}
export function verifyLive(contents,remote){
  for(const [path,bytes] of Object.entries(contents)){
    if(!remote[path]||digest(bytes)!==digest(remote[path]))throw Error('Published game differs from approved source: '+path);
  }
}
export async function fetchBytes(url,{apiRequest=false,request=fetch}={}){
  const headers={'User-Agent':'Legacy-of-Summoners-Portal-Sync','Cache-Control':'no-cache'};
  if(apiRequest){
    headers.Accept='application/vnd.github+json';
    if(process.env.GITHUB_TOKEN)headers.Authorization='Bearer '+process.env.GITHUB_TOKEN;
  }
  const response=await request(url,{headers,signal:AbortSignal.timeout(25000),redirect:'error'});
  if(!response.ok)throw Error('GET '+new URL(url).pathname+' HTTP '+response.status);
  return Buffer.from(await response.arrayBuffer());
}
async function json(url) {return JSON.parse(await fetchBytes(url,{apiRequest:true}));}
export async function githubRuns({latest=false}={}) {
  const branch=await json(api+'/git/ref/heads/main');
  const results=[];
  for(let page=1;page<=(latest?1:10);page++){
    const query=new URLSearchParams({branch:'main',status:'success',per_page:'100',page:String(page)});
    const {workflow_runs:runs}=await json(api+'/actions/runs?'+query);
    if(!Array.isArray(runs))throw Error('Missing Actions history');
    results.push(...runs);
    if(runs.length<100)break;
  }
  return {sha:branch.object.sha,runs:results};
}
export async function historyFromRuns(runs,prior=[]) {
  const known=new Map(prior.map(r=>[r.sha,r]));
  const releases=[...new Map(runs.filter(eligibleRun).map(r=>[r.head_sha,r])).values()];
  const output=[];
  for(let i=0;i<releases.length;i+=8){
    output.push(...await Promise.all(releases.slice(i,i+8).map(async r=>{
      const previous=known.get(r.head_sha);
      if(previous)return previous;
      const base='https://raw.githubusercontent.com/'+REPO+'/'+r.head_sha+'/';
      let version;
      for(const path of ['sw.js','index.html']){
        const contents=(await fetchBytes(base+path)).toString('utf8');
        version=contents.match(versionPattern)?.[0].toUpperCase();
        if(version)break;
      }
      const title=String(r.head_commit?.message?.split('\n')[0]??r.display_title??'Публикация игры').slice(0,240);
      return {sha:r.head_sha,id:r.id,date:r.updated_at,title,version:version??title.match(versionPattern)?.[0],url:'https://github.com/'+REPO+'/actions/runs/'+r.id};
    })));
  }
  return [...new Map([...prior,...output].map(r=>[r.sha,r])).values()].sort((a,b)=>b.date.localeCompare(a.date));
}
