// The AI chat of the sound effects card: it asks the selected model for sounds, runs them, has
// failures fixed, and has the audio models make music and speech if those were chosen.
import { localizedError } from './i18n';
import { meter } from './manim-ai';
import { checkSounds, mergeThreeSounds, record, soundsForModel } from './sound-ai';
import { sfxGuide } from './sound-guide';
import { soundDesign } from './three-skills';
import { storedThreeSound } from './three-sounds';

const unreadable = 'Az AI válasza nem volt feldolgozható. Próbáld újra.';

function parseAnswer(answer) {
  let value = null;
  try { value = JSON.parse(answer.slice(answer.indexOf('{'), answer.lastIndexOf('}') + 1)); } catch { /* reported below */ }
  if (!Array.isArray(value?.sounds) && !Array.isArray(value?.remove)) throw localizedError(unreadable);
  const list = (items) => (Array.isArray(items) ? items : []).filter((item) => item && typeof item === 'object').slice(0, 80);
  return {
    reply: typeof value.reply === 'string' ? value.reply.slice(0, 2000) : '',
    sounds: list(value.sounds),
    remove: Array.isArray(value.remove) ? value.remove.filter((id) => typeof id === 'string') : [],
  };
}

/** Records one piece with an audio model alone, without asking a text model. */
export async function generateRecording({ kind, text, audio, start, track, sounds, signal, progress }) {
  return record([{ kind, text, placement: { start, track, ...(kind === 'music' && { duration: null }) } }], audio, sounds, { signal, progress });
}

/** `data` is the scene of the card; the answer is worked into its sounds, which are returned stored. */
export async function askSfx({ request, data, selected, history, sources, audio = {}, signal, progress }) {
  const lengths = new Map(data.sounds.map(({ id, length, duration }) => [id, { length, duration }]));
  const stored = data.sounds.map(storedThreeSound);
  const system = `${sfxGuide}\n\n${soundDesign}`;
  const makers = [
    audio.music && 'music (describe the music in English)',
    audio.speech && "speech (the exact words to be spoken, in the language of the request unless told otherwise)",
  ].filter(Boolean);
  const prompt = [
    `Current sounds (JSON): ${JSON.stringify(soundsForModel(stored, lengths))}`,
    makers.length ? `Audio models are connected for ${makers.join(' and ')}. For one such recording add a sound with `
      + '"generate": {"kind": "music" or "speech", "text": "..."} instead of "code". Use them only when the request calls for '
      + 'real music or narration; effects, and simple music, are written as code.'
      : 'No audio model is connected: make every sound, music too, with code. Spoken words cannot be made; if they are asked '
      + 'for, say in your reply that a speech model has to be chosen first.',
    selected ? `The selected sound is ${selected}.` : '',
    history.length ? `Earlier requests: ${JSON.stringify(history.slice(-6))}` : '',
    sources?.text,
    sources?.images.length ? `${sources.images.length} image(s) are attached for you to look at.` : '',
    `Request: ${request}`,
  ].filter(Boolean).join('\n');
  const run = meter(progress);

  async function round(question, base) {
    signal?.throwIfAborted();
    const text = await run.ask(system, question, signal, sources);
    const answer = parseAnswer(text);
    const merged = await run.timed(() => mergeThreeSounds(base, answer, audio));
    return { text, answer, sounds: merged.sounds, changed: merged.changed, wanted: merged.wanted };
  }

  let result;
  try { result = await round(prompt, stored); }
  catch (issue) {
    if (issue.uiMessage !== unreadable) throw issue;
    progress({ repair: true });
    result = await round(`${prompt}\nYour previous answer was not one valid JSON object. Answer again, with correct JSON escaping.`, stored);
  }
  const { reply } = result.answer;
  const { wanted } = result;
  const sounded = new Set(result.changed.map(({ id }) => id));
  const check = (sounds) => checkSounds(run, sounds.filter(({ id }) => sounded.has(id)), progress);
  let failed = await check(result.sounds);
  if (failed.length) {
    progress({ repair: true });
    const next = await round([
      prompt,
      `Your previous answer: ${result.text}`,
      `It was applied, and the sounds are now (JSON): ${JSON.stringify(soundsForModel(result.sounds, lengths))}`,
      `These sounds have problems: ${JSON.stringify(failed)}`,
      'Reply with the same JSON format, returning the corrected sounds with their ids and complete code.',
    ].join('\n'), result.sounds);
    for (const { id } of next.changed) sounded.add(id);
    failed = await check(next.sounds);
    result = next;
  }
  signal?.throwIfAborted();
  let { sounds } = result;
  if (wanted.length) {
    const recorded = await record(wanted, audio, sounds, { signal, progress });
    sounds = recorded.sounds;
    for (const id of recorded.ids) sounded.add(id);
    failed = [...failed, ...recorded.failed];
  }
  return { reply, sounds, sounded: [...sounded].filter((id) => sounds.some((sound) => sound.id === id)), failed, stats: run.stats() };
}
