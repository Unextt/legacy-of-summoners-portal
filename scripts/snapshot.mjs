import { mkdir, rename, rm, stat } from 'node:fs/promises';
import { dirname } from 'node:path';

export async function installSnapshot(candidate,target) {
  await mkdir(dirname(target),{recursive:true});
  const previous=target+'.previous-'+process.pid;
  let retained=false;
  try {
    if(await stat(target).catch(error=>{if(error.code==='ENOENT')return null;throw error;})){
      await rename(target,previous);
      retained=true;
    }
    await rename(candidate,target);
  }catch(error){
    if(retained)await rename(previous,target);
    throw error;
  }
  if(retained)await rm(previous,{recursive:true,force:true});
}
