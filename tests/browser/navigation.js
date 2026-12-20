const {open, home} = require('./lib');
module.exports = [['trip GPS consent and cleanup', async (b,U,c) => {
  const calls=[];
  const p=await open(b,U,'',{before:async page=>{
    await page.route('https://photon.komoot.io/**', r=>{
      calls.push(r.request().url());
      return r.fulfill({json:{features:[{properties:{name:'Example Pier'},geometry:{coordinates:[-122.4743,37.812]}}]}});
    });
    await page.route('https://routing.openstreetmap.de/**', r=>{
      calls.push(r.request().url());
      const steps=[{maneuver:{type:'depart'},duration:90,geometry:{coordinates:[[-122.4743,37.8063],[-122.4743,37.812]]}},
        {maneuver:{type:'arrive'},duration:0,geometry:{coordinates:[[-122.4743,37.812]]}}];
      return r.fulfill({json:{routes:[{legs:[{steps}]}]}});
    });
  }});
  try {
    await home(p); await p.click('#directions'); await p.fill('#destination','Example Pier');
    await p.press('#destination','Enter');
    c.ok(!calls.length && await p.isDisabled('.fr-form .go'),'no requests before opt-in');
    await p.check('#gpsconsent');await p.click('.fr-form .go');
    await p.click('.fr-form .fr-link',{timeout:5000});
    await p.getByText('Start guided ride').click({timeout:12000});
    await p.waitForFunction(()=>document.querySelector('#guidance')?.textContent.includes('ETA'),null,{timeout:20000});
    c.ok(calls.length===2 && !calls[0].includes('37.806') && !calls[1].includes('Example'),'only search text to Photon and coordinates to OSRM');
    await p.click('#menubtn');await p.click('#endroute');
    c.ok(!await p.$('#guidance') && !await p.$('#destination') && !await p.evaluate(()=>JSON.stringify(localStorage).includes('Example Pier')),'end clears guidance and destination');
    c.ok(await p.isVisible('#game #map-destination'),'destination search sits on the parked map');
    await p.click('#map-destination');
    c.ok(!await p.isChecked('#gpsconsent') && !await p.inputValue('#destination'),'in-game GPS starts fresh');
    await p.fill('#destination','Example Pier');
    await p.check('#gpsconsent');
    await p.waitForSelector('#game #place-0');
    const field=await p.locator('#destination').boundingBox(), list=await p.locator('#gps-options').boundingBox();
    c.ok(list.y>=field.y+field.height && list.y<field.y+field.height+15 && !await p.$('dialog[open]'),'matches drop directly below the map field without opening a dialog');
    await p.click('#place-0');
    await p.getByText('Start guided ride').click();
    await p.waitForSelector('#guidance');
    c.ok(calls.length===4 && !await p.isVisible('#ridegps') && !await p.$('#destination'),'parked GPS starts guidance in the same ride');
    await p.click('#menubtn');await p.click('#endroute');
    await p.click('#ridegps');await p.fill('#destination','Example Pier');
    await p.evaluate(()=>E.world.push({lat:pos.la,lon:pos.lo,speed:12,heading:90,accuracy:7,at:T()}));
    c.ok(!await p.$('#destination') && !await p.isVisible('#ridegps') && !p.errs.length,'motion dismisses planning and locks GPS controls');
    calls.length=0;
    await p.reload();await home(p);
    await p.evaluate(()=>{window.carReads=0;window.GrooTeslaImport=()=>async()=>{
      window.carReads++;return {lat:37.812,lon:-122.4743,destination:'Mock destination'};
    };});
    await p.click('#directions');
    c.ok(!await p.isChecked('#gpsconsent') && !await p.inputValue('#destination') && calls.length===0,'consent and destination reset');
    const useCar=p.getByText('Use Tesla destination');
    c.ok(!await useCar.count()&&!await p.evaluate(()=>window.carReads),'linked car is never queried on open');
    await p.check('#gpsconsent');await useCar.click();
    await p.getByText('Start guided ride').waitFor({timeout:12000});
    c.ok(await p.evaluate(()=>window.carReads===1)&&calls.length===1&&calls[0].includes('routing.openstreetmap.de')&&!calls[0].includes('Mock'),'explicit import previews coordinates without searching for the name');
  } finally {await p.close();}
}]];
module.exports.push(['Garage wrap purchase',async(b,U,c)=>{
  const p=await open(b,U,'?sim=park&flags=economy',{viewport:{width:390,height:844}});
  p.setDefaultTimeout(8000);
  try {
    await home(p);
    await p.evaluate(()=>Groo.engine.wallet.apply({rewardKey:'test-stars',amount:18,reason:'discovery',ref:'test'}));
    await p.click('#opengarage');
    const balance=()=>p.evaluate(()=>Groo.engine.wallet.balance());
    await p.click('[data-wrap=aurora]');await p.click('[data-wrap=aurora]');
    c.ok(await balance()===18,'insufficient stars cannot buy a wrap');
    await p.click('[data-wrap=sunburst]');
    c.ok(await balance()===18,'preview is free');
    await p.click('[data-wrap=sunburst]');
    c.ok(await balance()===3 && await p.evaluate(()=>Cars.ride().wrap==='sunburst'),'confirmed purchase equips and spends once');
    await p.click('[data-wrap=""]');await p.click('[data-wrap=sunburst]');
    c.ok(await balance()===3,'re-equipping is free');
    await p.reload();await home(p);
    c.ok(await p.evaluate(()=>Cars.ride().wrap==='sunburst') && await balance()===3 && !p.errs.length,'wrap and balance survive reload ' + p.errs.join(' '));
  } finally {await p.close();}
}]);
module.exports.push(['Direct touch map',async(b,U,c)=>{
 const p=await open(b,U,'?sim=park&speed=2&energy=calm',{hasTouch:true,viewport:{width:390,height:844}});
 try{
   await home(p);await p.click('#play');
   await p.waitForFunction(()=>WorldMap.gl()?.dragPan.isEnabled() && !Groo.engine.session.busy(),null,{timeout:65000});
   c.ok(!await p.$('#askbtn,#explorebtn,#ask,#mask'), 'no Ask or Explore control');
   const cd=await p.context().newCDPSession(p);
   const send=(type,xs)=>cd.send('Input.dispatchTouchEvent',{type,touchPoints:xs.map((x,id)=>({x,y:360,id}))});
   const centre=await p.evaluate(()=>WorldMap.centre());
   await send('touchStart',[100]);for(const x of [125,155,190,220]) await send('touchMove',[x]);await send('touchEnd',[]);
   await p.waitForTimeout(700);
   const after=await p.evaluate(()=>WorldMap.centre());
   c.ok(await p.isVisible('#backcar') && Math.abs(after.lon-centre.lon)+Math.abs(after.lat-centre.lat)>.00001,'one finger moves the map');
   await send('touchStart',[150,240]);for(const x of [55,75,100,130])await send('touchMove',[195-x,195+x]);await send('touchEnd',[]);
   await p.waitForTimeout(800);
   c.ok(await p.evaluate(z=>WorldMap.centre().zoom>z+.2,after.zoom),'pinch spreads to zoom');
   c.ok(await p.evaluate(()=>{E.world.push({lat:pos.la,lon:pos.lo,speed:12,heading:90,accuracy:7,at:T()});return !S.exploring()&&!WorldMap.gl().dragPan.isEnabled();}),'motion locks gestures and resumes following');
   c.ok(!p.errs.length,'no script errors '+p.errs.join(' ').slice(0,140));
 }finally{await p.close();}
}]);

module.exports.push(['Car launch with a pending mic and missing returning greeting',async(b,U,c)=>{
  const p=await open(b,U,'',{before:p=>p.addInitScript(()=>{
    navigator.mediaDevices.getUserMedia=()=>new Promise(()=>{});
    const start=AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start=function(...args){
      if(this.buffer?.duration>1 && this.context.state==='running')window.heard=true;
      return start.apply(this,args);
    };
  })});
  try{
    await home(p);
    await p.route('**/audio/w_early1.*',r=>r.fulfill({status:404}));
    await p.evaluate(()=>{const old=window.clip;window.clip=id=>old(id.startsWith('w_first')?'w_early1':id);});
    const files=[];p.on('request',r=>files.push(new URL(r.url()).pathname));
    await p.click('#play');
    await p.waitForFunction(()=>window.heard && Groo.engine.world.status().usable,null,{timeout:30000});
    c.ok(files.some(f=>f.includes('/audio/w_first1.')),'a real recording plays while mic permission remains pending');
    c.ok(!p.errs.length,'launch errors '+p.errs.join(' ').slice(0,150));
  }finally{await p.close();}
}]);
module.exports.push(['Driving away from Home starts a passive ride',async(b,U,c)=>{
  const p=await open(b,U,'',{before:p=>p.addInitScript(()=>{
    navigator.mediaDevices.getUserMedia=()=>{window.askedForMic=true;return new Promise(()=>{});};
  })});
  try{
    await home(p);
    for(let i=1;i<=12&&!await p.isVisible('#game');i++){
      await p.context().setGeolocation({latitude:37.8063+.00005*i,longitude:-122.4743,accuracy:6});
      await p.waitForTimeout(500);
    }
    await p.waitForSelector('#game',{timeout:10000});
    await p.waitForFunction(()=>!!window.Groo.engine.world.fix(),null,{timeout:20000});
    c.ok(await p.evaluate(()=>!window.askedForMic && !document.querySelector('#guidance') && document.querySelector('#parkwait').hidden && !document.querySelector('#game.parked')),'motion starts a ride without mic, route or setup controls');
  }finally{await p.close();}
}]);

module.exports.push(['Answer timing and interrupted prompts',async(b,U,c)=>{
  const p=await open(b,U,'?sim=none&flags=-onDeviceListening');
  try{
    await home(p);
    const result=await p.evaluate(async()=>{
      // Exercise the actual page helpers without ever opening a microphone.
      await GrooEngine.loadTogether();
      const start=performance.now();
      await listen(350);
      const elapsed=performance.now()-start;
      let plays=0, speaking=false, overlap=false;
      ctx={state:'running'};
      guidance={speaking:()=>speaking,remove:()=>{}};
      player={play:async buf=>{
        if(speaking || !buf.byteLength)overlap=true;
        structuredClone(buf,{transfer:[buf]}); // Web Audio detaches its input
        if(++plays===1){turnCount++;speaking=true;setTimeout(()=>{speaking=false},120);}
      }};
      await playBuf(new ArrayBuffer(20));
      guidance=null;
      return {elapsed,plays,overlap};
    });
    c.ok(result.elapsed>=320 && result.elapsed<3000,'mic-off wait respects the requested answer window');
    c.ok(result.plays===2 && !result.overlap,'a recorded prompt resumes once, after the spoken turn');
  }finally{await p.close();}
}]);

module.exports.push(['Consent-gated destination autocomplete',async (b,U,c)=>{
  const calls=[];
  const p=await open(b,U,'?flags=-onDeviceListening',{viewport:{width:390,height:844},before:async page=>{
    await page.route('https://photon.komoot.io/**',r=>{
      const u=new URL(r.request().url());
      calls.push(u.searchParams.get('q'));
      const features=['Pier 39','Pier 39','Pier 41'].map(name=>({properties:{name,city:'San Francisco',state:'California'},geometry:{coordinates:[-122.41,37.81]}}));
      return r.fulfill({json:{features}});
    });
  }});
  try{
    await home(p);await p.click('#directions');
    await p.fill('#destination','Pier');await p.waitForTimeout(550);
    c.ok(!calls.length,'typing without consent sends nothing');
    await p.check('#gpsconsent');
    await p.fill('#destination','Pier 3');await p.fill('#destination','Pier 39');
    await p.waitForSelector('#place-0');
    c.ok(calls.join()==='Pier 39' && await p.locator('#gps-options button').count()===2,'one request after typing stops, duplicates removed');
    await p.press('#destination','ArrowDown');
    c.ok(await p.getAttribute('#destination','aria-activedescendant')==='place-0','keyboard highlights the first result');
    await p.press('#destination','Escape');
    c.ok(!await p.isVisible('#gps-options'),'Escape closes the dropdown');
    await p.fill('#destination','Pier 41');await p.uncheck('#gpsconsent');await p.waitForTimeout(1250);
    c.ok(calls.length===1&&!p.errs.length,'revoking consent cancels a queued search');
  }finally{await p.close();}
}]);

module.exports.push(['Falcon overhead art keeps the full wings',async (b,U,c)=>{
  const p=await open(b,U,'?sim=park&flags=-onDeviceListening');
  try{
    await home(p);
    await p.click('#opengarage');
    await p.click('[data-id=falcon]');
    await p.waitForFunction(()=>document.querySelector('#topCar').width===360&&document.querySelector('#topCar').height===360);
    const bounds=await p.evaluate(()=>{
      const el=document.querySelector('#topCar'),g=el.getContext('2d');
      const pixels=g.getImageData(0,0,360,360).data;
      let top=360,bottom=0;
      for(let i=3;i<pixels.length;i+=4)if(pixels[i]>128){
        const y=Math.floor(i/1440);
        top=Math.min(top,y);bottom=Math.max(bottom,y);
      }
      return [top,bottom,document.querySelectorAll('.vehicle-tile').length,Cars.SHAPES.filter(s=>s.status==='ready').length];
    });
    c.ok(bounds[0]>5&&bounds[1]<355&&bounds[1]-bounds[0]>260,'Falcon has space at both tips and full wingspan');
    c.ok(bounds[2]===bounds[3]&&!p.errs.length,'all ready vehicle previews use the paint renderer');
  }finally{await p.close();}
}]);

module.exports.push(['Parked menu retries a blocked mic and returns home',async(b,U,c)=>{
  const p=await open(b,U,'?flags=-onDeviceListening',{before:p=>p.addInitScript(()=>{
    const get=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    window.micCalls=0;
    navigator.mediaDevices.getUserMedia=o=>++window.micCalls===1?
      Promise.reject(new DOMException('blocked','NotAllowedError')):get(o);
  })});
  try{
    await home(p);await p.click('#play');
    await p.click('#menubtn');
    c.ok((await p.innerText('#micreason')).includes('access blocked'),'explains blocked microphone access');
    await p.click('#micretry');
    await p.waitForFunction(()=>mic?.active());
    c.ok(await p.evaluate(()=>window.micCalls===2&&!micPending),'parked retry opens the mic in this ride');
    await p.click('#mainmenu');await p.click('#staygame');
    c.ok(await p.isVisible('#game')&&await p.evaluate(()=>mic.active()),'cancel leaves ride running');
    await p.click('#menubtn');await p.click('#mainmenu');
    await Promise.all([p.waitForEvent('load'),p.click('#leavegame')]);
    await p.waitForSelector('#play');
    c.ok(await p.isVisible('#grownups')&&await p.evaluate(()=>!window.micCalls),'returns to Home without requesting the mic again');
    c.ok(!p.errs.length,'no microphone or menu errors '+p.errs.join(' ').slice(0,120));
  }finally{await p.close();}
}]);

module.exports.push(['Town stories stay local and do not repeat',async(b,U,c)=>{
  const p=await open(b,U,'?flags=-onDeviceListening');
  try{
    await home(p);
    const result=await p.evaluate(async()=>{
      await GrooEngine.loadTogether();
      const pack=await (await fetch('content/landmarks.json')).json();
      const point=pack.places.find(l=>l.name==='Mindowaskin Park');
      const town={name:'Westfield',lat:point.lat,lon:point.lon};
      const story=townStory(town,pack.places);
      const unknown={name:'Example',lat:0,lon:0};
      const noMatch=townStory(unknown,pack.places);
      const river=townStory({...unknown,water:'Example River'},pack.places);
      // Simulate two encounters while another town is currently on the map.
      const read=[];
      here.town='Other town';
      reader={readPrompt:async text=>{read.push(text);return true}};
      sparkle=async()=>{};
      Together.spotted=()=>{};
      townPack=Promise.resolve(pack);
      await spyMoment('town',town);
      await spyMoment('town',town);
      return {story,noMatch,river,read,stored:JSON.stringify(E.saved.get('places'))};
    });
    c.ok(result.story?.text.includes('Mindowaskin Park')&&result.story.text.includes('Westfield'),'nearby published town fact');
    c.ok(!result.noMatch&&result.river?.text.includes('Example River'),'no invented matches or remote town lookups');
    c.ok(result.read.length===1&&result.read[0]===result.story.text,'one telling even when queued or encountered twice');
    c.ok(!/Westfield|mindowaskin/i.test(result.stored)&&!await p.$('.town-copy'),'no saved town history or lingering caption');
  }finally{await p.close();}
}]);

module.exports.push(['road scenery earns a stamp without a spoken label or chime',async(b,U,c)=>{
  const p=await open(b,U,'?sim=park&flags=-onDeviceListening');
  try{
    await home(p);
    const result=await p.evaluate(async()=>{
      await GrooEngine.loadTogether();
      const clips=[],cues=[];
      window.clip=async id=>clips.push(id);
      window.GrooSurprises={stamp:()=>{},inspire:kind=>cues.push(kind)};
      const before=spotted;
      await spyMoment('forest');
      await spyMoment('forest');
      return {clips,cues,count:spotted-before};
    });
    c.ok(!result.clips.length&&result.count===1&&result.cues.join()==='forest','two nearby woods inspire a single activity with no filler');
    c.ok(!p.errs.length,'scenery has no script errors');
  }finally{await p.close()}
}]);

module.exports.push(['Auto ride microphone reuses only an explicit device opt-in and an existing grant',async(b,U,c)=>{
  const p=await open(b,U,'',{permissions:['geolocation','microphone'],before:p=>p.addInitScript(()=>{
    const request=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    window.inputs=[];
    navigator.mediaDevices.getUserMedia=async opts=>{
      const stream=await request(opts);
      inputs.push(stream.getAudioTracks()[0]);
      return stream;
    };
  })});
  try{
    await home(p);await p.click('#grownups');
    c.ok(await p.getAttribute('#automic','aria-checked')==='false','automatic access defaults off');
    await p.click('#automic');
    await p.waitForFunction(()=>inputs[0]?.readyState==='ended');
    await p.click('#micon');await p.click('#micon');
    c.ok(await p.getAttribute('#automic','aria-checked')==='false','switching off the master mic clears auto access');
    await p.click('#automic');await p.waitForFunction(()=>inputs[1]?.readyState==='ended');
    await p.reload();await home(p);
    c.ok(await p.evaluate(()=>!inputs.length&&E.saved.get('autoMic')==='on'),'preference persists without opening the mic on Home');
    for(let i=1;i<=12&&!await p.isVisible('#game');i++){
      await p.context().setGeolocation({latitude:37.8063+.00005*i,longitude:-122.4743,accuracy:6});
      await p.waitForTimeout(500);
    }
    await p.waitForFunction(()=>passiveRide&&mic?.active(),null,{timeout:15000});
    c.ok(await p.evaluate(()=>inputs.length===1&&!heyPass()&&!guidance),'auto ride has one mic and no voice pass or route');
    const result=await p.evaluate(async()=>{
      Object.defineProperty(document,'hidden',{value:true,configurable:true});
      document.dispatchEvent(new Event('visibilitychange'));
      const released=!mic&&inputs[0].readyState==='ended';
      delete document.hidden;
      const original=navigator.permissions.query.bind(navigator.permissions);
      for(const state of ['prompt','denied',null]){
        navigator.permissions.query=async()=>{if(!state)throw Error('unsupported');return {state}};
        await reconnectAutoMic();
      }
      navigator.permissions.query=original;
      return released&&inputs.length===1;
    });
    c.ok(result,'hiding the ride releases the mic and missing grants never prompt');
    await p.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
    await p.waitForFunction(()=>mic?.active()&&inputs.length===2);
    c.ok(!p.errs.length,'visible ride reconnects without script errors '+p.errs.join(' '));
  }finally{await p.close();}
}]);

module.exports.push(['manual backup search after place lookup fails',async(b,U,c)=>{
  const calls=[];
  const p=await open(b,U,'',{before:async page=>{
    await page.route('https://photon.komoot.io/**',r=>r.fulfill({status:503,json:{}}));
    await page.route('https://nominatim.openstreetmap.org/**',r=>{
      calls.push(new URL(r.request().url()));
      return r.fulfill({json:[{display_name:'Pure Hockey, Exampletown',lon:'-122.47',lat:'37.8'}]});
    });
  }});
  try{
    await home(p);await p.click('#directions');await p.fill('#destination','pure hockey');
    await p.check('#gpsconsent');await p.click('.fr-form .go');
    const backup=p.getByText('Search OpenStreetMap instead');
    await backup.waitFor({timeout:6000});
    c.ok(!calls.length,'backup waits for explicit selection');
    await backup.click();await p.waitForSelector('#place-0',{timeout:6000});
    c.ok(calls.length===1 && calls[0].searchParams.get('q')==='pure hockey' &&
      !calls[0].search.includes('37.806') && (await p.innerText('#place-0')).includes('Pure Hockey'),
      'manual backup returns business matches without sending GPS');
  }finally{await p.close()}
}]);

module.exports.push(['Crew designs preview without spending and unlock with distinct games',async(b,U,c)=>{
  const p=await open(b,U,'?sim=park&flags=economy#crew');
  try{
    await home(p);
    await p.evaluate(()=>{
      const m=E.saved.get('minigames');
      E.saved.set('minigames',{...m,sets:{...m.sets,crew:['bingo','alien','rather']}});
    });
    const before=await p.evaluate(()=>[E.wallet.balance(),Cars.ride().wrap]);
    await p.click('#opengarage');
    await p.click('[data-crew-wrap=skyline]');
    c.ok(!await p.isVisible('#wear-crew')&&await p.evaluate(()=>Cars.ride().wrap)===before[1],'locked skyline preview leaves the car alone');
    await p.click('[data-crew-wrap=harbor]');
    await p.click('#wear-crew');
    await p.reload();await home(p);
    c.ok(await p.evaluate(()=>Cars.ride().wrap==='harbor')&&await p.evaluate(()=>E.wallet.balance())===before[0],'earned paint persists without spending');
    c.ok(!p.errs.length,'crew garage has no script errors');
  }finally{await p.close();}
}]);
