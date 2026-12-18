import {familyRequest} from './request.js';
// Understanding what a player said, on the device (step F8, decision D4).
//
// This runs first on every transcript, from any speech-to-text provider. It is fast, free, private and works offline:
// - commands: pause, resume, repeat, skip, a hint, "tell me more", how many stars (the `gems` command), a different game, a topic wish;
// - answers: by meaning, not exact words. "I think it's a dinosaur" matches "Dinosaur", and the matching forgives the way
//   young children say words ("fwog" for frog, "wion" for lion) and how speech-to-text spells them.
// Only what this can't settle goes to the conversation provider (src/engine/ai), inside the encounter's limits.

export type Command = 'pause' | 'resume' | 'repeat' | 'skip' | 'hint' | 'more' | 'gems' | 'switch_game' | 'dont_know' | 'howto';
export type Verdict = 'right' | 'close' | 'wrong';
export type Understanding =
  | { kind: 'command'; command: Command }
  | { kind: 'topic'; topic: string }
  | { kind: 'answer'; verdict: Verdict; score: number; heard: string }
  | { kind: 'unclear' };

export type Expect = {
  /** The answer, as written in the content ("The blue whale"). */
  answer: string;
  /** Other answers that count (content `accept`). */
  accept?: readonly string[];
  /** The age band of who is answering: younger players get more room for pronunciation. */
  age?: string;
};

// ---------------------------------------------------------------- words

const NUMBERS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen',
  'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
/** 32 -> "thirty two", up to 999. */
export function numberWords(n: number): string {
  if (n < 20) return NUMBERS[n];
  if (n < 100) return TENS[Math.floor(n / 10)] + (n % 10 ? ' ' + NUMBERS[n % 10] : '');
  return NUMBERS[Math.floor(n / 100)] + ' hundred' + (n % 100 ? ' ' + numberWords(n % 100) : '');
}

/** Numbers as children say them: 32 is "thirty two", the year 1969 is "nineteen sixty nine". */
function spellNumber(n: number): string {
  if (n < 1000) return numberWords(n);
  if (n >= 1100 && n < 2000) return numberWords(Math.floor(n / 100)) + ' ' + (n % 100 === 0 ? 'hundred' : n % 100 < 10 ? 'oh ' + NUMBERS[n % 100] : numberWords(n % 100));
  if (n >= 2000 && n < 2100) return 'two thousand' + (n % 100 ? ' ' + numberWords(n % 100) : '');
  return '';
}

/** Words that carry no answer: "um, I think it's a ...". Removed before matching. */
const FILLER = new Set(('um umm uh uhh er erm hmm oh ah well like so okay ok yeah yes maybe probably i think its it is it\'s thats that\'s that ' +
  'is was the a an my answer guess know say says said juniper groo please because cause cuz').split(' '));

/** Lower case, no punctuation, digits spelled out. */
export function normalize(s: string): string {
  return s.toLowerCase()
    .replace(/[’`]/g, "'")
    .replace(/\d+/g, d => ' ' + spellNumber(+d) + ' ')
    .replace(/[^a-z' ]+/g, ' ')
    .replace(/'s\b/g, '').replace(/'/g, '')
    .replace(/\s+/g, ' ').trim();
}

/** The words that matter, singular, in order. */
export function keyWords(s: string): string[] {
  return normalize(s).split(' ').filter(w => w && !FILLER.has(w)).map(singular);
}
function singular(w: string): string {
  if (w.length > 4 && w.endsWith('ies')) return w.slice(0, -3) + 'y';
  if (w.length > 4 && /(ches|shes|xes|sses)$/.test(w)) return w.slice(0, -2);
  if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') && !w.endsWith('us')) return w.slice(0, -1);
  return w;
}

/**
 * A sound key that forgives young children's speech: r, l and w sound alike ("fwog", "wion"), th turns into f ("fumb"),
 * spellings of the same sound merge (ph, ck, c, q, z), and vowels count only as "a vowel was here". Voiced and unvoiced
 * pairs (b and p, d and t) stay apart: speech-to-text writes real words, and "bear" is not "pear".
 */
export function soundKey(w: string): string {
  return w
    .replace(/ph/g, 'f').replace(/th/g, 'f').replace(/ck/g, 'k').replace(/qu/g, 'kw').replace(/x/g, 'ks').replace(/wh/g, 'w')
    .replace(/sh|ch/g, 's').replace(/z/g, 's').replace(/[cq]/g, 'k').replace(/[rl]/g, 'w').replace(/y/g, 'i').replace(/h/g, '')
    .replace(/[aeiou]+/g, 'a')
    .replace(/(.)\1+/g, '$1');
}

function distance(a: string, b: string): number {
  if (a === b) return 0;
  const m = a.length, n = b.length; if (!m) return n; if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[n];
}
/** 1 for the same, 0 for nothing alike. */
const similar = (a: string, b: string) => 1 - distance(a, b) / Math.max(a.length, b.length, 1);

/** How well one word that was heard fits one word of the answer: spelling first, then how it sounds. */
function wordScore(heard: string, want: string): number {
  if (heard === want) return 1;
  const spelt = similar(heard, want), sound = soundKey(heard) === soundKey(want) ? 0.9 : similar(soundKey(heard), soundKey(want)) * 0.85;
  return Math.max(spelt, sound);
}

const NUMBER_WORDS = new Set([...NUMBERS, ...TENS.filter(Boolean), 'hundred', 'thousand']);

/** 'yes', 'no' or null: "yeah I think so" is yes, "nope" is no. */
function yesOrNo(s: string): 'yes' | 'no' | null {
  const w = ' ' + normalize(s).replace(/\bnot true\b/g,'false').replace(/\bnot false\b/g,'true') + ' ';
  const no = / (no|nope|nah|false|not|never|dont|isnt|cant) /.test(w), yes = / (yes|yeah|yep|yup|sure|course|true|right) /.test(w);
  return yes && !no ? 'yes' : no && !yes ? 'no' : null;
}

/**
 * How well the words heard hold the answer's words, in order: "i think its a big blue whale" holds "blue whale" fully,
 * "a whale" holds half of it. Each answer word is paired with at most one word heard (the best pairing in order), and
 * words heard beyond the answer cost a little. The last word of the answer counts twice. Numbers must be said exactly: "thirty" is not "thirty two".
 */
function phraseScore(heard: string[], want: string[]): number {
  if (!want.length || !heard.length) return 0;
  const nums = want.filter(w => NUMBER_WORDS.has(w));
  if (nums.length && nums.join(' ') !== heard.filter(w => NUMBER_WORDS.has(w)).join(' ')) return 0;
  // best[i][j]: the best total for the first i answer words using the first j words heard
  // the last word usually names the thing ("blue WHALE", "great LAKES"), so it counts twice
  const weight = (i: number) => (want.length > 1 && i === want.length - 1 ? 2 : 1), total = want.length + (want.length > 1 ? 1 : 0);
  const best: number[][] = Array.from({ length: want.length + 1 }, () => new Array(heard.length + 1).fill(0));
  for (let i = 1; i <= want.length; i++) for (let j = 1; j <= heard.length; j++) {
    best[i][j] = Math.max(best[i - 1][j], best[i][j - 1], best[i - 1][j - 1] + weight(i - 1) * wordScore(heard[j - 1], want[i - 1]));
  }
  const extra = Math.max(0, heard.length - want.length - 1);   // "the big blue whale" is fine; a long ramble costs a little
  return Math.max(0, Math.min(1, best[want.length][heard.length] / total - 0.04 * extra));
}

/** How well a transcript (or any of its alternatives) matches the expected answer. */
export function matchAnswer(heard: string | readonly string[], expect: Expect): { verdict: Verdict; score: number } {
  const list = typeof heard === 'string' ? [heard] : heard;
  const yesNo = /^(yes|no|true|false)$/.test(normalize(expect.answer)) ? yesOrNo(expect.answer) : null;
  if (yesNo) {   // "Yes" and "No" answers: the filler list would remove them, so they are judged on their own
    const said = list.map(yesOrNo).find(Boolean);
    return said ? { verdict: said === yesNo ? 'right' : 'wrong', score: said === yesNo ? 1 : 0 } : { verdict: 'wrong', score: 0 };
  }
  // A family can repeat an answer together or correct a first guess. Keep the
  // final correction and reject negated guesses before fuzzy matching.
  const tries = list.flatMap(raw => {
    const s = normalize(raw).split(/\b(?:i mean|we mean|actually|make that|our final answer is)\b/).pop()!.trim();
    if (/\b(?:not|never|isnt|arent|wasnt|cant|dont|no)\b/.test(s)&&normalize(expect.answer)!==s) return [];
    const words = keyWords(s.replace(/^(?:we (?:all )?(?:think|say|guess)|our (?:team |family )?(?:answer|guess) is) /, ''));
    if (!words.length) return [];
    for (let size=1; size<=words.length/2; size++) {
      if (words.length%size===0 && words.every((w,i)=>w===words[i%size])) return [words.slice(0,size)];
    }
    return [words];
  });
  const wants = [expect.answer, ...(expect.accept || [])].map(keyWords).filter(x => x.length);
  let score = 0;
  for (const h of tries) for (const w of wants) score = Math.max(score, phraseScore(h, w));
  // Speech models often split a compound into two words, or join it.
  for (const h of tries) for (const w of wants) {
    if (h.length !== w.length && h.join('').length >= 6 &&
        !w.some(x=>NUMBER_WORDS.has(x)) && h.join('')===w.join('')) score=1;
  }
  const young = expect.age === '4-6';
  const verdict: Verdict = score >= (young ? 0.78 : 0.82) ? 'right' : score >= (young ? 0.6 : 0.65) ? 'close' : 'wrong';
  return { verdict, score: Math.round(score * 100) / 100 };
}

// ---------------------------------------------------------------- commands and wishes

/** Topics a player can wish for ("I want to discover something about space"), with the words that name them. */
export const TOPIC_WORDS: Record<string, string[]> = {
  space: ['space', 'planet', 'planets', 'star', 'stars', 'moon', 'rocket', 'rockets', 'astronaut', 'galaxy'],
  dinosaurs: ['dinosaur', 'dinosaurs', 'dino', 'dinos', 'fossil', 'fossils', 't rex'],
  ocean: ['ocean', 'sea', 'fish', 'whale', 'whales', 'shark', 'sharks', 'underwater'],
  animals: ['animal', 'animals', 'creature', 'creatures', 'wildlife'],
  history: ['history', 'castle', 'castles', 'knight', 'knights', 'pyramid', 'pyramids', 'olden days'],
  engineering: ['machine', 'machines', 'engine', 'engines', 'build', 'building', 'robot', 'robots', 'how things work'],
  weather: ['weather', 'rain', 'snow', 'storm', 'storms', 'clouds'],
  nature: ['nature', 'tree', 'trees', 'plant', 'plants', 'flower', 'flowers', 'forest'],
};

const has = (s: string, ...re: RegExp[]) => re.some(r => r.test(s));

/** A command or a wish, if the words clearly say one. Precise on purpose: an answer must never be taken for a command. */
export function command(text: string): Understanding | null {
  const s = ' ' + normalize(text) + ' ';
  // "How do I play?" or just "help": Juniper explains how to play again (docs/WELCOME.md)
  if (has(s, /^ help $/, /^ help (please|juniper) $/, / how (do|does|can) (i|we|you) play/, / how (does|do) (this|it|the game) work/, / how to play /, / what (do|should) (i|we) do /, / (dont|don't|do not) know how to play/)) return { kind: 'command', command: 'howto' };
  if (has(s, / (give|get|have|need|want) (me |us )?(a |another |one more )?(hint|clue)/, / hint /, / clue /, / help me /, / can you help /)) return { kind: 'command', command: 'hint' };
  if (has(s, / how many (gems|jewels|stars)/, / my (gems|stars) /, / our (gems|stars) /, / (gems|stars) do (i|we) have/)) return { kind: 'command', command: 'gems' };
  if (has(s, / (different|another|other|new) game/, / play something else/, / something else to play/, / change (the )?game/)) return { kind: 'command', command: 'switch_game' };
  const request=familyRequest(text);
  if(request)return {kind:'command',command:request};
  if (has(s, / tell (me|us) more/, / more about /, / why is (it|that)/, / how come /, / what else /)) return { kind: 'command', command: 'more' };
  if (has(s, / (say|read) (it|hit|that) again/, / repeat /, / one more time /, / what did you say/, / pardon /, / come again /, /^ again $/)) return { kind: 'command', command: 'repeat' };
  if (has(s, / pause /, / hold on /, / wait a (minute|second|moment|bit)/, / stop for a /, / be quiet /, / quiet time /)) return { kind: 'command', command: 'pause' };
  if (has(s, / (keep|carry) (going|on)/, / resume /, / continue /, / start again /, / we're back /, / we are back /, / unpause /)) return { kind: 'command', command: 'resume' };
  if (has(s, / skip /, / next (one|question)/, / pass /, / another question/, / different question/)) return { kind: 'command', command: 'skip' };
  if (has(s, / (i|we) (dont|do not|don't) know/, / no idea /, / not sure /, / (i|we) give up/)) return { kind: 'command', command: 'dont_know' };
  // a wish: "I want to discover something about space", "tell me about dinosaurs", "can we do ocean ones"
  if (has(s, / (want|wanna|like|love) to (discover|learn|hear|know|find|explore|do)/, / (something|anything|stuff|facts?|questions?) about /, / tell (me|us) about /, / can (we|i) (do|have|hear|learn) /)) {
    for (const [topic, words] of Object.entries(TOPIC_WORDS)) if (words.some(w => s.includes(' ' + w + ' '))) return { kind: 'topic', topic };
  }
  return null;
}

/**
 * What a player meant. Commands first (they are precise), then the answer to the open question, if there is one.
 * `close` means nearly right ("a fwog" for "a frog" counts as right; "a toad" for "a frog" may be close): the game decides
 * how to praise it, and may ask the conversation provider when it matters.
 */
export function understand(heard: string | readonly string[], expect?: Expect): Understanding {
  const list = typeof heard === 'string' ? [heard] : heard;
  if (!list.some(x => normalize(x))) return { kind: 'unclear' };
  for (const x of list) { const c = command(x); if (c) return c; }
  if (!expect) return { kind: 'unclear' };
  const m = matchAnswer(list, expect);
  return { kind: 'answer', verdict: m.verdict, score: m.score, heard: list[0] };
}
