// POST /api/ai: one bounded turn of Juniper's conversation (src/engine/ai). Anthropic by default (Claude Haiku 5.5),
// chosen by GROO_AI_MODEL; the reply is parsed against the schema by the SDK and checked again before it is returned.
import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import * as z from 'zod';
import { RequestSchema, SYSTEM_PROMPT, checkReply, userTurn, type TurnRequest, type TurnReply } from '../engine/ai';
import { guard, json, metric, type Env } from './guard';

const Reply = z.object({ say: z.string(), verdict: z.enum(['right', 'close', 'wrong', 'none']), end: z.boolean() });

/** The provider call, injectable for tests. */
export type AskModel = (req: TurnRequest, model: string) => Promise<unknown>;

export function anthropicModel(client: Anthropic): AskModel {
  return async (req, model) => {
    const r = await client.messages.parse({
      model, max_tokens: 400,
      output_config: { effort: 'low', format: zodOutputFormat(Reply) },
      system: [{ type: 'text', text: SYSTEM_PROMPT, cache_control: { type: 'ephemeral' } }],
      messages: [{ role: 'user', content: userTurn(req) }],
    });
    if (r.stop_reason === 'refusal') throw new Error('refused');
    return r.parsed_output;
  };
}

export async function handleAi(req: Request, env: Env, deps: { ask?: AskModel; fetch?: typeof fetch } = {}): Promise<Response> {
  const g = await guard(req, env, 'AI', { maxBytes: 8192, fetch: deps.fetch });
  if (!g.ok) return json(g.status, { error: g.error });
  let body: TurnRequest;
  try { const p = RequestSchema.safeParse(await req.json()); if (!p.success) return json(400, { error: 'bad request' }); body = p.data as TurnRequest; }
  catch { return json(400, { error: 'bad request' }); }
  const model = env.GROO_AI_MODEL || 'claude-haiku-5-5', t0 = Date.now();
  const ask = deps.ask ?? anthropicModel(new Anthropic({ apiKey: env.ANTHROPIC_API_KEY }));
  try {
    const out = await ask(body, model);
    const c = checkReply(out, body);
    metric({ service: 'ai', provider: model, ok: c.ok, ms: Date.now() - t0, why: c.ok ? undefined : c.why });
    return c.ok ? json(200, c.reply satisfies TurnReply) : json(422, { error: 'reply dropped', why: c.why });
  } catch {
    metric({ service: 'ai', provider: model, ok: false, ms: Date.now() - t0, why: 'provider failed' });
    return json(502, { error: 'provider failed' });
  }
}
