// Standalone, parked practice. No rider data, wallet, live synthesis, microphone or GPS.
import './ride.css';
import { createClock } from '../engine/clock';
import { routeSimulator } from '../engine/world/providers';
import { clipPlayer, type ClipPlayer } from '../engine/voice/smooth';
import { chestArt, prizeArt } from '../surprises/reveal-art';

declare const Cars: { paint(shape: string, view: string, colour: string): Promise<HTMLCanvasElement> };
declare const Tiles: { init(world: unknown): void };
declare const WorldMap: {
  init(container: HTMLElement, world: unknown): Promise<string | null>;
  follow(lat: number, lon: number, bearing: number | null, mph: number): void;
  turn(bearing: number | null): number;
};
const get = (selector: string) => document.querySelector<HTMLElement>(selector)!;
const questions = [
  { key: 't-bdb59f23', art: 'cow', text: 'What sound does a cow make?', options: ['Moo', 'Quack', 'Woof'], fact: 'Cows moo to talk to each other.' },
  { key: 't-acb1e73e', art: 'car', text: 'How many wheels does a car have?', options: ['Four', 'Two', 'Six'], fact: 'One, two, three, four wheels.' },
  { key: 't-48f3f39b', art: 'sky', text: 'What color is the sky on a sunny day?', options: ['Blue', 'Green', 'Red'], fact: 'The sky is blue on a sunny day.' },
  { key: 't-27ed58af', art: 'bee', text: 'What do bees make?', options: ['Honey', 'Milk', 'Jam'], fact: 'Bees make sweet honey from flowers.' },
];
const drawings: Record<string, string> = {
  cow: `<path fill="#fff7cf" d="M26 33Q4 28 15 6Q16 19 33 17M74 33Q96 28 85 6Q84 19 67 17"/>
    <path fill="#ffb8af" d="M25 28Q8 19 4 33Q14 49 29 41M75 28Q92 19 96 33Q86 49 71 41"/>
    <rect x="20" y="17" width="60" height="68" rx="25" fill="#fff"/>
    <path fill="#3e3853" d="M22 38Q24 19 45 18Q49 44 22 38"/>
    <ellipse cx="50" cy="72" rx="34" ry="20" fill="#ffa9a0"/>
    <path d="M37 44v3m26-3v3M38 68v2m24-2v2" stroke-width="7"/><path d="M43 79q7 6 14 0" fill="none"/>`,
  sky: `<circle cx="54" cy="41" r="35" fill="#ffc331"/><path d="M46 36v4m19-4v4m-19 9q10 9 19 0" fill="none"/>
    <path d="M19 88C0 88 0 59 19 59C24 32 56 37 59 59C95 43 100 88 76 88Z" fill="#fff"/>`,
  bee: `<path d="M48 39C8 25 31-14 50 31C68-11 94 25 55 39Z" fill="#ceefff"/>
    <path d="M72 49L96 59 72 66" fill="#42334d"/><rect x="8" y="33" width="76" height="52" rx="26" fill="#ffca36"/>
    <path d="M51 36V82M68 40V78" stroke-width="9"/><path d="M20 57V55M37 57V55M23 66q6 6 11 0" fill="none"/>`,
};
let stars = 0, round = 0, sound = true, version = 0;
let context: AudioContext | undefined, player: ClipPlayer | undefined;
const notice = 'Practice while parked · No mic or GPS';
const soundButton = get('#sound');
const audio = new Map<string, Promise<AudioBuffer>>();
let current: string[] = [];
async function speak(...keys: string[]) {
  current = keys;
  const v = ++version;
  player?.stop();
  if (!sound) return;
  try {
    const ac = context ??= new AudioContext();
    player ??= clipPlayer(ac, ac.destination);
    if (ac.state !== 'running') await ac.resume();
    for (const key of keys) {
      if (version !== v) return;
      if (!audio.has(key)) {
        audio.set(key, (async () => {
          const response = await fetch('audio/' + key + '.mp3', { signal: AbortSignal.timeout(8000) });
          if (!response.ok) throw Error('Missing clip');
          return ac.decodeAudioData(await response.arrayBuffer());
        })().catch(e => { audio.delete(key); throw e; }));
      }
      const clip = await audio.get(key)!;
      if (version !== v) return;
      await player.play(clip);
    }
  } catch {
    if (version === v) get('#notice').textContent = 'Audio unavailable · You can still play';
  }
}
soundButton.onclick = () => {
  sound = !sound;
  soundButton.textContent = sound ? 'Sound on' : 'Sound off';
  soundButton.setAttribute('aria-pressed', String(sound));
  void speak(...current);
};

let route: ReturnType<typeof routeSimulator> | undefined;
let mapReady = false, moving = false;
async function map() {
  try {
    const world = await (await fetch('world.json')).json();
    Tiles.init(world);
    if (!await WorldMap.init(get('#map'), world)) return;
    const car = await Cars.paint('sedan', 'top', '#da344b');
    get('#car').append(car);
    WorldMap.follow(37.806164, -122.474259, 320, 45);
    mapReady = true;
    if (moving) drive();
  } catch { get('#car').replaceChildren(); } // Keep the bridge illustration when WebGL is unavailable.
}
function drive() {
  moving = true;
  if (!mapReady || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  route = routeSimulator('sample', createClock(1));
  route.start(f => {
    WorldMap.follow(f.lat, f.lon, f.heading, (f.speed ?? 0) * 2.237);
    get('#car').style.rotate = WorldMap.turn(f.heading) + 'deg';
  });
}
function button(text: string, action: () => void, style = '') {
  const b = document.createElement('button');
  b.className = style; b.textContent = text; b.onclick = action;
  get('#actions').append(b);
}
function scene(label: string, title: string, detail: string, art: string) {
  get('#actions').replaceChildren();
  get('#label').textContent = label;
  get('h1').textContent = title;
  get('#detail').textContent = detail;
  get('#notice').textContent = notice;
  get('#score').textContent = '★ ' + stars;
  const panel = get('#art');
  panel.classList.toggle('complete', art === 'chest' && round === questions.length);
  if (drawings[art]) panel.innerHTML = '<svg viewBox="0 0 100 100" stroke="#372d4d" stroke-width="4" stroke-linecap="round" stroke-linejoin="round">' + drawings[art] + '</svg>';
  else if (art === 'car') {
    panel.replaceChildren();
    const expected = round;
    void Cars.paint('sedan', 'side', '#da344b').then(car => { if (round === expected) panel.replaceChildren(car); });
  } else if (art === 'fox' || art === 'bridge') {
    const img = new Image(); img.alt = ''; img.src = art === 'fox' ? 'vendor/avatars/fox.svg' : 'assets/discoveries/bridge.svg';
    panel.replaceChildren(img);
  } else panel.innerHTML = art === 'chest' ? chestArt : prizeArt();
  get('#progress').replaceChildren(...questions.map((_, i) => {
    const dot = document.createElement('i');
    dot.className = i < round ? 'done' : i === round && moving ? 'here' : '';
    return dot;
  }));
  get('h1').focus({ preventScroll: true });
}
function question() {
  const q = questions[round];
  scene('Treasure ' + (round + 1) + ' of 4', q.text, '', q.art);
  const choices = q.options.slice();
  for (let i = choices.length - 1; i; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [choices[i], choices[j]] = [choices[j], choices[i]];
  }
  for (const choice of choices) button(choice, () => {
    const correct = choice === q.options[0];
    if (correct) stars++;
    round++;
    scene(correct ? 'You earned a star!' : 'Good try!', q.options[0] + '!', q.fact, correct ? 'star' : q.art);
    const feedback = correct ? ['v_right1', q.key + '_a', 'star_won'] : ['heard2', q.key + '_a'];
    void speak(...feedback);
    button(round === 4 ? 'Finish ride' : round === 2 ? 'Discover the bridge' : 'Next treasure',
      round === 4 ? finish : round === 2 ? discover : question, 'go');
    button('Hear the answer again', () => void speak(q.key + '_a'), 'minor');
  });
  button('Hear it again', () => void speak(q.key + '_q'), 'minor');
  void speak(q.key + '_q');
}
function discover() {
  scene('Bridge discovery', 'Golden Gate Bridge', 'Bridges let roads and paths cross over rivers, valleys and even other roads. Some bridges hang from strong steel cables, and some stand on big stone arches.', 'bridge');
  void speak('poi_bridge_fact');
  button('Next treasure', question, 'go');
  button('Hear it again', () => void speak('poi_bridge_fact'), 'minor');
}
function finish() {
  route?.stop(); moving = false; void speak();
  scene('Four treasures explored', 'Great exploring!', 'You found the Golden Gate Bridge and earned ' + stars + (stars === 1 ? ' star.' : ' stars.'), 'chest');
  button('Play again', begin, 'go');
}
function begin() {
  stars = round = 0;
  drive();
  scene('Meet Juniper', 'Ready to explore?', "Welcome to Groo! I'm Juniper, your trail guide. As we drive, we'll find treasures, and every treasure comes with a question.", 'fox');
  void speak('w_first1');
  button('Find the first treasure', question, 'go');
}
scene('Practice ride', 'Golden Gate adventure', 'Join Juniper for four questions and a bridge discovery. Pick an answer to earn a star.', 'chest');
button('Start the ride', begin, 'go');
void map();
