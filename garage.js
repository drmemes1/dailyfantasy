// garage.js: the "Pick your ride" screen, shown only before the trip while parked. Not a start-up script: front.js
// fetches it the first time the garage opens (RULES.md section 2, Start-up code), and it sets window.GrooGarage. The screen itself is
// src/screens/Garage.tsx, loaded with the other parked screens; this file gives it the rides and keeps the rules.
// Stars: a ride with a price is bought once from the star shop (shop.js), with a second tap to be sure. Spending stays
// behind the economy flag until prizes and upgrades are built out; the ride the family already uses is never taken away.
window.GrooGarage = (() => {
  let onStart = () => {}, onBack = null, onTrip = false;
  const spendOn = () => Flags.on('economy');
  const wraps = [
    { id:'comet', name:'Comet stripes', price:8, swatch:'linear-gradient(110deg,#4963de 32%,white 32% 40%,#4963de 40% 46%,white 46% 54%,#4963de 54%)' },
    { id:'sunburst', name:'Sunburst', price:15, swatch:'linear-gradient(110deg,#ff3872,#ff7622,#ffdc45)' },
    { id:'aurora', name:'Aurora', price:25, swatch:'linear-gradient(110deg,#33fbd0,#349afa,#834beb,#fe8af6)' },
  ].map(w=>({...w,kind:'upgrade'}));
  const gear = [
    {id:'scarf',name:'Cherry scarf',price:3},
    {id:'specs',name:'Sun shades',price:6},
    {id:'pilot',name:'Flight goggles',price:10}
  ].map(g=>({...g,kind:'prize'}));
  const buddyWraps=[
    {id:'fern',swatch:'linear-gradient(130deg,#126758 50%,#a6f068 50%)'},
    {id:'ember',swatch:'linear-gradient(165deg,#932542 50%,#ffb433 50%)'},
    {id:'midnight',swatch:'radial-gradient(#87dcff 15%,#22285d 17%)'}
  ];
  const earned = () => ['guardian','flint','orbit'].every(id=>E.saved.get('minigames').sets?.guardians?.includes(id));
  const rewardWrap={id:'grove',name:'Guardian stripe',price:0,swatch:'linear-gradient(110deg,#135547 40%,#f9cb62 40% 55%,#135547 55%)',owned:true};
  let shop = null;   // the star shop (shop.js), fetched the first time the garage opens
  const owns = (s, ride) => !spendOn() || s.id === ride.shape || shop.owns('ride', s.id);
  const buy = id => shop.buy('ride', id).ok;

  async function draw() {
    const [ui, , m, X] = await Promise.all([GrooEngine.loadScreens(), Cars.load(), GrooEngine.loadShop(),
      Flags.on('surprises') ? GrooEngine.loadSurprises().catch(()=>null) : null]);
    const buddies=X?.buddies();
    const rewards=buddyWraps.flatMap((item,i)=>{
      const f=buddies?.friends[i];
      return f?.bond===3?[{...item,name:f.wrap,owned:true,price:0}]:[];
    });
    const crew=Cars.crewWraps?.()||[];
    const finishes=(Cars.crewFinishes||[]).map(w=>({...w,price:0,owned:crew.includes(w)}));
    if(E.saved.get('minigames').sets?.orbit?.includes('champion'))
      rewards.push({id:'podium',name:'Orbit champion',price:0,owned:true,swatch:'linear-gradient(135deg,#16435b 35%,#ffe07a 35% 42%,#20dbc0 42%)'});
    shop = shop || m.createShop({ wallet: E.wallet, items: () => Cars.SHAPES.map(s => ({ id: s.id, kind: 'ride', name: s.name, price: s.price || 0, status: s.status })).concat(wraps,gear) });
    const ride = Cars.ride();
    ui.garage(document.getElementById('garage'), {
      shapes: Cars.SHAPES.map(s => ({ id: s.id, name: s.name, kind: s.kind, soon: s.status === 'soon', price: s.price || 0, img: Cars.DIR + s.id + '-side.png', locked: !owns(s, ride) })),
      paints: Cars.PAINTS, ride, places: E.saved.get('places'), hasDrawing: !!Cars.drawing(), stars: E.wallet.balance(), canSpend: spendOn(),
      mystery: E.saved.get('minigames').sets?.mystery || [],
      trophies: E.saved.get('minigames').sets||{},
      box: Flags.on('chestGames') ? E.saved.get('minigames').sets?.box || [] : undefined,
      buddies,
      gear: spendOn() && buddies?.selected>=0 ? gear.map(g=>({...g,owned:shop.owns('prize',g.id),src:X.previewGear(buddies.selected,g.id)})) : [],
      onGear: id=>{
        if(!spendOn()||!X||buddies.selected!==X.buddies().selected)return false;
        if(id&&!shop.owns('prize',id)&&!shop.buy('prize',id).ok)return false;
        const ok=X.equipGear(buddies.selected,id);
        draw();return ok;
      },
      onBuddy: i=>{window.GrooSurprises?.equipBuddy(i);draw();},
      stamps: window.GrooSurprises?.album() || [],
      paint: Cars.paint,
      wraps: spendOn() ? wraps.map(w=>({...w,owned:shop.owns('upgrade',w.id)})).concat(earned()?[rewardWrap]:[],rewards,finishes) : rewards.concat(finishes),
      onWrap: id => {
        if(finishes.some(w=>w.id===id&&!w.owned))return false;
        if(id&&!crew.some(w=>w.id===id)&&!rewards.some(w=>w.id===id)){
          if(!spendOn() || (id==='grove'?!earned():!shop.owns('upgrade',id)&&!shop.buy('upgrade',id).ok))return false;
        }
        Cars.save({...Cars.ride(),wrap:id}); draw(); return true;
      },
      onRide: r => { Cars.save(r); draw(); },
      onUnlock: () => {
        if(typeof ctx!=='undefined' && ctx)window.GrooSurprises?.awardSound(ctx,'vehicle');
      },
      onBuy: id => { const ok = buy(id); draw(); return ok; },
      onDrawing: url => !!Cars.saveDrawing(url),
      onStart: () => onStart(), startLabel: onTrip ? 'Back to the map' : 'Start the trip',
      onBack: onBack && (() => { document.getElementById('garage').style.display = 'none'; onBack(); }),
    });
  }
  async function show(trip = false) {   // trip: opened from the map while parked, during the trip
    onTrip = trip;
    if (Flags.on('welcomeTiers')) GrooEngine.loadWelcome().then(w => w.tour('garage'), () => {});   // what each rider has seen
    const g = document.getElementById('garage'); g.style.display = 'block'; g.classList.toggle('ontrip', trip);
    await draw();
  }
  // During the trip: the parked menu opens the garage (index.html), with "Back to the map" instead of
  // "Start the trip". It closes the moment the car moves.
  const close = () => { const g = document.getElementById('garage'); g.style.display = 'none'; g.classList.remove('ontrip'); };
  const trip = back => { onStart = back; onBack = null; return show(true); };
  return { show, startWith: f => { onStart = f; }, backTo: f => { onBack = f; }, trip, close };
})();
