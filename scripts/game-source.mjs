import vm from 'node:vm';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

// The generated engine always starts its public export with LivingWorld.
// Other modules may be added after it without changing access to the private gear table.
export function exposeDropPool(engine,rule) {
  const anchor='return {LivingWorld,';
  if(engine.split(anchor).length!==2)throw Error('Missing or ambiguous Game export anchor');
  return engine.replace(anchor, 'return {portalDropPool:e=>Object.keys(gear).filter('+rule+'),LivingWorld,');
}

export async function loadGame(root) {
  const html = await readFile(join(root, 'summoners-v010c-demo.html'), 'utf8');
  const launch = await readFile(join(root, 'index.html'), 'utf8');
  const [engine] = Array.from(html.matchAll(/<script>([\s\S]*?)<\/script>/g), m => m[1]);
  const version = launch.match(/<p>(V\d+\.\d+(?:\.\d+)?)\s*·\s*([^<]+)<\/p>/);
  if (!engine?.includes('const Game = (() => {') || !version || !html.includes(version[1])) {
    throw Error('Game engine marker or version agreement missing');
  }
  const context = vm.createContext({}, { codeGeneration: { strings: false, wasm: false } });
  const G = new vm.Script(engine + '\nGame;', {filename:'game-engine.js'}).runInContext(context,{ timeout:4000 });
  const artContext = vm.createContext({}, { codeGeneration: { strings: false, wasm: false } });
  const artwork = await readFile(join(root, 'r10e-assets.js'), 'utf8');
  const A = new vm.Script(artwork + '\nR10eAssets;', {filename:'game-art-index.js'}).runInContext(artContext, { timeout:4000 });
  let getPool,previousRule;
  const dropPool=(enemy,rule)=>{
    if(!getPool || previousRule!==rule){
      const exposed=exposeDropPool(engine,rule);
      const isolated=vm.createContext({}, {codeGeneration:{strings:false,wasm:false}});
      getPool=new vm.Script(exposed+'\nGame.portalDropPool;').runInContext(isolated,{timeout:4000});
      if(typeof getPool!=='function')throw Error('Missing Game export anchor');
      previousRule=rule;
    }
    return getPool(enemy);
  };
  return { G, A, html, launch, engine, dropPool, version:version[1], subtitle:version[2].trim() };
}
