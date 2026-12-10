// POST /api/ai: one bounded turn of Juniper's conversation (src/engine/ai). Anthropic by default (Claude Haiku 5.5),
// chosen by GROO_AI_MODEL. The key is the Vercel variable GROO_VERCEL (ANTHROPIC_API_KEY also works); the reply is parsed against the schema by the SDK and checked again before it is returned.
import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import * as z from 'zod';
import { MODELS, RequestSchema, SYSTEM_PROMPT, cacheKey, checkHeard, checkReply, userTurn, type TurnRequest, type TurnReply } from '../engine/ai/index.js';
import { guard, json, metric, spend, type Env } from './guard.js';

const Reply = z.object({ say: z.string(), verdict: z.enum(['right', 'close', 'wrong', 'none']), end: z.boolean() });

/** The provider call, injectable for tests. onUsage hears the tokens used, for the tester car's spending ledger. */
export type Usage = { input_tokens: number; output_tokens: number; cache_creation_input_tokens?: number | null; cache_read_input_tokens?: number | null };
export type AskModel = (req: TurnRequest, model: string, onUsage?: (u: Usage) => void) => Promise<unknown>;

/** Dollars per million tokens (input, output). Unknown models are priced as Sonnet, so the cap errs on the safe side. */
const PRICE: Record<string, [number, number]> = { 'claude-haiku-5-5': [0.10, 0.50], 'claude-sonnet-5-5': [2, 10] };
export function costMicro(model: string, u: Usage): number {
  const [i, o] = PRICE[model] || PRICE['claude-sonnet-5-5'];
  return i * (u.input_tokens + 1.25 * (u.cache_creation_input_tokens || 0) + 0.1 * (u.cache_read_input_tokens || 0)) + o * u.output_tokens;
}

export function anthropicModel(client: Anthropic): AskModel {
  return async (req, model, onUsage) => {
    const r = await client.messages.parse({
      model, max_tokens: 400,
      output_config: { effort: 'low', format: zodOutputFormat(Reply) },
      system: [{ type: 'text', text: SYSTEM_PROMPT, cache_control: { type: 'ephemeral' } }],
      messages: [{ role: 'user', content: userTurn(req) }],
    });
    onUsage?.(r.usage);
    if (r.stop_reason === 'refusal') throw new Error('refused');
    return r.parsed_output;
  };
}

/**
 * Replies that don't depend on what was heard (hints, "tell me more", wishes), saved while this server instance lives,
 * so a common question costs nothing the second time. Holds content only, never who asked.
 */
export function replyCache(max = 500) {
  const m = new Map<string, TurnReply>();
  return {
    get(k: string) { const v = m.get(k); if (v) { m.delete(k); m.set(k, v); } return v; },
    set(k: string, v: TurnReply) { m.set(k, v); if (m.size > max) m.delete(m.keys().next().value as string); },
    get size() { return m.size; },
  };
}
const shared = replyCache();

export async function handleAi(req: Request, env: Env, deps: { ask?: AskModel; fetch?: typeof fetch; cache?: ReturnType<typeof replyCache> } = {}): Promise<Response> {
  const g = await guard(req, env, 'AI', { maxBytes: 8192, fetch: deps.fetch, tester: true });
  if (!g.ok) return json(g.status, { error: g.error });
  let body: TurnRequest;
  try { const p = RequestSchema.safeParse(await req.json()); if (!p.success) return json(400, { error: 'bad request' }); body = p.data as TurnRequest; }
  catch { return json(400, { error: 'bad request' }); }
  const heard = checkHeard(body.heard);
  if (!heard.ok) { metric({ service: 'ai', provider: 'filter', ok: false, ms: 0, why: heard.why }); return json(422, { error: 'not sent', why: heard.why }); }
  body = { ...body, heard: heard.text };
  const cache = deps.cache ?? shared, key = cacheKey(body), hit = key ? cache.get(key) : undefined;
  if (hit) { metric({ service: 'ai', provider: 'cache', ok: true, ms: 0 }); return json(200, hit); }
  const model = env.GROO_AI_MODEL || MODELS.live, t0 = Date.now();
  const ask = deps.ask ?? anthropicModel(new Anthropic({ apiKey: env.GROO_VERCEL || env.ANTHROPIC_API_KEY }));
  let micro = 0;
  try {
    const out = await ask(body, model, u => { micro = costMicro(model, u); });
    if (g.tester) { await spend(env, g.tester, 'ai', micro, deps.fetch); micro = 0; }
    const c = checkReply(out, body);
    metric({ service: 'ai', provider: model, ok: c.ok, ms: Date.now() - t0, why: c.ok ? undefined : c.why });
    if (c.ok && key) cache.set(key, c.reply);
    return c.ok ? json(200, c.reply satisfies TurnReply) : json(422, { error: 'reply dropped', why: c.why });
  } catch {
    if (g.tester && micro) await spend(env, g.tester, 'ai', micro, deps.fetch);   // a refusal still cost something
    metric({ service: 'ai', provider: model, ok: false, ms: Date.now() - t0, why: 'provider failed' });
    return json(502, { error: 'provider failed' });
  }
}

const Report = z.object({
  ask: z.enum(['judge', 'hint', 'more', 'wish', 'chat', 'question', 'followup']), age: z.string().max(10),
  encounter: z.object({ kind: z.string().max(40), question: z.string().max(300).optional(), answer: z.string().max(80).optional() }).passthrough(),
  say: z.string().max(400), reason: z.string().max(200),
});

/**
 * POST /api/report: a grown-up reports one of Juniper's AI answers. Kept for a person to review (and for transparency
 * reporting): Juniper's words, the question and the reason. Never what the player said, never a name. Until the
 * reports table exists it is one line in the server log.
 */
export async function handleReport(req: Request, env: Env, deps: { fetch?: typeof fetch } = {}): Promise<Response> {
  const g = await guard(req, env, 'AI', { maxBytes: 4096, fetch: deps.fetch });
  if (!g.ok) return json(g.status, { error: g.error });
  let r: z.infer<typeof Report>;
  try { const p = Report.safeParse(await req.json()); if (!p.success) return json(400, { error: 'bad request' }); r = p.data; }
  catch { return json(400, { error: 'bad request' }); }
  console.log(JSON.stringify({ groo_report: 1, at: new Date().toISOString(), ask: r.ask, age: r.age, kind: r.encounter.kind, question: r.encounter.question, say: r.say, reason: r.reason }));
  return json(200, { ok: true });
}
