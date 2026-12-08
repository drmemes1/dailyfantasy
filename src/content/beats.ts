// Words for surprise beats (docs/SURPRISES.md). Part of the content schema (schema.ts re-exports them), kept in their own
// file with no Zod so the surprise layer (surprises.js) can use them without carrying the schema library.

/** The kinds of surprise beat, and the scheduler category each one fills (src/engine/beats). */
export const BEAT_KINDS = { gag: 'gag', world: 'gag', shout: 'shout', dare: 'dare', voice: 'dare', wyr: 'dare', hitchhiker: 'reward', box: 'reward', chase: 'reward', prize: 'map' } as const;
// box: one prize in the mystery box loot table. prize: what a map treasure turns out to be (not scheduled: found on the map).
/** The sounds a gag can make. They are made on the device (WebAudio), never downloaded. Rude ones are swapped for a tame
 *  one when grown-ups turn Silly sounds off. */
export const SOUNDS = ['fart', 'burp', 'backfire', 'sneeze', 'boing', 'squeak', 'honk', 'splat', 'whoosh', 'pop', 'slide', 'quack', 'drumroll', 'hiccup', 'zap', 'tummy'] as const;
export const RUDE_SOUNDS = ['fart', 'burp'] as const;
/** What a world gag draws on the map: falling (rain), one thing crossing, things floating up, or the trees flipping. */
export const EFFECTS = ['rain', 'cross', 'float', 'flip'] as const;
/** Dares never involve seat belts, the driver, windows, doors, the screen or anyone outside the car. Used with the i flag. */
export const DARE_BANNED = String.raw`unbuckl|seat ?belt|belt|driver|steering|wheel|window|door|screen|tablet|phone|outside|stranger|other cars?|people (in|on)|wave at|honk|horn|stand up|get up|seat ?out|lean`;
