// garage.js: the "Pick your ride" screen, shown only before the trip while parked. The screen itself is
// src/screens/Garage.tsx, loaded with the other parked screens; this file gives it the rides and keeps the rules.
// Groo Gems (economy flag): a ride with a price is bought once, with a second tap to be sure. The ride the family already
// uses is never taken away. Gems are only ever earned for cards and kindness.
const Garage = (() => {
  let onStart = () => {}, onBack = null;
  const gemsOn = () => Flags.on('economy');
  const owns = (s, ride) => !gemsOn() || !s.price || s.id === ride.shape || E.wallet.bought().includes('ride:' + s.id);
  const buy = id => {
    const s = Cars.SHAPES.find(x => x.id === id);
    return !!s && E.wallet.apply({ rewardKey: 'buy:ride:' + s.id, amount: -s.price, reason: 'purchase', ref: 'ride:' + s.id }).ok;
  };

  async function draw() {
    const [ui] = await Promise.all([GrooEngine.loadScreens(), Cars.load()]);
    const ride = Cars.ride();
    ui.garage(document.getElementById('garage'), {
      shapes: Cars.SHAPES.map(s => ({ id: s.id, name: s.name, kind: s.kind, soon: s.status === 'soon', price: s.price || 0, img: Cars.DIR + s.id + '-side.png', locked: !owns(s, ride) })),
      paints: Cars.PAINTS, ride, hasDrawing: !!Cars.drawing(), gems: gemsOn() ? E.wallet.balance() : null,
      paint: Cars.paint,
      onRide: r => { Cars.save(r); draw(); },
      onBuy: id => { const ok = buy(id); draw(); return ok; },
      onDrawing: url => !!Cars.saveDrawing(url),
      onStart: () => onStart(),
      onBack: onBack && (() => { document.getElementById('garage').style.display = 'none'; onBack(); }),
    });
  }
  async function show() {
    document.getElementById('garage').style.display = 'block';
    await draw();
  }
  return { show, startWith: f => { onStart = f; }, backTo: f => { onBack = f; } };
})();
