const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { chromium, webkit, devices } = require('playwright');

const type=process.argv[2]||'chromium';
const capture=process.argv[3]&&path.resolve(process.argv[3]);
const base='https://portal.test/legacy-of-summoners-portal/';
const project=path.resolve(__dirname,'..');
const files=path.join(project,'dist');
const mime={'.html':'text/html; charset=utf-8','.js':'application/javascript; charset=utf-8','.css':'text/css; charset=utf-8',
  '.json':'application/json','.webp':'image/webp','.png':'image/png','.jpg':'image/jpeg','.md':'text/plain; charset=utf-8'};
const pages=[
 ['','Главная','home'],['codex','Энциклопедия','codex'],['news','Новости и обновления','news'],['classes','Классы и навыки','classes'],
 ['pets','Питомцы','pets'],['items','Предметы','items'],['bestiary','Бестиарий','bestiary'],['boss-cards','Карты боссов','boss-cards'],
 ['world','Мир игры','world'],['chests','Сундуки и сокровища','chests'],['guide','Руководство игрока','guide'],['build','Калькулятор персонажа','build'],
 ['sets','Комплекты экипировки','sets'],['parcels','Городские награды','parcels'],['dungeons','Подземелья','dungeons'],['rifts','Разломы Вечности','rifts'],
 ['skills','Активные навыки','skills']
];
const option={...(process.env.PORTAL_CHROMIUM&&type==='chromium'?{executablePath:process.env.PORTAL_CHROMIUM}:{}),headless:true};
const widths=type==='webkit'?[320,393,430]:[1440,320,393,430];
(async()=>{
  if(capture)await fs.mkdir(capture,{recursive:true});
  const snapshot=JSON.parse(await fs.readFile(path.join(files,'snapshot/catalog.json'),'utf8'));
  assert.equal(snapshot.gameUrl,'https://unextt.github.io/legacy-of-summoners/');
  assert.equal(snapshot.gameUrl,snapshot.installUrl);
  const browser=await ({chromium,webkit}[type]).launch(option);
  try{
    for(const width of widths){
      const mobile=width!==1440;
      const ctx=await browser.newContext(mobile?{...devices['iPhone 16'],viewport:{width,height:852},screen:{width,height:852},deviceScaleFactor:1,serviceWorkers:'block'}:
        {viewport:{width,height:960},serviceWorkers:'block'});
      try{
        const errors=[],bad=[];
        await ctx.route('**/*',async r=>{
          const u=new URL(r.request().url());
          if(!u.href.startsWith(base)){bad.push(u.href);await r.abort();return;}
          const rel=decodeURIComponent(u.pathname.slice(new URL(base).pathname.length))||'index.html';
          const p=path.resolve(files,rel);
          assert.ok(p.startsWith(files+path.sep));
          try{const body=rel==='snapshot/catalog.json'?JSON.stringify({...snapshot,gameUrl:'https://unextt.github.io/legacy-of-summoners/summoners-v010c-demo.html'}):await fs.readFile(p);await r.fulfill({body,contentType:mime[path.extname(p)]||'application/octet-stream'});}
          catch(error){bad.push(u.href+' '+error.message);await r.fulfill({status:404,body:'Missing file'});}
        });
        await ctx.route(snapshot.gameUrl,route=>route.fulfill({contentType:'text/html; charset=utf-8',body:'<title>Лаунчер игры</title><h1>Наследие призывателей</h1><p id="pwa-status">Проверяем офлайн-кэш…</p>'}));
        const page=await ctx.newPage();
        page.on('pageerror',error=>errors.push(error.message));
        await page.goto(base);
        for(const [route,title,key] of pages){
          if(route)await page.evaluate(hash=>{location.hash=hash;},'/'+route);
          const heading=page.locator('main h1');
          await heading.waitFor();
          await page.waitForFunction(t=>document.querySelector('main h1')?.textContent.replace(/\s+/g,'').includes(t.replace(/\s+/g,'')),route?title:'Наследиепризывателей');
          if(route==='build')await page.locator('#build-stats').waitFor();
          if(!route){
            const play=page.locator('.hero a[data-game-launch]');
            assert.equal(await play.getAttribute('href'),snapshot.gameUrl);
            assert.ok((await page.locator('[data-game-launch]').evaluateAll(nodes=>nodes.map(n=>n.href))).every(url=>url===snapshot.gameUrl),'All play links ignore stale catalog direct URL');
            const [gamePage]=await Promise.all([ctx.waitForEvent('page'),play.click()]);
            await gamePage.waitForURL(snapshot.gameUrl);
            if(type==='chromium'){
              await gamePage.getByRole('heading',{name:'Наследие призывателей',exact:true}).waitFor();
              assert.ok(await gamePage.evaluate(()=>opener===null));
            }
            await gamePage.close();
            assert.equal(await page.locator('.hero-platform a').getAttribute('href'),snapshot.installUrl);
            assert.match(await page.locator('.hero-copy p').innerText(),/Бесплатно/);
          }
          if(route==='classes'){
            assert.equal(await page.locator('.profession-preview > img').count(),snapshot.classes.length);
            for(const p of snapshot.classes){
              const figure=page.locator('.profession-preview > img').filter({visible:true}).and(page.getByAltText(p.name,{exact:true}));
              assert.match(await figure.getAttribute('src'),/assets\/battle-scene\/heroes\//);
              const group=page.locator('.class-panel').filter({has:page.getByRole('heading',{name:p.name,exact:true})});
              assert.equal(await group.locator('article').count(),p.specs.length);
              assert.match(await group.locator('.profession-requirement').innerText(),/JLv/);
              await group.getByRole('button',{name:'Навыки класса'}).click();
              assert.match(await page.locator('#detail-body').innerText(),/Уровень профессии/);
              await page.getByRole('button',{name:'Закрыть карточку'}).click();
            }
          }

          const isOverflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1);
          assert.equal(isOverflow,false,type+' '+width+' '+route);
          if(capture&&[1440,393].includes(width)&&(width===1440||type==='webkit')&&pages.indexOf(pages.find(x=>x[2]===key))<12){
            await page.evaluate(async()=>{
              for(const i of document.images){if(i.loading==='lazy')i.loading='eager';}
              await Promise.all([...document.images].map(i=>i.decode().catch(()=>null)));
            });
            await page.screenshot({path:path.join(capture,(width===1440?'pc':'iphone16')+'-'+key+'.png'),animations:'disabled'});
          }
        }
        await page.evaluate(()=>{location.hash='/';});
        await page.locator('.gallery button').first().waitFor();
        assert.equal(await page.locator('.gallery button').count(),5);
        assert.match(await page.locator('.gallery-note').innerText(),/Интерфейс опубликованной V/);
        await page.locator('.gallery button').nth(1).click();
        await page.locator('#detail-dialog[open] .gallery-full').waitFor();
        assert.equal(await page.locator('.gallery-full').evaluate(img=>img.decode().then(()=>img.naturalWidth)),393);
        await page.getByRole('button',{name:'Закрыть карточку'}).click();
        const navigate=async route=>{await page.evaluate(hash=>{location.hash=hash;},'/'+route);};
        await navigate('pets');
        await page.locator('[name=query]').waitFor();
        await page.locator('[data-pick="wolf"]').click();
        await page.locator('[data-pick="skel"]').click();
        await page.locator('[data-compare]').click();
        assert.match(await page.locator('#detail-body').innerText(),/Серый волк/);
        assert.match(await page.locator('#detail-body').innerText(),/Скелет/);
        await page.getByRole('button',{name:'Закрыть карточку'}).click();
        await page.locator('[name=query]').fill('древний вирм');
        assert.equal(await page.locator('#catalog-result .entry-open').count(),1);
        await page.locator('#open-search').click();
        await page.locator('#global-query').fill('древний вирм');
        await page.locator('#search-results a').filter({hasText:'Питомцы'}).first().click();
        await page.waitForFunction(()=>document.querySelector('#detail-dialog[open] #detail-title')?.textContent==='Древний вирм');
        assert.match(await page.locator('#detail-body').innerText(),/Дыхание древних/);
        await page.getByRole('button',{name:'Закрыть карточку'}).click();
        await navigate('items');
        await page.locator('[name=category]').selectOption('Крылья');
        assert.match(await page.locator('.catalog-meta').innerText(),/48/);
        await page.locator('[name=sort]').selectOption('descending');
        await page.locator('[data-pick]').first().click();
        await page.locator('[data-pick]').nth(1).click();
        await page.locator('[data-compare]').click();
        await page.locator('#detail-body table').waitFor();
        assert.match(await page.locator('#detail-body').innerText(),/Уровень расчёта крыльев/);
        await page.getByRole('button',{name:'Закрыть карточку'}).click();
        await navigate('chests');
        await page.locator('#chest-enemy').selectOption('voidwyrm');
        await page.locator('#chest-level').fill('121');
        assert.match(await page.locator('#chest-output').innerText(),/0,03/);
        await page.locator('#chest-level').fill('1');
        assert.doesNotMatch(await page.locator('#chest-output').innerText(),/0,03/);
        await navigate('build');
        await page.locator('#build-stats').waitFor();
        await page.locator('[name=level]').fill('100');
        await page.locator('[name=level]').press('Tab');
        await page.locator('[name=path]').selectOption('warrior');
        await page.locator('[name=spec]').selectOption('guardian');
        await page.locator('[name=gear-weapon-id]').selectOption('blade');
        await page.getByText('Питомец и дополнительные бонусы',{exact:true}).click();
        await page.locator('[name=pet]').selectOption('wolf');
        await page.locator('[name=boss]').selectOption('guard');
        const attack=await page.locator('[data-stat=atk] td').first().innerText();
        assert.notEqual(attack,'10');
        assert.notEqual(await page.locator('[data-stat=petAttack] td').first().innerText(),'—');
        await page.locator('#copy-build').click();
        assert.equal(await page.locator('[data-stat=atk] td').nth(1).innerText(),attack);
        await page.locator('[data-tab="1"]').click();
        await page.locator('[name=gear-weapon-id]').selectOption('staff');
        assert.notEqual(await page.locator('[data-stat=atk] td').nth(1).innerText(),attack);
        assert.deepEqual(await page.evaluate(()=>Object.keys(localStorage)),[]);
        assert.equal(await page.locator('footer [data-game-launch]').getAttribute('href'),snapshot.gameUrl);
        assert.deepEqual(errors,[]);
        assert.deepEqual(bad,[]);
        console.log('PASS '+type+' '+width+' px | '+pages.length+' sections, game launch, profession artwork, search, comparisons, calculator, isolated storage');
      }finally{await ctx.close();}
    }
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
