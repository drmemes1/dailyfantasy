// Renders the hand-drawn landmark art (assets/landmarks/src/<id>.svg) to the sprites the game draws:
// assets/landmarks/<id>-day.png and <id>-night.png, 256 px (a 128 px sprite at 2x), transparent.
// The drawings use class names only ("cable" marks bridge cables, drawn light at night so they show on the dark map); the day and night palettes below give them their colours, so one drawing
// makes both sprites. Run: node tools/landmark_art.mjs [id ...]   (add --sheet to write a preview sheet)
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const SRC = path.join(ROOT, 'assets', 'landmarks', 'src');
const OUT = path.join(ROOT, 'assets', 'landmarks');

// Groo's palette: warm cream, sage green, sky blue, soft coral and slate. Lit from the upper left.
const PALETTE = {
  day: {
    line: '#3B4A5A', shadow: 'rgba(59,74,90,.22)',
    grass: '#A6C98F', 'grass-dark': '#7FA66E', water: '#8EC5E0', 'water-dark': '#6BAACB',
    stone: '#F3EAD6', 'stone-side': '#D9CBAE', 'stone-dark': '#B9AB8D',
    brick: '#E59A7E', 'brick-side': '#C97C63', steel: '#C9D3DC', 'steel-side': '#9FAEBC', 'steel-dark': '#7D8D9C',
    glass: '#A9D3EA', 'glass-side': '#7FB3D1', roof: '#E9876F', 'roof-side': '#C66E59',
    copper: '#7DBBA6', 'copper-dark': '#5C9887', 'copper-light': '#A8D7C6',
    gold: '#F2C76B', 'gold-dark': '#D6A64A', flame: '#F4A26B', 'flame-hot': '#FFE08F', 'flame-cup': '#F2C76B', 'flame-glow': 'rgba(255,214,140,.0)',
    window: '#6E8296', light: '#FFFFFF', tree: '#8DBB7A', 'tree-dark': '#6C9C5D', sand: '#EBD9A8',
  },
  night: {
    line: '#1C2742', shadow: 'rgba(8,14,32,.35)',
    grass: '#4E6E66', 'grass-dark': '#3D5953', water: '#2F4F78', 'water-dark': '#253F63',
    stone: '#8F98AE', 'stone-side': '#727C95', 'stone-dark': '#5D6680',
    brick: '#9B6E73', 'brick-side': '#7E5960', steel: '#7F8BA3', 'steel-side': '#636F89', 'steel-dark': '#4E5A73',
    glass: '#4D6A93', 'glass-side': '#3D567B', roof: '#97616A', 'roof-side': '#7A4E58',
    copper: '#62A2A0', 'copper-dark': '#4C8584', 'copper-light': '#85BFBC',
    gold: '#F6D27E', 'gold-dark': '#D9AE5A', flame: '#FFB86E', 'flame-hot': '#FFF0B0', 'flame-cup': '#F6D27E', 'flame-glow': 'rgba(255,210,120,.75)',
    window: '#FFD47A', light: '#FFE9A8', tree: '#466A5A', 'tree-dark': '#365647', sand: '#8C8A86',
  },
};

const css = mode => {
  const p = PALETTE[mode];
  const fills = Object.keys(p).filter(k => k !== 'line').map(k => `.${k}{fill:${p[k]}}`).join('');
  return `${fills}.ln{stroke:${p.line};stroke-width:2.4;stroke-linejoin:round;stroke-linecap:round}.ln-thin{stroke:${p.line};stroke-width:1.4;fill:none;stroke-linejoin:round;stroke-linecap:round}.cable{stroke:${mode === 'night' ? '#B3C3DE' : p.line}}`;
};

const args = process.argv.slice(2);
const sheet = args.includes('--sheet');
const sheetAt = sheet && args[args.indexOf('--sheet') + 1] && !args[args.indexOf('--sheet') + 1].startsWith('--') ? args[args.indexOf('--sheet') + 1] : '';
const only = args.filter(a => !a.startsWith('--') && a !== sheetAt);
const ids = fs.readdirSync(SRC).filter(f => f.endsWith('.svg')).map(f => f.slice(0, -4)).filter(id => !only.length || only.includes(id)).sort();

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 256, height: 256 }, deviceScaleFactor: 1 });
for (const id of ids) {
  const svg = fs.readFileSync(path.join(SRC, `${id}.svg`), 'utf8');
  for (const mode of ['day', 'night']) {
    await page.setContent(`<html><body style="margin:0;background:transparent"><style>${css(mode)}</style>${svg.replace('<svg ', '<svg width="256" height="256" ')}</body></html>`);
    await page.locator('svg').screenshot({ path: path.join(OUT, `${id}-${mode}.png`), omitBackground: true });
  }
  console.log(`  ${id}: day and night`);
}
if (sheet) {
  // A preview: every sprite at game size on the day and night map colours.
  const cells = ids.map(id => `<figure><div class="d"><img src="data:image/png;base64,${fs.readFileSync(path.join(OUT, `${id}-day.png`)).toString(`base64`)}"></div><div class="n"><img src="data:image/png;base64,${fs.readFileSync(path.join(OUT, `${id}-night.png`)).toString(`base64`)}"></div><figcaption>${id}</figcaption></figure>`).join('');
  const out = sheetAt || path.join(OUT, 'sheet.png');
  const cols = Math.min(6, ids.length), rows = Math.ceil(ids.length / cols);
  const p2 = await browser.newPage({ viewport: { width: cols * 290 + 20, height: rows * 190 + 20 }, deviceScaleFactor: 2 });
  await p2.setContent(`<html><body style="margin:10px;font:13px system-ui;display:grid;grid-template-columns:repeat(${cols},280px);gap:10px;background:#fff">
    <style>figure{margin:0}div{display:inline-grid;place-items:center;width:136px;height:150px;border-radius:10px}.d{background:#F4EFE3}.n{background:#16284A;margin-left:8px}img{width:128px;height:128px}figcaption{color:#3B4A5A}</style>${cells}</body></html>`);
  await p2.waitForTimeout(200);
  await p2.screenshot({ path: out, fullPage: true });
  console.log('  sheet:', out);
}
await browser.close();
