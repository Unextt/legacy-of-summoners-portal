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
    const context=await browser.newContext({...devices['iPhone 16'],viewport:{width:393,height:852},deviceScaleFactor:1,locale:'ru-RU',serviceWorkers:'block',reducedMotion:'reduce'});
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
      const races=await page.evaluate(()=>Array.from(document.querySelectorAll('.race-card[data-race]'),card=>{
        const info=document.getElementById('race-detail-'+card.dataset.race);
        return {id:card.dataset.race,name:card.querySelector('b').textContent.trim(),
          summary:card.querySelector('small').textContent.trim(),description:info.textContent.slice(info.querySelector('b').textContent.length).trim(),
          image:card.querySelector('.race-art img')?.getAttribute('src')};
      }));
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
      const professions=await page.evaluate(()=>{
        function choices(pathId=null){
          s=G.fresh('Искатель','shadow');
          s.path=pathId;
          s.lv=G.MAX_LEVEL;
          s.jlv=G.jobCap(s);
          tab='skills';
          // Compact growth navigation defaults to active skills for a fresh hero.
          // Select the actual profession subview before extracting its cards.
          if(typeof era==='function')era().growth='job';
          render();
          return Array.from(document.querySelectorAll('.profession-choice-card'),card=>{
            const content=card.querySelector('.profession-choice-content');
            const tier=content.querySelector('.profession-choice-requirement').textContent.match(/Ур[.]\s*(\d+)\s*·\s*JLv\s*(\d+)/);
            if(!tier)throw Error('Unrecognized profession requirement: '+card.dataset.profession);
            return {
              id:card.dataset.profession,
              name:content.querySelector('.profession-choice-heading b').textContent.trim(),
              description:content.querySelector(':scope > small:not(.profession-choice-requirement)').textContent.trim(),
              image:card.querySelector('.profession-choice-figure img')?.getAttribute('src'),
              emblem:card.querySelector('.profession-choice-emblem img')?.getAttribute('src'),
              level:Number(tier[1]),job:Number(tier[2])
            };
          });
        }
        const paths=choices();
        const sameIds=(cards,expected)=>JSON.stringify(cards.map(c=>c.id).sort())===JSON.stringify([...expected].sort());
        if(!sameIds(paths,Object.keys(G.paths)))throw Error('Game profession menu differs from game data: '+paths.map(c=>c.id).join(','));
        return paths.map(profession=>{
          const specs=choices(profession.id);
          if(!sameIds(specs,G.paths[profession.id].specs))throw Error('Game specialization menu differs from game data: '+profession.id);
          return {...profession,specs};
        });
      });
      await fs.writeFile(path.join(destination,'professions.json'),JSON.stringify({professions,races}));
      assert.deepEqual(errors,[]);
      if(failures.length)throw Error('Missing game asset: '+failures.join(', '));
    }finally{await context.close();}
  }finally{await browser.close();}
  console.log('PASS '+screens.length+' screenshots from the verified game checkout');
})().catch(error=>{console.error(error);process.exitCode=1;});
