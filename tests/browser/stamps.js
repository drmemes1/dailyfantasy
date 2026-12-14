const {open, home} = require('./lib');
module.exports = [['Trip stamps and silly sound limits', async (b,U,c) => {
  const p=await open(b,U,'?sim=sample&flags=surprises,economy',{viewport:{width:390,height:844},reducedMotion:'reduce'});
  try {
    await home(p);
    const state=await p.evaluate(async()=>{
      const X=await GrooEngine.loadSurprises();
      const stage=document.querySelector('#game');
      X.stamp(stage,'bridge','<b>Bridge</b>');
      X.stamp(stage,'bridge','<b>Bridge</b>');
      const badge=stage.querySelector('.trip-stamp');
      return [X.album(),badge.querySelector('strong').textContent,badge.querySelectorAll('b').length,stage.querySelectorAll('.trip-stamp').length];
    });
    c.ok(state[0].length===1 && state[0][0].count===2 && !JSON.stringify(state[0]).includes('<b>'),'album totals by category without place names');
    c.ok(state[1]==='<b>Bridge</b>' && !state[2] && state[3]===1,'one stamp at a time and place labels stay plain text');
    const hatch=await p.evaluate(async()=>{
      const X=await GrooEngine.loadSurprises(),stage=document.querySelector('#game');
      const find=()=>X.stamp(stage,'park','Park');
      const before=X.buddies().friends.length;
      find();
      const first=stage.querySelector('.hatch strong')?.textContent;
      for(let i=0;i<8;i++)find();
      X.equipBuddy(8);
      return [before,first,X.buddies().friends.length,X.buddies().selected];
    });
    c.ok(hatch.join('|')==='0|Sprig joined the ride!|3|2','every three finds hatch a new buddy, capped at three');
    await p.click('#opengarage');
    await p.click('#ride-buddies button:first-child');
    await p.waitForSelector('#ride-buddies button:first-child[aria-pressed="true"]');
    c.ok(await p.evaluate(()=>Array.from(document.querySelectorAll('#ride-buddies img')).every(i=>i.naturalWidth>0) && document.querySelector('#next .buddy b').textContent==='Sprig'),'art loads and Garage equips the chosen travel buddy');
    c.ok((await p.innerText('#trip-stamps')).includes('Bridge × 2'),'garage shows this ride’s stamps');
    const balance=()=>p.evaluate(()=>Groo.engine.wallet.balance());
    c.ok(await balance()===16,'three hatch bonuses earned once each');
    await p.click('[data-gear=scarf]');
    c.ok(await balance()===16,'trying an outfit is free');
    await p.click('[data-gear=scarf]');
    await p.waitForSelector('[data-gear=scarf][aria-pressed=true]');
    await p.click('[data-gear=scarf]');
    await p.click('[data-wrap=fern]');
    c.ok(await balance()===13,'wearing again and equipping an earned wrap costs nothing');
    await p.reload(); await home(p);
    await p.click('#opengarage');
    await p.waitForSelector('[data-gear=scarf][aria-pressed=true]');
    c.ok(await p.evaluate(()=>{
      const b=GrooSurprises.buddies();
      return b.selected===0 && b.friends.length===3 && Cars.ride().wrap==='fern' && Groo.engine.wallet.balance()===13;
    }),'garage restores selected buddy, outfit, stars and wrap before departure');
    await p.click('#garageBack');
    const results=await p.evaluate(async()=>{
      const X=await GrooEngine.loadSurprises(), ctx=new AudioContext();
      let time=0, quiet=false, guiding=false, silly=true;
      let beat, sounds=0;
      const osc=ctx.createOscillator.bind(ctx);
      ctx.createOscillator=()=>{sounds++;return osc()};
      X.start({now:()=>time,rand:()=>.2,energy:()=>'calm',quiet:()=>quiet,guiding:()=>guiding,silly:()=>silly,
        items:()=>Content.query('beat').filter(i=>i.data.kind==='world'||(i.data.kind==='gag'&&(i.data.sound!=='fart'||i.id==='gag-fart2'))),questions:()=>false,riders:()=>[],
        stage:document.querySelector('#game'),audio:()=>ctx,clip:async()=>{},say:()=>{},miles:()=>0,
        encounters:{register:m=>{if(m.kind==='beat')beat=m}},bus:{on:()=>{}},games:{chestNow:()=>null,on:()=>false}});
      const due=()=>!!beat.check(time);
      time=65000;quiet=true;const a=due();quiet=false;guiding=true;const b=due();guiding=false;silly=false;const d=due();silly=true;
      const ready=due();
      if (ready) await beat.run(beat.check(time));
      time+=299999;const early=due();time++;const later=due();
      await ctx.close();return [X.album().length,a,b,d,ready,early,later,sounds];
    });
    c.ok(results[0]===0,'no saved trip stamp history');
    c.ok(!results[1]&&!results[2]&&!results[3],'no fart in quiet time, during guidance or with silly sounds off');
    c.ok(results[4]&&!results[5]&&results[6]&&results[7]===4,'two-part sound plays locally and waits five minutes before repeating');
    c.ok(!p.errs.length,'no script errors '+p.errs.join(' ').slice(0,160));
  } finally { await p.close(); }
}]];
