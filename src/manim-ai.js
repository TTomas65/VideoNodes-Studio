// Asks the AI model selected in the app for blocks, checks that they run, and has failures fixed once.
import { generateAiText } from './ai-connections';
import { localizedError } from './i18n';
import { manimSpec } from './manim-fonts';
import { manimGuide } from './manim-guide';
import { loadManimFilm, manimErrorText } from './manim-runtime';
import { maxManimBlocks, readManimBlock } from './manim-settings';

export function parseManimAnswer(answer) {
  const from = answer.indexOf('{');
  const to = answer.lastIndexOf('}');
  let value;
  try { value = JSON.parse(answer.slice(from, to + 1)); } catch { value = null; }
  if (!Array.isArray(value?.blocks)) throw localizedError('Az AI válasza nem volt feldolgozható. Próbáld újra.');
  return {
    reply: typeof value.reply === 'string' ? value.reply.slice(0, 2000) : '',
    blocks: value.blocks.slice(0, maxManimBlocks).filter((block) => typeof block?.code === 'string'),
    remove: Array.isArray(value.remove) ? value.remove.filter((id) => typeof id === 'string') : [],
  };
}

export function mergeManimBlocks(data, { blocks, remove }) {
  // Wired inputs belong to the user: the model neither changes nor removes them.
  const gone = new Set(remove.filter((id) => !data.blocks.some((block) => block.id === id && block.port)));
  const next = new Map(data.blocks.filter(({ id }) => !gone.has(id)).map((block) => [block.id, block]));
  for (const block of blocks) {
    const { port, sourceId, ...change } = block;
    const found = next.get(block.id);
    const prior = found?.port ? undefined : found;
    const merged = readManimBlock({ ...prior, ...change }, prior ? prior.id : found ? crypto.randomUUID() : block.id);
    next.set(merged.id, merged);
  }
  const list = [...next.values()].slice(0, maxManimBlocks);
  return { ...data, tracks: list.reduce((count, block) => Math.max(count, block.track + 1), data.tracks), blocks: list };
}

// Counts the calls, time, tokens and price of one request, over its repair rounds.
export function meter(report) {
  const started = performance.now();
  const stats = { calls: 0, aiMs: 0, checkMs: 0, input: null, output: null, reasoning: null, cached: null, cost: null, listCost: null, limits: null, plan: null, model: '', service: '' };
  const add = (key, value) => { if (Number.isFinite(value)) stats[key] = (stats[key] ?? 0) + value; };
  return {
    async ask(system, prompt, signal, { images, videos, web } = {}) {
      const from = performance.now();
      stats.calls++;
      report({ call: stats.calls, chars: 0, thinking: 0, status: undefined });
      const answer = await generateAiText({ system, prompt, images, videos, web, signal, onProgress: report });
      stats.aiMs += performance.now() - from;
      stats.model = answer.model;
      stats.service = answer.provider ? `${answer.service} (${answer.provider})` : answer.service;
      for (const key of ['input', 'output', 'reasoning', 'cached', 'cost', 'listCost']) add(key, answer.usage?.[key]);
      if (answer.usage?.limits?.length) stats.limits = answer.usage.limits;
      if (answer.usage?.plan !== undefined) stats.plan = answer.usage.plan;
      return answer.text;
    },
    // `current` are the blocks being changed: a block keeps the font chosen for it.
    async check(blocks, width, height, assets, current = []) {
      const from = performance.now();
      const found = [];
      for (const [index, block] of blocks.entries()) {
        report({ stage: 'check', checked: index + 1, total: blocks.length, block: block.name });
        const font = block.font ?? current.find((item) => item.id === block.id)?.font;
        const film = await loadManimFilm(manimSpec({ ...block, font }, assets), width, height);
        if (film.error) found.push({ name: block.name, code: block.code, error: manimErrorText(film.error) });
      }
      stats.checkMs += performance.now() - from;
      return found;
    },
    // Checks of another card count towards the same figure.
    async timed(work) {
      const from = performance.now();
      try { return await work(); } finally { stats.checkMs += performance.now() - from; }
    },
    stats: () => ({ ...stats, totalMs: performance.now() - started }),
  };
}

// What the user attached: texts go into the prompt, pictures travel beside it.
const referenceLines = (sources) => [
  sources?.text,
  sources?.images.length ? `${sources.images.length} image(s) are attached for you to look at. The blocks cannot load them as files: `
    + 'recreate what matters from them with Manim objects.' : '',
];

export async function askManim({ request, data, selected, history, sources, width, height, signal, progress }) {
  const current = data.blocks.filter((block) => !block.port).map(({ id, name, code, track, start, duration, x, y, scale }) =>
    ({ id, name, track, start, duration, x, y, scale, code }));
  const backgrounds = data.blocks.filter((block) => block.port && !block.hidden)
    .map(({ name, track, start, duration }) => ({ name, track, start, duration }));
  const prompt = [
    `Output frame: ${width}x${height}.`,
    `Current blocks (JSON): ${JSON.stringify(current)}`,
    backgrounds.length ? `Background layers wired in from other cards (JSON): ${JSON.stringify(backgrounds)}. `
      + 'Put your blocks on tracks with smaller numbers than these, so that they are drawn above them.' : '',
    selected ? `The selected block is ${selected}.` : '',
    data.fonts?.length ? `Fonts the user uploaded, usable as Text(font="..."): ${JSON.stringify([...new Set(data.fonts.map(({ family }) => family))])}` : '',
    history.length ? `Earlier requests: ${JSON.stringify(history.slice(-6))}` : '',
    ...referenceLines(sources),
    `Request: ${request}`,
  ].filter(Boolean).join('\n');
  const run = meter(progress);
  const first = await run.ask(manimGuide, prompt, signal, sources);
  let answer = parseManimAnswer(first);
  let failed = await run.check(answer.blocks, width, height, data, data.blocks);
  if (failed.length) {
    signal?.throwIfAborted();
    progress({ repair: true });
    answer = parseManimAnswer(await run.ask(manimGuide, [
      prompt,
      `Your previous answer: ${first}`,
      `These blocks failed to run: ${JSON.stringify(failed)}`,
      'Reply with the complete corrected JSON object, containing all blocks of your previous answer.',
    ].join('\n'), signal, sources));
    failed = await run.check(answer.blocks, width, height, data, data.blocks);
  }
  signal?.throwIfAborted();
  return { ...answer, failed, stats: run.stats() };
}

const fixGuide = `${manimGuide}

FIXING ONE BLOCK
You are now given the code of a single block, often copied from elsewhere (Manim Community, ManimGL or old Manim).
Make it run here, changing as little as possible and keeping what it shows. Ignore the answer format above and reply
with one JSON object and nothing else: {"reply": "what was wrong and what you changed, in the user's language",
"code": "the whole corrected python code"}`;

export function parseManimFix(answer) {
  let value;
  try { value = JSON.parse(answer.slice(answer.indexOf('{'), answer.lastIndexOf('}') + 1)); } catch { value = null; }
  if (typeof value?.code !== 'string' || !value.code.trim()) throw localizedError('Az AI válasza nem volt feldolgozható. Próbáld újra.');
  return { reply: typeof value.reply === 'string' ? value.reply.slice(0, 2000) : '', code: value.code };
}

/** Has the model repair or convert the code of one block, and checks the result. */
export async function fixManimWithAi({ code, font, assets, error, instruction, language, sources, width, height, signal, progress }) {
  const prompt = [
    `Output frame: ${width}x${height}. The user's language: ${language}.`,
    error ? `Running it fails with: ${error}` : 'It runs without an error here; follow the request.',
    instruction ? `Request: ${instruction}` : '',
    ...referenceLines(sources),
    `Code (JSON string): ${JSON.stringify(code)}`,
  ].filter(Boolean).join('\n');
  const run = meter(progress);
  let answer = parseManimFix(await run.ask(fixGuide, prompt, signal, sources));
  let failed = await run.check([{ name: '', code: answer.code, font }], width, height, assets);
  if (failed.length) {
    signal?.throwIfAborted();
    progress({ repair: true });
    answer = parseManimFix(await run.ask(fixGuide, [prompt, `Your previous code: ${JSON.stringify(answer.code)}`,
      `It still fails with: ${failed[0].error}`].join('\n'), signal, sources));
    failed = await run.check([{ name: '', code: answer.code, font }], width, height, assets);
  }
  signal?.throwIfAborted();
  return { ...answer, error: failed[0]?.error ?? null, stats: run.stats() };
}
