import {expect,it} from 'vitest';
import {banter} from '../../src/minigames/banter';
import {windowArt} from '../../src/surprises/windows';
import {badges} from '../../src/minigames/postcard';

it('keeps each family choice specific and uses the ordinary reply for mixed answers',()=>{
  const lines=new Set<string|undefined>();
  for(let i=1;i<=5;i++){
    lines.add(banter('rather',i,'first'));
    lines.add(banter('rather',i,'second'));
    expect(banter('rather',i,'first or second')).toBeUndefined();
  }
  expect(lines.has(undefined)).toBe(false);
  expect(lines.size).toBe(10);
  expect(banter('rather',1,'spaceship')).toContain('flight plan');
  expect(banter('rather',1,'not a spaceship')).toBeUndefined();
});
it('reacts to explanations using fixed lines, never passenger names',()=>{
  for(const [idx,word] of ['pepperoni','germs','rocks','dreams','guard','candles','dry','hello','clean'].entries()){
    const reply=banter('alien',idx+1,'Secret name said '+word);
    expect(reply).toBeTruthy();
    expect(reply).not.toContain('Secret');
    expect(banter('alien',idx+1,'skip')).toBeUndefined();
  }
  expect(banter('alien',1,'a triangle with pepperoni')).toBeUndefined();
  expect(banter('alien',3,'pizza')).toBeUndefined();
  expect(banter('alien',2,'germs')).not.toBe(banter('alien',2,'minty'));
});
it('keeps all three scenes distinct and self contained',()=>{
  const art=badges.map(windowArt);
  expect(new Set(art).size).toBe(3);
  for(const s of art){
    expect(s).toContain('viewBox="0 0 360 240"');
    expect(s).not.toMatch(/href=|<script|<image/);
  }
});
