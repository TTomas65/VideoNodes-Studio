// Runs the code of one sound of the AI Three.js card and hands back its samples. Like the picture
// worker, it takes the ways out of itself away before it runs anything.
import { describeControls } from './block-params';
import { createSoundKit, seededRandom, soundRate } from './sound-kit';
import { forbiddenCode, lockWorker } from './three-lockdown';

const RealFunction = Function;
const send = self.postMessage.bind(self);

const hash = (text) => {
  let value = 2166136261;
  for (let i = 0; i < text.length; i++) value = Math.imul(value ^ text.charCodeAt(i), 16777619);
  return value >>> 0;
};

function problem(issue, lines) {
  const at = /<anonymous>:(\d+):\d+/.exec(issue?.stack ?? '');
  const line = at ? Number(at[1]) - 3 : null;
  return { type: issue?.name ?? 'Error', message: String(issue?.message ?? issue), line: line >= 1 && line <= lines ? line : null };
}

self.onmessage = ({ data: { id, code, values, duration } }) => {
  send({ id, started: true });
  lockWorker(self);
  const controls = [];
  const random = seededRandom(hash(code));
  Math.random = seededRandom(hash(code) ^ 0x5f3759df);
  const kit = createSoundKit({ duration, random });
  let error = null;
  try {
    const forbidden = forbiddenCode(code);
    if (forbidden) throw new Error(forbidden);
    const run = new RealFunction('sound', 'params', 'duration', 'sampleRate', 'random', `"use strict";\n${code}`);
    run(kit.sound, (schema) => describeControls(schema, values, controls), duration, soundRate, random);
  } catch (issue) { error = problem(issue, code.split('\n').length); }
  const { left, right, peak } = kit.finish();
  send({ id, result: { left, right, peak, controls, error } }, [left.buffer, right.buffer]);
};
