// Ready-made example timelines of the AI Three.js card, put together from library blocks. Like the
// other examples of the app they are English films, so their texts are not translated.
import { localizedThreeCode, threeBlocks, threeExtensions } from './three-blocks';

const library = [...threeBlocks, ...threeExtensions];

const clip = (key, name, track, start, duration, values, placement = {}) => ({
  id: `${key}-${start}-${track}`, name, code: localizedThreeCode(library.find((item) => item.key === key).code),
  ...(values && { values }), track, start, duration, ...placement,
});

const out = (effect, time = 0.4) => ({ exit: { effect, time } });

export const threeExampleTimelines = [
  { key: 'launch', name: 'Product launch advert', tracks: 3, blocks: () => [
    clip('title', 'Opening title', 0, 0, 3.4, { title: 'NEW AURORA', subtitle: 'Pure taste, fresh design' }, out('zoom')),
    clip('product', 'Bottle on the podium', 1, 3, 8.2, { brand: 'AURORA' }, { x: 0.2, scale: 0.85, ...out('fade') }),
    clip('words', 'Three promises', 0, 3.4, 5.1, { words: 'Pure.\nCold.\nYours.' }, { x: -0.22, scale: 0.6 }),
    clip('badge', 'Launch offer', 0, 8.5, 2.7, { big: '-30%', small: 'Launch week only' }, { x: -0.24, scale: 0.75, ...out('shrink') }),
    clip('title', 'Call to action', 0, 11, 4, { title: 'AURORA', subtitle: 'Order today', look: 'gold' }),
    clip('confetti', 'Confetti', 1, 11.2, 3.8),
    clip('sparkles', 'Sparkles', 2, 0, 15),
  ] },
  { key: 'data', name: 'Data story', tracks: 2, blocks: () => [
    clip('title', 'Title', 0, 0, 3.4, { title: 'GROWTH 2026', subtitle: 'A year in numbers', look: 'iridescent' }, out('fade')),
    clip('bars', 'Revenue by quarter', 0, 3.4, 5.1, { title: 'Quarterly revenue', data: 'Q1: 42\nQ2: 58\nQ3: 71\nQ4: 96', unit: ' M$' }, out('left')),
    clip('donut', 'Market share', 0, 8.5, 4.5, { title: 'Market share', data: 'Us: 48\nSecond: 27\nThird: 15\nOther: 10' }, out('fade')),
    clip('counter', 'Happy customers', 0, 13, 4, { after: '+', caption: 'happy customers' }),
    clip('sparkles', 'Sparkles', 1, 0, 17, { color: '#93c5fd', count: 70 }),
  ] },
  { key: 'intro', name: 'Presentation intro', tracks: 3, blocks: () => [
    clip('title', 'Welcome', 0, 0, 4.2, { title: 'WELCOME', subtitle: 'Our company in one minute', look: 'crystal', color: '#a5b4fc' }, out('top')),
    clip('lowerThird', 'Speaker', 1, 0.8, 3.4, { name: 'Anna Smith', role: 'Head of Product' }, out('left')),
    clip('bullets', 'Why us', 0, 4.2, 5.2, { heading: 'Why choose us?', items: 'Fast delivery\nTwo year warranty\nPersonal support' }, out('fade')),
    clip('steps', 'How it works', 0, 9.4, 5.6, { items: 'Idea\nDesign\nProduction\nHandover' }),
    clip('glass', 'Floating glass', 2, 0, 15),
  ] },
];

/** The example of a key, with the blocks' own copies. */
export function exampleThreeTimeline(key) {
  const { tracks, blocks } = threeExampleTimelines.find((item) => item.key === key);
  return { ports: 1, tracks, blocks: blocks() };
}
