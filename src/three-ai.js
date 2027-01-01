// Asks the AI model selected in the app for blocks and sounds, runs them, has failures fixed, and
// (if asked) shows the model pictures of the result to improve on.
import { localizedError, t } from './i18n';
import { meter } from './manim-ai';
import { manimDuration } from './manim-settings';
import { threeGuide } from './three-guide';
import { checkThreeBlock, closeThreeLayers, composeThreeFrame, describeThreeBlock, threeErrorText } from './three-runtime';
import { maxThreeBlocks, readThreeBlock } from './three-settings';
import { threeSkills } from './three-skills';
import { checkSounds, mergeThreeSounds, record, soundsForModel } from './sound-ai';
import { maxThreeSounds, storedThreeSound } from './three-sounds';

const jsonOf = (answer) => {
  try { return JSON.parse(answer.slice(answer.indexOf('{'), answer.lastIndexOf('}') + 1)); } catch { return null; }
};
const unreadable = 'Az AI válasza nem volt feldolgozható. Próbáld újra.';

export function parseThreeAnswer(answer) {
  const value = jsonOf(answer);
  // A request for sounds alone may come back without any block.
  if (!Array.isArray(value?.blocks) && !Array.isArray(value?.sounds)) throw localizedError(unreadable);
  const list = (items, most) => (Array.isArray(items) ? items : []).slice(0, most).filter((item) => item && typeof item === 'object');
  return {
    reply: typeof value.reply === 'string' ? value.reply.slice(0, 2000) : '',
    blocks: list(value.blocks, maxThreeBlocks),
    sounds: list(value.sounds, maxThreeSounds),
    remove: Array.isArray(value.remove) ? value.remove.filter((id) => typeof id === 'string') : [],
  };
}

const defaults = async (code, data, width, height) => Object.fromEntries((await describeThreeBlock(
  { code, duration: 4 }, data, width, height)).controls.map(({ key, initial }) => [key, initial]));

/**
 * The timeline with an answer worked in. A block the model only partly returns keeps the rest;
 * where it rewrites code, the user's settings stay for the controls whose default it left alone.
 */
export async function mergeThreeBlocks(data, { blocks, remove = [] }, width, height) {
  // Wired inputs belong to the user: the model neither changes nor removes them.
  const gone = new Set(remove.filter((id) => !data.blocks.some((block) => block.id === id && block.port)));
  const next = new Map(data.blocks.filter(({ id }) => !gone.has(id)).map((block) => [block.id, block]));
  const changed = [];
  for (const raw of blocks) {
    // Position points are the user's: the model neither makes, changes nor removes them.
    const { port, sourceId, keys, ...change } = raw;
    const found = next.get(change.id);
    const prior = found?.port ? undefined : found;
    if (!prior && typeof change.code !== 'string') continue;
    let values = { ...prior?.values, ...change.values };
    if (prior?.values && typeof change.code === 'string' && change.code !== prior.code) {
      const [before, after] = await Promise.all([prior.code, change.code].map((code) => defaults(code, data, width, height)));
      values = { ...Object.fromEntries(Object.entries(prior.values).filter(([key]) => before[key] === after[key])), ...change.values };
    }
    const look = change.look ? { ...prior?.look, ...change.look } : prior?.look;
    const id = prior ? prior.id : crypto.randomUUID();
    const merged = readThreeBlock({ ...prior, ...change, values, look }, id);
    next.set(merged.id, merged);
    if (!prior || ['code', 'values', 'look', 'duration'].some((key) => change[key] !== undefined)) changed.push(merged);
  }
  const list = [...next.values()].slice(0, maxThreeBlocks);
  return { data: { ...data, tracks: list.reduce((count, block) => Math.max(count, block.track + 1), data.tracks), blocks: list }, changed };
}

// What is wrong with the blocks that were made or changed.
async function check(run, data, blocks, width, height, progress) {
  return run.timed(async () => {
    const found = [];
    for (const [index, block] of blocks.entries()) {
      progress({ stage: 'check', checked: index + 1, total: blocks.length, block: block.name });
      let result;
      try { result = await checkThreeBlock(block, data, width, height); }
      catch (issue) { result = { error: { message: issue.uiMessage ?? issue.message } }; }
      const error = result.error ? threeErrorText(result.error)
        : result.coverage < 0.002 ? 'Nothing is visible at any sampled moment: objects are outside the frame, have zero scale or never appear.'
          : result.deterministic === false ? 'The same time gives a different picture when drawn again: the code carries state between frames. Compute everything from t.'
            : null;
      if (error) found.push({ id: block.id, name: block.name, error });
    }
    return found;
  });
}

// A sheet of frames spread over the timeline, as the model would see the video.
async function contactSheet(data, width, height) {
  const duration = manimDuration(data);
  if (!duration || !data.blocks.length) return null;
  const small = 480 / Math.max(width, height);
  const [w, h] = [width, height].map((side) => Math.round(side * small / 2) * 2);
  const count = Math.min(9, Math.max(4, Math.round(duration / 2)));
  const columns = w > h ? 2 : 4;
  const sheet = document.createElement('canvas');
  Object.assign(sheet, { width: w * columns, height: h * Math.ceil(count / columns) });
  const context = sheet.getContext('2d');
  context.fillStyle = '#39404f';
  context.fillRect(0, 0, sheet.width, sheet.height);
  const times = [];
  for (let index = 0; index < count; index++) {
    const time = duration * (index + 0.5) / count;
    const { canvas, layers } = await composeThreeFrame(data, time, w, h);
    closeThreeLayers(layers);
    const [x, y] = [(index % columns) * w, Math.floor(index / columns) * h];
    context.drawImage(canvas, x, y);
    context.strokeStyle = '#ffffff';
    context.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
    context.fillStyle = '#ffff00';
    context.font = '16px sans-serif';
    context.fillText(`t = ${time.toFixed(1)} s`, x + 8, y + 20);
    times.push(Number(time.toFixed(1)));
  }
  return { url: sheet.toDataURL('image/jpeg', 0.85), times };
}

const forModel = (data) => data.blocks.filter((block) => !block.port)
  .map(({ id, name, code, values, look, exit, keys, track, start, duration, x, y, scale }) =>
    ({ id, name, track, start, duration, x, y, scale, ...(keys && { userMotion: true, motionPoints: keys.map(({ at }) => at) }),
      ...(values && { values }), ...(look && { look }), ...(exit && { exit }), code }));

export async function askThree({ request, data: scene, selected, history, sources, style, review, audio = {}, width, height, signal, progress }) {
  const lengths = new Map((scene.sounds ?? []).map(({ id, length, duration }) => [id, { length, duration }]));
  const data = { ...scene, sounds: (scene.sounds ?? []).map(storedThreeSound) };
  const heard = data.sounds.length > 0;
  const backgrounds = data.blocks.filter((block) => block.port && !block.hidden)
    .map(({ name, track, start, duration }) => ({ name, track, start, duration }));
  const aspect = width / height;
  const system = `${threeGuide}\n\n${threeSkills(style, request, heard)}`;
  const makers = [
    audio.music && 'music (describe the music in English)',
    audio.speech && 'speech (the exact words to be spoken, in the language of the video)',
  ].filter(Boolean);
  const prompt = [
    `Output frame: ${width}x${height} pixels; in world units ${aspect >= 1 ? `${(9 * aspect).toFixed(2)} x 9` : `9 x ${(9 / aspect).toFixed(2)}`}.`,
    `Current blocks (JSON): ${JSON.stringify(forModel(data))}`,
    heard ? `Current sounds (JSON): ${JSON.stringify(soundsForModel(data.sounds, lengths))}` : '',
    makers.length ? `Audio models are connected for ${makers.join(' and ')}. For one such recording add a sound with `
      + '"generate": {"kind": "music" or "speech", "text": "..."} instead of "code". Use them only when the request calls for '
      + 'music or narration; effects are still written as code.'
      : 'No audio model is connected: make every sound, music too, with code. Spoken words cannot be made; if they are asked '
      + 'for, say in your reply that a speech model has to be chosen first.',
    backgrounds.length ? `Background pictures wired in from other cards (JSON): ${JSON.stringify(backgrounds)}. `
      + 'Put your blocks on tracks with smaller numbers than these, so that they are drawn above them.' : '',
    selected ? `The selected block or sound is ${selected}.` : '',
    data.images?.length ? `Pictures uploaded to the card, usable as values of type 'image' or in kit.picture(id): ${JSON.stringify(data.images.map(({ id, name }) => ({ id, name })))}` : '',
    data.fonts?.length ? `Fonts the user uploaded, usable as {font: "..."}: ${JSON.stringify([...new Set(data.fonts.map(({ family }) => family))])}` : '',
    history.length ? `Earlier requests: ${JSON.stringify(history.slice(-6))}` : '',
    sources?.text,
    sources?.images.length ? `${sources.images.length} image(s) are attached for you to look at. Blocks can only load the uploaded pictures listed above.` : '',
    `Request: ${request}`,
  ].filter(Boolean).join('\n');
  const run = meter(progress);

  // One request, its answer worked into the timeline.
  async function round(question, base, options) {
    signal?.throwIfAborted();
    const text = await run.ask(system, question, signal, options);
    const answer = parseThreeAnswer(text);
    const merged = await run.timed(() => mergeThreeBlocks(base, answer, width, height));
    const heardNow = await run.timed(() => mergeThreeSounds(base.sounds, answer, audio));
    return { text, answer, data: { ...merged.data, sounds: heardNow.sounds }, changed: merged.changed,
      sounds: heardNow.changed, wanted: heardNow.wanted };
  }
  const timelineNow = (next) => `the timeline is now (JSON): ${JSON.stringify(forModel(next))}`
    + (next.sounds.length ? `, and the sounds (JSON): ${JSON.stringify(soundsForModel(next.sounds, lengths))}` : '');

  let result;
  try { result = await round(prompt, data, sources); }
  catch (issue) {
    if (issue.uiMessage !== unreadable) throw issue;
    progress({ repair: true });
    result = await round(`${prompt}\nYour previous answer was not one valid JSON object. Answer again, with correct JSON escaping.`, data, sources);
  }
  let { reply } = result.answer;
  // Recordings are made once, after the code is in order.
  const { wanted } = result;
  const touched = new Set(result.changed.map(({ id }) => id));
  const sounded = new Set(result.sounds.map(({ id }) => id));
  const checkAll = async (next) => [
    ...await check(run, next.data, next.data.blocks.filter(({ id }) => touched.has(id)), width, height, progress),
    ...await checkSounds(run, next.data.sounds.filter(({ id }) => sounded.has(id)), progress),
  ];
  let failed = await checkAll(result);
  if (failed.length) {
    progress({ repair: true });
    const next = await round([
      prompt,
      `Your previous answer: ${result.text}`,
      `It was applied, and ${timelineNow(result.data)}`,
      `These blocks or sounds have problems: ${JSON.stringify(failed)}`,
      'Reply with the same JSON format, returning the corrected blocks and sounds with their ids and complete code.',
    ].join('\n'), result.data, sources);
    for (const { id } of next.changed) touched.add(id);
    for (const { id } of next.sounds) sounded.add(id);
    failed = await checkAll(next);
    result = next;
  }

  if (review && !failed.length && touched.size) {
    try {
      progress({ stage: 'check', checked: 1, total: 1, block: '' });
      const sheet = await run.timed(() => contactSheet(result.data, width, height));
      if (sheet) {
        progress({ stage: 'review' });
        const next = await round([
          prompt,
          `You answered the request; ${timelineNow(result.data)}`,
          `The attached picture shows frames of the whole video at ${sheet.times.join(', ')} s, left to right, top to bottom `
            + '(the flat grey stands for the transparent background).',
          'Look critically, as a motion designer: overlapping or covered elements, anything cut off by the frame, text too small or '
            + 'unreadable, empty or static stretches, weak hierarchy, poor use of the frame. Fix what is clearly worth fixing and '
            + 'reply in the same JSON format with only those blocks. If it is good, reply with an empty "blocks" list.',
        ].join('\n'), result.data, { images: [sheet.url], web: sources?.web });
        if (next.changed.length || next.sounds.length || next.answer.remove.length) {
          const broken = [...await check(run, next.data, next.changed, width, height, progress),
            ...await checkSounds(run, next.sounds, progress)];
          // A change that does not run is left out; the checked timeline stays.
          if (!broken.length) {
            for (const { id } of next.sounds) sounded.add(id);
            result = next;
            reply = [reply, next.answer.reply].filter(Boolean).join('\n\n');
          }
        }
      }
    } catch (issue) {
      if (signal?.aborted) throw issue;
      // The review is an extra: its failure does not lose what was made.
    }
  }
  signal?.throwIfAborted();
  if (wanted.length) {
    const recorded = await record(wanted, audio, result.data.sounds, { signal, progress });
    result = { ...result, data: { ...result.data, sounds: recorded.sounds } };
    for (const id of recorded.ids) sounded.add(id);
    failed = [...failed, ...recorded.failed];
  }
  return { reply, data: result.data, touched: [...touched].filter((id) => result.data.blocks.some((block) => block.id === id)),
    sounded: [...sounded].filter((id) => result.data.sounds.some((sound) => sound.id === id)), failed, stats: run.stats() };
}

const fixGuide = (request) => `${threeGuide}

${threeSkills('auto', request)}

FIXING ONE BLOCK
You are now given the code of a single block, possibly pasted from elsewhere (a Three.js example with its own renderer,
loop and imports). Make it run here as a block, changing as little as possible and keeping what it shows. Ignore the
answer format above and reply with one JSON object and nothing else:
{"reply": "what was wrong and what you changed, in the user's language", "code": "the whole corrected code"}`;

/** Has the model repair, convert or change the code of one block, and checks the result. */
export async function fixThreeWithAi({ block, assets, code, error, instruction, language, sources, width, height, signal, progress }) {
  const prompt = [
    `Output frame: ${width}x${height}. The block lasts ${block.duration} s. The user's language: ${language}.`,
    error ? `Running it fails with: ${error}` : 'It runs without an error here; follow the request.',
    instruction ? `Request: ${instruction}` : '',
    sources?.text,
    `Code (JSON string): ${JSON.stringify(code)}`,
  ].filter(Boolean).join('\n');
  const run = meter(progress);
  const system = fixGuide(instruction);
  const ask = async (question) => {
    const value = jsonOf(await run.ask(system, question, signal, sources));
    if (typeof value?.code !== 'string' || !value.code.trim()) throw localizedError(unreadable);
    return { reply: typeof value.reply === 'string' ? value.reply.slice(0, 2000) : '', code: value.code };
  };
  const test = (next) => check(run, assets, [{ ...block, code: next }], width, height, progress);
  let answer = await ask(prompt);
  let failed = await test(answer.code);
  if (failed.length) {
    signal?.throwIfAborted();
    progress({ repair: true });
    answer = await ask([prompt, `Your previous code: ${JSON.stringify(answer.code)}`, `It still fails with: ${failed[0].error}`].join('\n'));
    failed = await test(answer.code);
  }
  signal?.throwIfAborted();
  return { ...answer, error: failed[0]?.error ?? null, stats: run.stats() };
}
