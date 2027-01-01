// Craft notes handed to the model with a request: how to move, compose and light, and what each
// kind of video needs. Written for this card; the motion and material figures draw on the MIT
// licensed agent skills named in public/licenses/three-ai-skills.txt.

const motion = `CRAFT: MOTION
- Pick one motion personality per video and keep it: premium 0.5-0.8 s moves, no overshoot; corporate 0.3-0.5 s,
  barely any; playful 0.25-0.4 s with 10-20% overshoot; energetic 0.15-0.3 s with strong overshoot.
- Arrive with 'enter' (fast start, long settle), leave with 'exit' (shorter, 60-70% of the entrance), travel with
  'move'. Linear only for endless rotation and drift. Large or full-screen moves take longer than small ones.
- Stagger groups: 0.04-0.08 s per letter or list item in a grid, 0.15-0.25 s per card; the whole reveal under 0.8 s.
  Start from the focal point or in reading order.
- One hero at a time. At most about a third of the elements move strongly at once; the rest hold or only breathe.
- After something arrives, let it rest (at least 0.6 s for an object, longer for text) with a gentle life of its own:
  a slow turn of a few degrees, a small float, a slow push of the camera. Never freeze, never jitter.
- Layer the movement: the main move, then the parts that follow 0.05-0.1 s later, then light and decoration.
- Camera: one slow motion per shot (push in, arc, or rise), 2 s or longer, eased. Do not combine fast camera and fast
  object motion.
- A burst (confetti, flash, particles) marks a single climax, not every beat.`;

const composition = `CRAFT: COMPOSITION AND TYPE
- Every moment needs a clear focal point and hierarchy: one large thing, at most two small ones.
- Capital height at 16:9 (frame 9 units high): headline 1.1-1.9, subheading 0.4-0.55, body 0.28-0.36, never under 0.22.
- Reading time: at least 0.35 s per word plus 0.8 s, fully visible and still enough to read.
- Margins: 5% to every edge at least, 10% for text. Plan for the blocks that are on screen at the same time: give each
  its own area (for example headline in the upper third, hero in the middle, call to action below) with x, y, scale or
  with positions in the code. Text of different blocks must never overlap.
- The background is unknown (often a photo): give text depth, a shadow or a panel so that it reads on light and dark.
- At most 2 fonts and a palette of one dominant, one accent and white or near black. Use the same accent in all blocks.`;

const materials = `CRAFT: LIGHT AND MATERIALS
- Metal and glass are only as good as what they reflect: pick the environment for the mood ('studio' clean, 'softbox'
  product, 'neon' tech, 'sunset' / 'warm' lifestyle). Flat faces facing the camera reflect little: give them bevels,
  a slight tilt or a slow turn so highlights travel across them.
- Premium looks: dark metal or ceramic with one gold or neon accent; glass or frosted glass with seeThrough over a
  background picture; carPaint for saturated colour with a glossy coat.
- Glass needs something to show: other objects in the same block behind it, or seeThrough. Use few transmissive meshes.
- Bloom only with neon, emissive or very bright parts (0.4-0.9); never on a scene of text and plain surfaces.
- Ground objects with kit.contactShadow when they stand or hover over a floor.
- Performance: under 300 meshes; repeat shapes with kit.swarm; sphere segments around 48-64; no per-frame geometry
  rebuilding except for a few small meshes.`;

export const soundDesign = `CRAFT: SOUND DESIGN
- Give the video a sound identity: one key and a small family of timbres. Tonal effects (chimes, pops) use notes of
  that key, so that they never clash with the music.
- Layer an important moment: a low body (sine sweep down), a texture (filtered noise) and a short bright transient.
- Movement sounds follow the movement: pitch or cutoff rises while something grows or approaches and falls as it leaves;
  pan follows it across the frame.
- Less is more: accent the entrances that matter, not every element; leave at least 0.15 s between accents. A list can
  tick with a soft pop per item, each a little higher than the one before.
- Music under speech or effects stays quiet, with a 0.5-1 s fade in and a 1-2 s fade out at the end of the video.
- Moods: premium - soft sine chimes, long reverb; tech - short square and FM blips, filtered noise; playful - pops,
  rising notes; dramatic - risers, deep impacts, brown noise rumbles; calm - triangle pads, slow attacks.
- Before you answer: does every effect land on something visible, and is the loudest moment the most important one?`;

const review = `CRAFT: BEFORE YOU ANSWER, CHECK
- Does something meaningful show in the first 0.5 s, and does the video end on a settled, readable frame?
- Is there any stretch with nothing happening longer than 2 s, or two strong things fighting for attention?
- Does anything leave the frame or cover text of another block at the same time? Does 9:16 still work?
- Are all texts, colours and pictures in params()? Is every frame a function of t only?`;

export const threeStyles = {
  auto: 'Automatikus',
  advert: 'Reklámanimáció',
  product: 'Termékbemutató',
  presentation: 'Prezentáció',
  showcase: '3D látványjelenet',
  data: 'Adatvizualizáció',
  logo: 'Logóanimáció',
};

const styles = {
  advert: `KIND: ADVERT
- Structure: hook (the first 1.5-2 s: the boldest image or promise), value (what you get, one idea per beat), proof
  (number, badge, quote), call to action (last 2-3 s, still, with the brand).
- 6 s: hook + offer + CTA. 15 s: hook 0-2, 2-3 benefits 2-10, proof 10-12, CTA 12-15. 30 s: add a short problem
  before the solution and a second proof.
- Cuts and hand-overs every 1.5-3 s. Overlap an exit with the next entrance by 0.2-0.3 s so the screen is never empty.
- Typical blocks: backdrop decoration (long, bottom track), product or hero (middle), one headline per beat, a badge or
  price, the CTA.`,
  product: `KIND: PRODUCT SHOWCASE
- The product is the hero for the whole time: one long block with a calm turn and a slow camera, built with care
  (LatheGeometry, rounded boxes, labels, caps, seams) in carPaint, metal, glass or ceramic with contact shadow.
- Features come one at a time in their own blocks beside it, 2.5-3.5 s each, never covering it. End with name and CTA.`,
  presentation: `KIND: PRESENTATION
- One idea per section, 4-8 s each: title, then points, figures, steps, summary. Calm corporate motion, no overshoot.
- Each section is its own block (or title plus content blocks) so the user can reorder and retime them. A thin
  persistent element (a corner mark or progress line) may run through on its own track.
- Prefer lists, steps, charts and large numbers over sentences. Leave generous reading time.`,
  showcase: `KIND: 3D SHOWCASE
- Depth is the point: objects at several distances, a slowly moving camera, reflective and transmissive materials,
  soft bloom where light sources are. Build one strong composition and let it evolve: assemble, transform, disassemble.
- Separate blocks for the centrepiece, the surrounding elements and any caption.`,
  data: `KIND: DATA VISUALISATION
- Show one message per chart. Bars grow from their base, values count up with them, the key value gets the accent colour
  and arrives last. Label directly, no clutter. Data, labels and unit are in params with type 'lines' for the rows.
- Title, chart and takeaway are separate blocks.`,
  logo: `KIND: LOGO ANIMATION
- 4-6 s: parts assemble or the mark turns in (0-1.5 s), one accent moment (light sweep, ring, particles) at 1.5-2.5 s,
  then hold completely readable for at least 2 s. Use the user's picture if one is listed, otherwise 3D letters.`,
};

// Words in a request that point to a kind, in Hungarian and English.
const hints = {
  advert: /rekl[aá]m|hirdet|akci[oó]|advert|\bad\b|promo|kamp[aá]ny|sale/i,
  product: /term[eé]k|product|palack|doboz|kozmetik|telefon/i,
  presentation: /prezent[aá]|el[oő]ad[aá]s|bemutatkoz|presentation|slide|pitch/i,
  data: /diagram|grafikon|adat|statiszt|chart|data|graph|sz[aá]zal[eé]k/i,
  logo: /log[oó]/i,
  showcase: /l[aá]tv[aá]ny|3d jelenet|showcase|cinematic|filmszer/i,
};

const soundWords = /hang|zene|zaj|effekt|narr[aá]|besz[eé]d|sound|music|audio|sfx|voice/i;

/** The craft notes for a request: the general ones, and those of the chosen or recognised kind. */
export function threeSkills(style, request, heard = false) {
  const kinds = style && style !== 'auto' ? [style] : Object.keys(hints).filter((key) => hints[key].test(request)).slice(0, 2);
  const sound = heard || soundWords.test(request) ? [soundDesign] : [];
  return [motion, composition, materials, ...kinds.map((key) => styles[key]).filter(Boolean), ...sound, review].join('\n\n');
}
