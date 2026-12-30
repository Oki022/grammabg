// What the model costs. Free of Deno, so that Node can test it.

// Dollars for one million tokens of gpt-6-luna. Has to be changed together with MODEL in prompts.ts.
// https://developers.openai.com/api/docs/pricing, read on 30 December 2026.
const PRICE = { input: 0.10, cachedInput: 0.01, cacheWrite: 0.125, output: 0.50 };

export type Kind = 'text' | 'document' | 'letter' | 'translation';

const tokens = (value: unknown) => (typeof value === 'number' && value > 0 ? Math.round(value) : 0);

/** Reads the "usage" of an answer. The tokens the model spent on thinking are a part of the output. */
export function spendingOf(usage: any) {
  const input = tokens(usage?.prompt_tokens);
  const output = tokens(usage?.completion_tokens);
  const cached = Math.min(input, tokens(usage?.prompt_tokens_details?.cached_tokens));
  const written = Math.min(input - cached, tokens(usage?.prompt_tokens_details?.cache_write_tokens));
  const cost = ((input - cached - written) * PRICE.input + cached * PRICE.cachedInput + written * PRICE.cacheWrite + output * PRICE.output) / 1_000_000;
  return { input, output, cost };
}
