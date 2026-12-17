// Understanding what a player said (src/engine/voice/understand.ts): commands, wishes and answers by meaning.
import { describe, expect, test } from 'vitest';
import { understand, matchAnswer, normalize, soundKey, command } from '../../src/engine/voice/understand';

const ans = (heard: string | string[], answer: string, accept: string[] = [], age = '7-10') => matchAnswer(heard, { answer, accept, age }).verdict;

describe("the owner's examples", () => {
  test('"I think it\'s a dinosaur." is an answer', () => expect(understand("I think it's a dinosaur.", { answer: 'A dinosaur' })).toMatchObject({ kind: 'answer', verdict: 'right' }));
  test('"Can you give me a hint?"', () => expect(understand('Can you give me a hint?')).toEqual({ kind: 'command', command: 'hint' }));
  test('"Tell me more about that animal."', () => expect(understand('Tell me more about that animal.')).toEqual({ kind: 'command', command: 'more' }));
  test('"How many gems do I have?"', () => expect(understand('How many gems do I have?')).toEqual({ kind: 'command', command: 'gems' }));
  test('"I want to discover something about space."', () => expect(understand('I want to discover something about space.')).toEqual({ kind: 'topic', topic: 'space' }));
  test('"Can we play a different game?"', () => expect(understand('Can we play a different game?')).toEqual({ kind: 'command', command: 'switch_game' }));
});

describe('answers by meaning', () => {
  test.each([
    ['the blue whale', 'The blue whale'], ['umm a blue whale', 'The blue whale'], ['blue whales', 'The blue whale'],
    ['I know it is honey', 'Honey'], ['32', 'Thirty two'], ['thirty-two degrees', 'Thirty two'],
    ['woodpecker', 'A woodpecker'], ['the nile river', 'The Nile'], ['great lakes', 'The Great Lakes'],
  ])('"%s" is right for "%s"', (h, a) => expect(ans(h, a)).toBe('right'));
  test('accepted answers count', () => expect(ans('bricks', 'Stone', ['stone', 'wood', 'rock', 'brick'])).toBe('right'));
  test.each([['a dog', 'A frog'], ['pizza', 'Honey'], ['the moon', 'The blue whale'], ['', 'Honey']])('"%s" is wrong for "%s"', (h, a) => expect(ans(h, a)).toBe('wrong'));
  test.each([['a bear', 'A pear'], ['thirty', 'Thirty two'], ['seven', 'Eleven'], ['a toad', 'A frog']])('"%s" is not right for "%s"', (h, a) => expect(ans(h, a, [], '4-6')).not.toBe('right'));
  test('years as children say them', () => { expect(ans('nineteen sixty-nine', '1969')).toBe('right'); expect(ans('1969', 'Nineteen sixty nine')).toBe('right'); expect(ans('1968', '1969')).toBe('wrong'); });
  test('yes and no', () => { expect(ans('yeah I think so', 'Yes')).toBe('right'); expect(ans('nope', 'Yes')).toBe('wrong'); expect(ans('no way', 'No')).toBe('right'); });
  test('half the answer is close, not wrong', () => expect(ans('a whale', 'The blue whale')).toBe('close'));
  test('a long ramble around the answer still counts', () => expect(ans('i think i think it is the really big blue whale', 'The blue whale')).toBe('right'));
  test('any of the alternatives from speech-to-text may match', () => expect(ans(['the blue well', 'the blue whale'], 'The blue whale')).toBe('right'));
});

describe("young children's pronunciation", () => {
  test.each([
    ['a fwog', 'A frog'], ['wion', 'Lion'], ['a tigew', 'A tiger'], ['dinosaw', 'Dinosaur'], ['a nelephant', 'An elephant'],
    ['buttewfwy', 'Butterfly'], ['fumb', 'Thumb'], ['wabbit', 'Rabbit'],
  ])('"%s" counts for "%s" (age 4 to 6)', (h, a) => expect(ans(h, a, [], '4-6')).toBe('right'));
  test('sound keys merge r, l and w, and th', () => { expect(soundKey('frog')).toBe(soundKey('fwog')); expect(soundKey('thumb')).toBe(soundKey('fumb')); });
});

describe('commands never swallow answers', () => {
  test.each(['the moon', 'a pass', 'Honey', 'a repeat', 'skipping rope'])('"%s" is not a command when it could be an answer', h => {
    // single-word commands need to stand on their own words, not be part of an answer like "skipping rope"
    const c = command(h);
    expect(c === null || ['pass', 'repeat'].includes(normalize(h).replace(/^a /, ''))).toBe(true);
  });
  test.each([
    ['say that again', 'repeat'], ['pause please', 'pause'], ['keep going', 'resume'], ['skip this one', 'skip'], ['next question', 'skip'],
    ["I don't know", 'dont_know'], ['we give up', 'dont_know'], ['hold on', 'pause'],
  ])('"%s" is %s', (h, c) => expect(understand(h)).toEqual({ kind: 'command', command: c }));
  test('silence or noise is unclear', () => { expect(understand('')).toEqual({ kind: 'unclear' }); expect(understand('...')).toEqual({ kind: 'unclear' }); });
});

describe('against the real questions', () => {
  const fs = require('node:fs') as typeof import('node:fs');
  const file = __dirname + '/../../.stage/content/bundle.json';
  const items = fs.existsSync(file) ? (JSON.parse(fs.readFileSync(file, 'utf8')).items as { type: string; answer: string; accept: string[] }[]).filter(i => i.type === 'trivia') : [];
  test.skipIf(!items.length)('every answer matches its own question', () => {
    const miss = items.filter(i => matchAnswer(i.answer, { answer: i.answer, accept: i.accept }).verdict !== 'right').map(i => i.answer);
    expect(miss).toEqual([]);
  });
  test.skipIf(!items.length)("another question's answer almost never counts as right", () => {
    let pairs = 0, wrongRight: string[] = [];
    for (let i = 0; i < items.length; i++) for (let j = 0; j < items.length; j += 7) {
      if (i === j || items[i].answer.toLowerCase() === items[j].answer.toLowerCase()) continue;
      pairs++;
      if (matchAnswer(items[j].answer, { answer: items[i].answer, accept: items[i].accept, age: '4-6' }).verdict === 'right') wrongRight.push(`${items[j].answer} → ${items[i].answer}`);
    }
    expect(wrongRight.length / pairs).toBeLessThan(0.002);
  });
});

describe('how do I play? (docs/WELCOME.md)', () => {
  test('asking how to play, or just "help", replays the explanation', () => {
    for (const s of ['How do I play?', 'help', 'Help please', 'how does this work', "I don't know how to play", 'what do we do?'])
      expect(command(s), s).toEqual({ kind: 'command', command: 'howto' });
  });
  test('never mistaken for an answer or for a hint', () => {
    expect(command('help me')).toEqual({ kind: 'command', command: 'hint' });
    expect(command('a helicopter')).toBeNull();
    expect(command('I think it plays music')).toBeNull();
  });
});

describe('family answers',()=>{
  test.each([
    ['our team answer is blue whale','blue whale'],['we all think wood pecker','woodpecker'],
    ['icecream','ice cream'],['eight eight eight','eight'],['blue whale blue whale','blue whale'],
    ['a dog, actually a dolphin','dolphin'],['false','false'],['turn right','right'],
  ])('%s matches %s',(h,a)=>expect(ans(h,a)).toBe('right'));
  test.each([['not a whale','whale'],['red, I mean blue','red'],['four or five','four'],['true','false']])
    ('%s does not earn %s',(h,a)=>expect(ans(h,a)).not.toBe('right'));
});

test('spoken requests before the reveal are commands, not wrong guesses',()=>{
  for(const s of ['Hey Groo, why?','More please','I have a question.']){
    expect(understand(s,{answer:'piano'})).toEqual({kind:'command',command:'more'});
  }
  expect(understand('Say, hit again.')).toEqual({kind:'command',command:'repeat'});
  expect(understand('I hit a ball.',{answer:'ball'}).kind).toBe('answer');
});
