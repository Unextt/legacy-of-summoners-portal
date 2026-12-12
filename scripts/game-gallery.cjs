const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { chromium, devices } = require('playwright');

const source=path.resolve(process.argv[2]??'');
const destination=path.resolve(process.argv[3]??'');
const launch={...(process.env.PORTAL_CHROMIUM?{executablePath:process.env.PORTAL_CHROMIUM}:{}),headless:true};
const origin='https://game-preview.test/';
const runtime='summoners-v010c-demo.html';
const types={'.html':'text/html; charset=utf-8','.js':'application/javascript; charset=utf-8','.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg','.svg':'image/svg+xml','.json':'application/json','.webmanifest':'application/manifest+json'};
const screens=[['entry','entry'],['battle','combat'],['inventory','inventory'],['pets','pets'],['city','city']];

(async()=>{
  await fs.mkdir(destination,{recursive:true});
  const browser=await chromium.launch(launch);
  try{
    const context=await browser.newContext({...devices['iPhone 16'],viewport:{width:393,height:852},deviceScaleFactor:1,serviceWorkers:'block',reducedMotion:'reduce'});
    try{
      const failures=[], errors=[];
      await context.route('**/*',async request=>{
        const url=new URL(request.request().url());
        if(url.origin!==new URL(origin).origin){await request.abort();return;}
        const file=path.resolve(source,decodeURIComponent(url.pathname.slice(1)));
        assert.ok(file.startsWith(source+path.sep));
        try{await request.fulfill({body:await fs.readFile(file),contentType:types[path.extname(file)]||'application/octet-stream'});}
        catch(error){failures.push(url.pathname);await request.fulfill({status:404,body:'Missing '+url.pathname});}
      });
      const page=await context.newPage();
      page.on('pageerror',error=>errors.push(error.message));
      await page.goto(origin+runtime);
      await page.locator('body[data-ui21-section="entry"]').waitFor({state:'attached'});
      for(const [id,section] of screens){
        if(section!=='entry'){
          await page.evaluate(screen=>{
            s=G.fresh('Искатель', 'shadow');
            s.lv=50;
            s.gold=12950;
            s.jp=640;
            s.crystals=16;
            s.zone=3;
            s.jlv=10;
            G.changePath(s,screen==='pets'?'summoner':'warrior');
            s.jlv=40;
            G.specialize(s,screen==='pets'?'beast':'guardian');
            s.jlv=14;
            for(const enemy of ['guard','warden','dragon'])s.bosses.push(enemy);
            for(const [item,rarity,plus] of [['frost_blade',3,6],['frost_armor',2,5],['frost_head',2,4],['silver_ring',1,0],['rune_belt',2,0],['ember_feet',3,4],['ember_staff',4,0],['rune_armor',2,3],['frost_belt',3,0]]){
              if(!Object.hasOwn(G.gear,item))continue;
              const key=G.grantGear(s,item);
              if(!key)continue;
              s.items[key].rarity=rarity;
              s.items[key].plus=plus;
              if(!item.endsWith('_staff'))G.equip(s,key);
            }
            for(const [species,level,stage] of [['wolf',44,1],['ironboar',50,2],['mistlynx',50,2],['griffin',32,1]]){
              const key=G.grantPet(s,species);
              if(!key)continue;
              Object.assign(s.pets[key],{lv:level,stage});
            }
            if(s.pets.mistlynx)G.assignPet(s,'mistlynx','active');
            if(s.pets.wolf)G.assignPet(s,'wolf','belt');
            s.hp=G.maxHp(s);
            s.mp=G.maxMp(s);
            s.skill.bolt=5;
            s.skill.cleave=5;
            s.skill.bastion=4;
            if(screen==='combat'){
              const found=G.enemies.find(e=>e.id==='mistking')??G.enemies.find(e=>e.boss);
              if(!G.start(s,found.id))throw Error('Illustration encounter unavailable');
              s.fight.hp=Math.round(s.fight.hp*.68);
              s.hp=Math.round(s.hp*.77);
            }
            tab=screen==='combat'||screen==='city'?'hunt':screen;
            if(screen==='city')worldPage='city';
            if(screen==='inventory')inventoryPage='gear';
            if(screen==='pets')petSelected='mistlynx';
            render();
          },section);
          await page.locator('body[data-ui21-section="'+section+'"]').waitFor({state:'attached'});
        }
        await page.evaluate(async()=>{
          await document.fonts.ready;
          await Promise.all([...document.images].filter(el=>el.getBoundingClientRect().top<innerHeight).map(el=>el.decode().catch(()=>null)));
        });
        await page.screenshot({path:path.join(destination,id+'.png'),animations:'disabled'});
      }
      assert.deepEqual(errors,[]);
      assert.deepEqual(failures,[]);
    }finally{await context.close();}
  }finally{await browser.close();}
  console.log('PASS '+screens.length+' screenshots from the verified game checkout');
})().catch(error=>{console.error(error);process.exitCode=1;});
