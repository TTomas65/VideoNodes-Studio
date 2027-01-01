# VideoNodes Studio

**Version: 0.52 Beta**

![VideoNodes Studio cover image](ikons/3D_VideoNodle_Studio.jpg)

**VideoNodes is an open-source project in active development!** Development is still in a very early beta stage, and several features can already be used to create engaging video animations.

VideoNodes Studio is a node-based creative environment for building dynamic video presentations, motion graphics, animations, and interactive visual experiences through a flexible, modular visual workflow. Connect animated text, backgrounds, media, transitions, and audio on the canvas. Preview individual cards, build a layered composition, and export a video or a standalone HTML page.

[**Try VideoNodes Studio online**](https://present-fflow.spectacularnarwhal10.chatgpt.site/)

![The English VideoNodes Studio workspace showing the Start_Animation project and its connected cards](docs/screenshots/workspace.jpg)

## Version history

### 0.52 Beta — 2027-01-01

Two new cards, and copy and paste on the timelines.

- Added the [AI Three.js card](#ai-threejs): animated 3D scenes, adverts, and presentation videos with reflective metal, glass, and glow, on a layered block timeline. Build them from 17 ready-made blocks, write JavaScript, or ask an AI model.
- **Position points** move, resize, turn, and fade a block smoothly between the moments you set.
- Added the [Sound effects card](#sound-effects): sound tracks with 58 ready-made sounds, a sound generator that works without AI, your own audio files, and AI sound, music, and speech.
- The AI Three.js card has sound tracks of its own and inputs for **Audio** and **Sound effects** cards, and its AI chat can add sound to a finished animation.
- **Copy, paste, and duplicate** in the AI ManimGX, AI Three.js, and Sound effects editors, with `Ctrl+C`, `Ctrl+X`, `Ctrl+V`, `Ctrl+D`, buttons, and the right-click menu. The former **Copy** button is now called **Duplicate**.
- **Sources and attachments** also accept videos.
- **HTML export** accepts the AI Three.js card in every input, plays its sound, and has a new **Media only** layout.

### 0.51 Beta — 2026-12-30

- Added a second sample project, **BUEK_2027! _HUN**: a three-minute New Year presentation in Hungarian, built with the [AI ManimGX card](#ai-manimgx) on a blackboard background, with a transition and a 3D end title. Open it from **Load** in the header, next to **Start_Animation**.
- Fixed a crash of the AI ManimGX editor (`Cannot read properties of undefined (reading 'duration')`) that could happen when a block changed while the length of a new block was being set.
- Added missing English texts in the AI ManimGX editor: **Choose another picture** and **Move the block**.

### 0.50 Beta — 2026-12-30

Updates to the [AI ManimGX card](#ai-manimgx):

- **Exit effects** are now available for every block that did not have one, with an adjustable length.
- **Content settings stay editable.** Select a block made from the library again to change its texts, colors, sizes, fonts, and effects. The blocks of the example timelines have these settings too.
- **Create controls from the code** reads a block written by hand or by AI, and offers controls for its colors, numbers, texts, and options.
- **Restore the state before the changes** takes a block back to how it was before you used its controls.
- Added **Undo** and **Redo** to the editor, also on `Ctrl+Z` and `Ctrl+Y`.
- Fixed content being cut off when a block is moved, shrunk, or rotated, most visibly after switching a 16:9 animation to a portrait output.

### 0.49 Beta — 2026-12-29

- Added the [AI ManimGX card](#ai-manimgx): animated titles, formulas, function graphs, shapes, pictures, and 3D scenes on a layered block timeline. Build them from the block library, write ManimGX code, or ask an AI model for them.
- Added three one-minute example timelines in English: **Inside a Neural Network**, **Calculus in Motion**, and **Pictures and Shapes in 3D**.
- Added optional block extensions: **Spotlight**, **Speech bubble**, **Flow chart**, **Percentage meter**, and **Neural matrix network**.
- The timeline of the card has a zoom and scroll bar, box selection, and moving, copying, and deleting several blocks at once.
- Added **Claude Code CLI** and **Codex CLI** as [AI connections](#ai-connections), so a locally run app can use the program you are already signed in to. Codex can also generate images.
- Added **Sources and attachments** for AI requests: web pages, images, PDF documents, and text files.

### 0.48 Beta — 2026-12-27

- Added **New workflow** to the header. Start with an empty canvas and choose whether to save or discard unsaved changes when prompted.
- Added a right-click menu to card headers. Duplicate a card with its settings, delete it, or pin it in place. Pinning survives project saves and restores and keeps the card in place during dragging and auto-arrange.
- Added **Raindrops** to [Layer Effect](#layer-effect). Choose from five rain modes and adjust the droplets, trails, refraction, mist, or lightning.

### 0.47 Beta — 2026-12-26

- Added the [Audio visualizer card](#audio-visualizer). Connect an Audio card and choose from eight audio-reactive effects, each with its own shape, color, size, and motion settings. The visualizer has a decorative backdrop on its card and in its editor, and is transparent over the media below in the Video Editor, renders, the Video player, and HTML exports.
- In the Video Editor, the visualizer is a single clip with a waveform. Move it, split it, fade it, or mute it like an audio clip, and the picture follows the sound.
- Added the [Layer Effect card](#layer-effect) with six glass and distortion effects: Striped glass, Liquid glass, Wave warp, Frosted glass, Color prism, and Water ripples. Apply it to a connected source, or place it in the Video Editor as an adjustment layer over the tracks below.
- Added three [transitions](#scenes-transitions-and-audio): **Hex pigment swap**, **Hex shatter and reassemble**, and **Liquid reveal**.
- Added a **Stop** button with a red glow to the header while a video renders. Stopping discards the unfinished file and leaves the workspace ready for the next render.
- Grouped the card library into collapsible **Text**, **Images and videos**, **Audio**, **Effects**, and **Exports** sections. The browser remembers which sections are closed.

### 0.46 Beta — 2026-12-25

- Added 39 procedural PBR presets to the new **VideoNodes Studio · Factory materials** collection below the Caldera collection. The new materials include perforated steel, open wire meshes, crushed crystal glass, carbon fiber, fabric, wood, and ceramic tiles.
- Added a rotatable pedestal cube to the Texture Generator alongside the sphere. Both shapes support live preview and the high-resolution studio render. Glass now shows sharper studio reflections and visible rear contours on both preview shapes and on 3D lettering, including lettering with connected glass materials.
- Added more built-in finishes to **3D Texts**, including patterned metals, stone, plastics, and carbon fiber.
- Added numbered material inputs to **3D Texts**. Use **+** to add inputs, then choose any combination of front, edge, side, and back surfaces and set the pattern density for each input. When two materials share a surface, the higher-numbered input takes priority.
- 3D text and styling presets can now embed the connected material maps, surface selections, and densities. The saved look can be restored without connecting the original Texture Generator cards.

### 0.45 Beta — 2026-12-24

- Added the [Texture Generator](#texture-generator). Create six PBR maps from an uploaded image or a connected AI image, save and reload portable materials, or choose from 24 bundled Caldera materials.
- Added live material previews and an 888 × 888 studio render with soft shadows, reflections, and a progress indicator. Adjust texture contrast, light transmission, and refraction on both generated and imported materials.
- Connect materials to [3D Texts](#3d-text), choose which surfaces use them, and adjust texture density on the lettering. The front face can now be recessed or raised, with an option to mirror its profile on the back.
- Added **Spore · Particle flow** to [Generated patterns](#backgrounds). It can form a floating particle cluster or a rolling surface, with controls for grain density, motion, lighting, and camera.
- Added **Surge · Cobalt particle wave** as a bundled background extension. Pan the camera, push the particles with the pointer, animate a preset pointer path for export, and recolor the wave from a shared gradient palette.

### 0.44 Beta — 2026-12-21

- Added the [3D Ribbon Text card](#3d-ribbon-text) with four motion presets, beveled metallic surfaces, optional arrowheads, and adjustable camera motion.
- Letter strokes now travel into place along long, rounded 3D paths. Supporting ribbons run behind the lettering, and the path planner routes ribbons around one another when their paths come too close.
- Connect ribbon text to the Video Editor, Image and video animation, FFmpeg Render, or use it for responsive headings and overlays in standalone HTML exports.
- Added **Fibril Motion** to [Generated patterns](#backgrounds) with 18 styles and editable colors, motion, filament geometry, lighting, and camera settings. The effect supports animated and static backgrounds and runs locally in previews, video renders, and offline HTML exports. [Fibril Motion project](https://github.com/pradeepxkapoor/fibril-motion)

### 0.43 Beta — 2026-12-19

- Added the [HTML export card](#html-export) with a live desktop and mobile preview, a separate browser preview, and standalone HTML downloads that embed the media and playback engine.
- Added six page layouts, including **Cinema 2** for media behind the entire page and **Cinema 3** for media confined to the header with a black or white About section.
- Added a linked brand name, PNG logo upload, and an editable logo link. The default GitHub icon opens the VideoNodes Studio repository in a new tab.
- Added responsive 3D headlines and subtitles, and a full-width **Extra layer** for animated 2D or 3D text above the other header elements.
- HTML pages now start playing when opened. The playback icon and built-in background are visible by default and can be turned off in the editor.

### 0.42 Beta — 2026-12-15

- Added a pulsing **Download video** button to the main header in every workspace view. The latest export stays available there until you download it or another render finishes.
- Added per-track visibility, a separate mute control for video audio, and a stereo level meter on the right of the Video Editor timeline. A video's picture effects no longer interrupt its embedded audio, and aligned cutout layers share the source audio without doubling it.
- Added configurable entrance and exit effects for images and videos, and fade-in and fade-out curves for audio clips. Click an effect marker on the timeline to reopen its settings.
- Extended object masking to still images as well as video. An image cutout can stay on its own layer for the full length of the clip.
- Added a resizable timeline scrollbar, an editable pixels-per-second scale, and a **Fit entire timeline** control. Drag the middle of the scrollbar to pan and either end to zoom.
- Added undo and redo to the Video Editor and the main canvas. Pressing `Delete` immediately after splitting a clip now removes only the selected clip.

### 0.41 Beta — 2026-12-15

- Removed the 42 MB project save limit and the 100-card limit for creating and loading projects.
- Added portable `.videonodes` project files that store video, audio, images, and masks alongside the project settings. The project loader also opens older JSON saves.
- Reduced memory use during long exports by encoding MP4 frames in batches, writing encoded video to temporary browser storage where supported, and combining video and audio incrementally. The export frees the software encoder's memory when it finishes.

## Install and run locally

Install **Node.js 22** with npm and Git. Clone the repository, then start the development server.

```bash
git clone https://github.com/TTomas65/VideoNodes-Studio.git
cd VideoNodes-Studio
npm ci
npm run dev
```

Open the address printed by Vite, normally `http://127.0.0.1:5173`. Leave the terminal running while you use the editor. Press `Ctrl+C` to stop it.

To build and test a production bundle locally:

```bash
npm run build
npm run preview
```

Vite writes the site to `dist/`. The build includes the encoder assets it needs to serve alongside the editor. The browser loads the appropriate encoder on the first export in each format, so the first render can take longer. Use the local preview server to test the build and serve the full `dist/` directory on an HTTPS static host to deploy it.

VideoNodes Studio opens in English on first launch. Choose **English** or **Magyar** (Hungarian) in **Properties → System settings → Language**. The browser remembers the choice. **Browser capabilities** tests WebGL, WebGL 2, and WebGPU and shows compatibility details and information from the latest render. Some generated backgrounds require WebGL or WebGL 2. Card warnings identify features that need capabilities the browser lacks.

## Make your first video

1. The default **Start_Animation** project combines animated 3D titles and generated backgrounds in the **Video Editor**, then connects that composition to **FFmpeg Render** and the **Video player**. Select **Sample** to reopen it. **Load** also offers **BUEK_2027! _HUN**, a longer example made with AI ManimGX.
2. Press play on the **Video player** card to watch the live sequence.
3. Open **Edit 3D text** on a title card or **Edit background** to change the visuals.
4. Open **Video Editor** to change the order, timing, layering, or positioning of the clips.
5. Select **Start rendering** on the **FFmpeg Render** card. Use **Download video** in the header or play the finished video in the **Video player**.

Each connected scene gets its length from its source and timeline settings. For a smaller graph, connect a Text card to **Scene 01**, a Background card to the renderer, and a Video player to the renderer’s output.

## Canvas and cards

The card library is divided into **Text**, **Images and videos**, **Audio**, **Effects**, and **Exports**. Click a section heading to open or close it. Click or drag a card from the library to add it. Drag between compatible output and input ports to connect cards. Drag a card by its header to move it and use its bottom-right corner to resize it. Click the midpoint of a connection to reveal its delete command, or select a card or connection and press `Delete`.

Right-click a card header for **Duplicate**, **Pin**, **Unpin**, and **Delete**. A duplicate starts beside the original with its own settings and ports ready to connect. Pinned cards stay in place when you drag a group or use auto-arrange. Use **New workflow** in the header to clear the canvas and start a blank project.

Use the minimap, canvas search, zoom, and fit controls to navigate a large graph. Auto-arrange aligns cards to the grid and lays out each group before positioning it on the canvas. You can group a marquee selection of cards and give the group a name and a translucent color. The connection control switches between curved cables and right-angle routing. Highlights travel along active connections during live preview and rendering. **Undo** and **Redo** in the canvas toolbar keep up to 40 edits for the open project.

**Expanded panels** controls the sidebars and console together. **Full view** gives the canvas almost the entire screen and keeps essential controls in a compact top bar. The GitHub icon beside the search field opens the project repository in a new tab.

## Text and animation

![The text editor with its caption preview, editing toolbar, and animated motion presets](docs/screenshots/text-animation.jpg)

**Edit text** supports up to 20,000 characters, including multiple lines. Select part of a word or any other span to change its font, size, color, or style. Paragraph alignment applies to the selected paragraphs, or to the whole caption when there is no selection. Font sizes are expressed in pixels relative to a Full HD frame. Built-in styles cover headings, lower thirds, and other common presentation layouts.

- **Fonts and colors.** Live side panels let you try fonts and colors before applying them. Inter ships with the app, and the default font selector uses Google Fonts. The local server can also list installed fonts on supported Windows and Linux setups. A project stores a font reference, so a custom local font also needs to be installed on other machines that use it. The shared palette supports a hue wheel, HEX and RGB fields, shade swatches, and a gradient generator.
- **Position.** Choose an anchor on the frame, adjust horizontal and vertical offsets, and set rotation or perspective tilt. **Reset position** restores the offsets, rotation, and tilt for the current anchor. The credits scroll can follow the caption’s rotation and perspective.
- **Timing.** Set an entrance, a middle phase, and an exit independently. The default entrance lasts 1.2 seconds. For a middle effect, set its animation length and optionally hold the finished caption for the rest of the middle phase. A 2-second effect and a 5-second middle phase yield 3 seconds of hold. The preview uses the sum of the active phases. **Full animation** plays the entire caption. **Effect animation** isolates the selected phase.
- **Motion.** Browse animated samples for slides, fades, bounces, credits, glows, particle effects, and more. Each effect exposes its relevant controls, such as intensity, easing, direction, or the number of waves.

Choose between displaying all lines together, revealing lines one after another with a configurable delay, or showing one line at a time in the same position. Single-line playback has its own hold timing and uses the selected middle and exit effects. Additional options include a bidirectional typewriter with a configurable cursor, 3D rotations with different axes and travel paths, write-on reveals, overshoot, glitch, and light sweeps.

## 3D text

![The 3D Texts editor previewing an extruded title with material and bevel controls](docs/screenshots/3d-text-editor.jpg)

Use the **3D Texts** card to create extruded titles with independent entrance, middle, and exit motion. The rich text editor supports formatting and materials on selected characters or lines. Adjust letter and line spacing, display lines together or in sequence, or use one line at a time.

- Set extrusion and edge profiles. Use **Front recess / relief** to raise the face at negative values or recess it at positive values. Zero leaves the face level with the rim. Link the rear profile to the front to mirror the change on the back.
- Apply materials to all surfaces or choose them separately for the front, edge, side, and back. Adjust color, roughness, texture scale, and surface relief, or use a configurable wireframe.
- Position, rotate, and scale the title in the preview. Set the lighting and shadow, browse motion samples, or animate a title along a perspective scroll. Export a PNG or GLB from the editor, or connect the card to a video composition.

## Texture Generator

The **Texture Generator** card builds a PBR material from a local PNG, JPEG, or WebP image, or from the selected output of an **AI Image Generation** card. Choose a square patch, select a material type, and adjust lighting removal, seamless tiling, relief, roughness, metallic response, and occlusion. Generation runs in a browser worker. Choose the sphere or the edge-standing cube, rotate it on its pedestal, and change the light direction to inspect the finish.

The pedestal updates while editing. Click **Material sphere** or **Material cube** for a higher-resolution studio render. It uses multiple samples to smooth edges and soften shadows, and shows its progress below the preview. Choose the **Glass** profile to generate a transmissive material, or adjust **Light transmission**, **Index of refraction**, and **Texture contrast** on a loaded material. The studio backdrop makes refraction visible through both preview shapes.

Image-based materials use fast worker-generated preview maps while you move the sliders. Applying or saving generates six 8-bit PNG maps at the chosen resolution, up to 2048 × 2048. Base color uses sRGB. Normal (OpenGL +Y), height, roughness, metallic, and ambient occlusion hold data values. Download any generated map individually, or save the source image, material settings, and embedded maps as a version 1 `.texture.videonodes.json` file. Projects also preserve the material and graph connections.

Open **Save and load materials** to browse 24 Caldera materials, 39 VideoNodes Studio materials, and your own saves. The Studio collection generates six 512 × 512 PBR maps when you load a material. The Caldera collection uses the studio thumbnails and original 768 × 768 maps. The app embeds loaded maps as PNGs in project and material saves. Caldera assets are provided by gokayfem. [Caldera 1.0](https://github.com/gokayfem/caldera/releases/tag/v1.0.0) · [MIT License](public/licenses/caldera.txt)

Connect the Texture Generator's **Material** output to **Material 01** on the **3D Texts** card. Use **+** for additional material inputs. Under **3D styling**, choose the surfaces and density for each material. The renderer uses base color, normal, roughness, metallic, and ambient occlusion along with the material's optical settings. The height map is available as a separate export. Saved 3D text presets embed connected materials for reuse in other projects.

## 3D Ribbon Text

Use the **3D Ribbon Text** card to build titles from moving, beveled ribbons. Each stroke follows a longer approach before settling into the letter. Pick **Interwoven paths**, **Ribbon waves**, **Angular paths**, or **Light flow**, then adjust the supporting paths, bend radius, depth, twist, spacing, and timing. The live preview lets you tune the face and edge colors, metalness, camera, and optional arrowheads.

Connect a Background card for a backdrop, or layer the title over other visuals in the Video Editor. It also works as a scene input for FFmpeg Render, a source for Image and video animation, and a headline, subtitle, or extra layer for HTML export. Ribbon text requires WebGL.

## Image and video animation

![The Image and video animation editor showing source media, a live motion preview, and template controls](docs/screenshots/image-video-animation.jpg)

Drag images and videos into the **Image and video animation** editor or connect compatible background, image, and text cards. Reorder the media and choose from 24 motion templates, including the 3D Spiral, Liquid Carousel, Tilted Wall, and Wave Gallery. Adjust each template’s timing, direction, spacing, perspective, and effect controls. A media hold of zero keeps the motion continuous, and videos can loop while their cards move through the scene.

The spatial templates route cards around one another during overlaps. The spiral can cast an adjustable shadow onto a background below it, and optional depth of field blurs or softens distant cards. **Lightweight preview** generates smaller copies to reduce the load while editing large video files. Connect the result to **Video Editor**, **FFmpeg Render**, or directly to the **Video player** for a live preview.

## Video Editor

![The Video Editor with a 3D title in the preview and connected text, background, and transition clips on the layer timeline](docs/screenshots/layered-video-editor.jpg)

Combine connected cards and imported images, video, and audio on a layered timeline. Drag clips to place them in time, reorder layers to change what appears on top, trim or split video and audio, and select a visual layer to move, scale, or rotate it directly in the preview. Transition layers blend the visible layers on either side of the transition. Connect the finished composition to a player or to **FFmpeg Render**.

- Use the eye icon to toggle a visual track and the speaker icon to mute embedded video audio independently. The stereo meter at the right shows playback levels.
- Select an image or video clip to add an entrance or exit effect. Select an audio clip to add a fade with adjustable duration and curve. The markers at the ends of clips reopen their effect settings.
- Drag the middle of the timeline scrollbar to pan, or drag an end to change how much time is visible. The `px/s` field and zoom buttons use the same scale. **Fit entire timeline** shows the whole composition.
- Use **Undo** and **Redo** in the timeline toolbar to revisit edits. `Delete` removes the selected clip.

The masking toolbox uses SAM 2.1 to cut out an object from a still image or track it through a video. The cutout goes on a separate foreground layer, so you can place an animated caption behind a person or object. Masking requires a compatible WebGPU device and downloads model weights when first used.

## Audio visualizer

Connect an **Audio** card with an uploaded file, or a **Sound effects** card, to the **Audio visualizer** card. Its output can be connected once the audio input is wired. Choose an effect by its icon in **Edit visualizer**:

| Effect | Looks |
| --- | --- |
| **Bar equalizer** | Solid bars, LED segments, dot columns, or a square grid, rising from a baseline or mirrored around the middle |
| **Needle waveform** | Fine needles, soft spindles, or dotted lines |
| **Ribbon waves** | Mesh threads, translucent surfaces, or clean lines |
| **Particle wave** | A surface of particles or a twisted ribbon |
| **Neon lines** | Smooth or sharp glowing lines |
| **Circular equalizer** | Radial lines, dots, or rings, with optional side waves |
| **Dot sphere** | A rotating sphere of dots that changes shape with the sound |
| **Light curtain** | Beams of light or an aurora |

Every effect offers single, multiple, or gradient colors, along with sensitivity, smoothing, size, position, glow, and opacity. The decorative backdrop is for editing only. Connect the output to **Video Editor**, **FFmpeg Render**, the **Video player**, or the **Featured media** input of **HTML export**, where the visualizer is transparent over what lies behind it. In FFmpeg Render, connect a Background card if you want something other than black behind it.

The visualizer carries its own sound into the Video Editor and renders, so the same Audio card does not need a second connection to the renderer's audio input. In the Video Editor, split the clip and delete a part to shorten it.

## Layer Effect

Connect a Background, AI Image Generation, Text, 3D Texts, 3D Ribbon Text, Video Editor, or Image and video animation card to **Layer Effect**, then open **Edit layer effect**. Pick one of seven styles, tune its refraction, movement, and other controls, and set the size, position, soft edge, and strength of the affected area. The output connects to the Video Editor, FFmpeg Render, the Video player, or the Featured media input of HTML export.

For **Raindrops**, choose **Rain on the window**, **Fine drizzle**, **Thunderstorm**, **Running rivulets**, or **Misted window**. Each mode sets a starting point for the drop size and density, wind, trails, background blur, and other rain controls.

Without a connected source, the card can be added to the Video Editor as an adjustment layer. It then filters the tracks below it for the length of its clip.

## AI ManimGX

![The AI ManimGX editor with its block library, a preview of a Poincaré disk with formulas, the block inspector, and a timeline of blocks on five tracks](docs/screenshots/manimgx_card.jpg)

**AI ManimGX** makes explanatory animations in the style of Manim: captions that write themselves, formulas, graphs, and 3D scenes. It runs [ManimGX](https://github.com/academa-labs/manimgx) in the browser. The runtime ships with the app, so nothing else has to be installed and an animation does not change when a newer ManimGX appears. It requires **WebGPU**, for example in a current Chrome or Edge. The first block takes a few seconds while the engine starts.

Add the card and open **Edit animation**. Every block on the timeline is an independent, transparent layer with its own code, start, length, position, size, opacity, and tilt. The top track is drawn over the tracks below. A card holds up to 60 blocks on 12 tracks, and an animation can be up to 10 minutes long.

### Block library

| Group | What you can add |
| --- | --- |
| **Captions** | Titles, text boxes, bullet lists, and lower thirds with a choice of entrance effects, colors, sizes, and fonts |
| **Pictures** | An uploaded PNG, JPEG, SVG, WebP, GIF, BMP, or AVIF picture with an entrance effect, hold time, exit effect, opacity, border, and rotation around three axes |
| **Formulas** | Writing a LaTeX formula, or a step-by-step derivation with notes, with ready-made samples and a preview |
| **Shapes** | Arrows, frames, ellipses, underlines, braces, check marks, and flat or solid shapes |
| **Functions and 3D** | 2D graphs, surfaces and space curves, a moving tangent, and Riemann sums |

A block with settings opens a panel before you add it, and **Empty block** starts from your own code. **Block extensions** in the header offers extra blocks: a spotlight, a speech bubble, a flow chart, a percentage meter, and a 3D neural network. Loaded extensions appear in the library; the trash icon returns one to the extension list.

### Editing

- Drag a layer on the preview to move it and use the scroll wheel to resize it. **Rotation** tilts it around the X, Y, or Z axis. **3D view** turns the camera of a 3D block.
- Drag blocks to change their time and track. Draw a box from an empty spot, or `Ctrl`/`Shift`-click, to select several. Selected blocks move together, and can be copied, pasted, duplicated, hidden, or deleted.
- Use the bar below the timeline to scroll and zoom. `Ctrl` + wheel zooms and `Shift` + wheel scrolls.
- **Content settings** of the selected block changes what it shows. For a block you wrote yourself, or got from AI, **Create controls from the code** builds these controls. **Restore the state before the changes** undoes what the controls did; code you edit and run by hand becomes the new starting point.
- **Exit effect** and its length set how a block leaves the screen.
- **Undo** and **Redo** in the header, or `Ctrl+Z` and `Ctrl+Y`, step through your edits. In a text field these keys act on the typed text.
- A block you move, shrink, or rotate is recalculated with the content that lies outside the frame, which takes a few seconds the first time. Use this to fit a 16:9 layout into a portrait output.
- **Code editor** shows the Python of a block with syntax highlighting and error messages, offers a quick fix or an AI fix, and can split independent parts of a block into separate blocks.
- **AI chat** builds or changes blocks from a description, using the model selected under [AI connections](#ai-connections). The app runs the returned code to check it and asks the model to correct failures once. Review the result: a model can produce a wrong explanation from code that runs.

### Saving and output

Save a timeline or a single block, and load it again with **Load saved settings**, where the three example timelines are also listed. Saves and projects carry the uploaded fonts and pictures with them.

Connect **Background** or **AI Image Generation** cards to the inputs to place pictures on the card's tracks. Connect the output to the **Video Editor**, **Layer Effect**, **FFmpeg Render**, or the **Video player**. The card renders with a transparent background, so it can lie over other media.

Limits of this version: standalone **HTML export** does not include AI ManimGX layers yet, and Manim's boolean shape operations (such as `Union` and `Difference`) are not available in the browser. Third-party licenses are listed in [public/licenses/manimgx.txt](public/licenses/manimgx.txt).

## AI Three.js

![The AI Three.js editor with its block library, a preview of a falling domino line with a caption, the AI chat, and a timeline of video and sound tracks](docs/screenshots/threejs_card.jpg)

**AI Three.js** makes animated 3D scenes, adverts, product showcases, data visualisations, and presentation videos with [Three.js](https://threejs.org): reflections, glass, metal, and glow. It requires WebGL and a recent Chrome, Edge, or Firefox.

Add the card and open **Edit animation**. As on the AI ManimGX card, every block on the timeline is an independent, transparent layer with its own code, start, length, position, size, opacity, and tilt, and the top track is drawn over the tracks below. A card holds up to 60 blocks on 12 tracks, and an animation can be up to 10 minutes long.

### Block library

| Group | What you can add |
| --- | --- |
| **Text** | 3D title, rhythmic words, name tag, bullet list |
| **Product and advert** | Product on a podium, phone with screenshot, picture carousel, sale badge, logo coin |
| **3D visuals** | Floating glass shapes, metal spheres, light ribbons, confetti |
| **Data and process** | Bar chart, donut chart, counter, process steps |
| **Sound effects** | The ready-made sounds of the [Sound effects card](#sound-effects) |

Every block offers controls for its texts, colors, materials, and pictures. **Empty block** starts from your own code, and **Block extensions** adds a quote card, an opening gift box, orbiting rings, a neon grid horizon, and sparkles. Three example timelines are listed under **Load saved settings**.

### Editing

- Drag a layer on the preview to move it and scroll to resize it. **Rotation** tilts it, and **3D view** turns the camera.
- **Position points:** save a point at the playhead, move the playhead, then move, resize, turn, or fade the object. The change is saved as a new point, and the program moves the object smoothly between the points. Points can be deleted one by one or all at once.
- **Code editor** shows the JavaScript of a block with highlighting and error messages, and offers an AI fix.
- **Lighting** presets set what metal and glass reflect, and **bloom** makes bright parts glow.
- The timeline zooms and scrolls, selects several blocks, and supports undo, redo, copy, and paste.

### AI chat

Describe the scene or video you want. The model builds it from separate blocks, which you can keep editing, and later requests can change one block or the whole timeline. **Kind of video** steers it toward an advert, a product showcase, a presentation, a 3D showcase, a data visualisation, or a logo animation. The app runs the returned code to check it and asks the model to correct failures. The optional **Visual review** lets a model that sees pictures look at frames of the result, at the cost of one more request. Attach pictures, videos, PDF documents, or web pages under **Sources and attachments**. Review the result before you publish it.

### Sound

Sound tracks sit below the video tracks. Add sounds from the block library, or connect **Audio** and **Sound effects** cards to the sound inputs; **+** adds more of them. Ask the AI chat for sound effects, even under a finished animation. Effects are written as code, so any text model can make them. Music and speech need audio models from [OpenRouter](#ai-connections), which are paid.

### Saving and output

Save a timeline or a single block, including a sound block, and load it again. Connect the output to the **Video Editor**, **Layer Effect**, **FFmpeg Render**, the **Video player**, or **HTML export**. The card renders with a transparent background. Third-party notices are in [public/licenses/three-ai-skills.txt](public/licenses/three-ai-skills.txt).

## Sound effects

The **Sound effects** card builds a soundtrack on up to eight sound tracks. Open **Edit sounds**.

- **58 ready-made sounds** in eight groups: transitions, hits and explosions, interface and alerts, chimes and magic, game, tech, nature, and music. Search them, listen to them, and click or drag them onto a track.
- **Sound generator** makes new effects without AI. Pick a kind, such as coin, laser, explosion, or whoosh, and every click makes a new variant. Then tune waveform, pitch, envelope, modulation, noise, filter, echo, and reverb.
- **Your own files:** upload audio up to about 12 MB, or connect **Audio** and **Sound effects** cards to the inputs.
- **Editing:** move and trim blocks, loop recordings, set volume and fades, and change their controls or code later. Undo, redo, copy, paste, and duplicate work as on the other timelines.
- **AI:** ask the chat for effects, moods, or tunes, and for music and speech when OpenRouter audio models are selected, or generate a recording directly from an audio model.
- **Saving:** save a timeline or a single block, load it again, or download the mix as a WAV file.

To the other cards it behaves like an **Audio** card whose file is the mix of its timeline: connect it to **FFmpeg Render**, the **Video Editor**, the **Audio visualizer**, **AI Three.js**, or another **Sound effects** card.

## Backgrounds

![The background editor with an animated amethyst pattern and thumbnails for procedural designs and Vanta.js effects](docs/screenshots/generated-backgrounds.jpg)

Connect a Background card to the renderer for a shared background. Connect one directly to a Text card to override the shared background for that scene. A scene without either connection uses black. You can also render a shared background on its own.

| Mode | What you can edit |
| --- | --- |
| **Image upload** | Import a browser-readable image up to 25 MB. Adjust fit, position, zoom, opacity, and the color behind it. |
| **Gradient and animation** | Build a linear or radial gradient with up to five stops, or choose a preset. Keep it still or animate it with rotation, drift, or pulse. |
| **Generated patterns** | Explore procedural designs, Gradient Lab-inspired styles, Vanta.js effects, Fibril Motion, and Spore. Adjust the settings each pattern exposes, such as colors, speed, scale, distortion, lighting, and the starting phase. |

Choose **Fibril Motion** for animated filament waves, spirals, rings, and sculptural shapes. Browse the 18 style thumbnails, set the background and filament colors, and adjust motion, lighting, and framing. For a still background, choose **Static** and use **Start phase** to select a frame. The bundled engine uses WebGL 2 when available and falls back to a simplified Canvas 2D rendering mode. [Fibril Motion API](https://github.com/pradeepxkapoor/fibril-motion/blob/main/docs/api.md)

**Spore · Particle flow** creates a moving granular background as a floating colony or a rolling surface. Choose a preset and tune the flow, pulses, vortices or budding, then set the grain density, lighting, and camera. Playback and exports use the same timeline position. WebGL 2 draws the detailed particles, with a reduced-density Canvas 2D mode for other browsers. The effect uses a seekable procedural field inspired by Jaume Sanchez's GPU particle simulation. [Codevember Spore explainer](https://spite.github.io/codevember-2026/16/explainer.html)

Save settings within each mode and reload them from the background editor. The card-header library opens installable background extensions. See the [extension format and bundled examples](presets/extensions/background/README.md).

**Surge · Cobalt particle wave** is a bundled extension inspired by Luis Bizarro’s particle-wave demo. Open it from the Background card’s extension library. The VideoNodes version runs on WebGL with a Canvas fallback, offers five camera views with horizontal and vertical pan, and reacts to pointer movement in the editor. Choose an automatic sweep, ellipse, or figure-eight path for exports. Set each color individually or use the shared gradient palette to recolor the background, grains, and spray together. [Original Surge demo](https://webgpu.toys/surge/)

Image effects include looping zoom and waves, lighting and color modulation, monochrome sweeps, glints, selective blur, and animated line grids. A grid can also cycle through cells that fade into monochrome and black before recovering. The pattern library includes WebGL-based designs with their own controls.

## Scenes, transitions, and audio

![The FFmpeg Render timeline with two scene tracks, a transition, an audio waveform, a time ruler, and source cards](docs/screenshots/video-timeline.jpg)

The FFmpeg Render card starts with four numbered scene inputs and one audio input. Use the **+** controls to add more. Connect title cards or compositions to the scene inputs. The renderer follows their numeric order and skips empty inputs.

Connect a Transition card to the numbered transition port between scenes. Use **Edit transitions** to compare animated A/B examples such as dissolve, spin, shatter, page turn, **Hex pigment swap**, **Hex shatter and reassemble**, and **Liquid reveal**. Adjust the duration from 0.1 to 5 seconds and tune the effect’s direction, easing, or other controls. The transition overlaps the outgoing and incoming scenes, which reduces their combined running time.

In **Edit videos**:

- Double-click a scene thumbnail to start playback from that scene. Scrub the time ruler, zoom into the timeline, or scroll horizontally. Use the arrow beside any connected source to open its card editor.
- Extend the end of a scene to keep its background on screen. Reposition a transition within its available span and align the following scene with the overlap.
- Connect a **Sound effects** card, or an **Audio** card with a file uploaded in **Edit audio**. Use the card’s player to listen and seek. Browser decoding support determines which file formats can be used.
- Select an audio clip on the timeline to split it at the playhead, remove a section, move a segment into a free part of the track, or apply fade-in and fade-out. Waveforms show the recorded signal, and the level meter follows playback.

## Rendering and playback

| Setting | Options |
| --- | --- |
| Format | MP4 (H.264) or WebM (VP9) |
| Resolution | 1280 × 720, 1920 × 1080, 3840 × 2160, 1080 × 1920 portrait, or 1080 × 1080 square |
| Frame rate | 24, 25, 30, or 60 fps |
| Encoder | Automatic acceleration (default) or FFmpeg with explicit CRF |
| Quality | Quick preview, Balanced, or Studio quality. FFmpeg uses CRF 26, 20, or 15 respectively. The browser encoder uses a target bitrate scaled to resolution, frame rate, and quality. |

While a video renders, **Stop** in the header cancels the export. The unfinished video is discarded, and a previously finished one stays available.

The blue bars show progress for individual scenes and the full export. Media Motion, Video Editor, and FFmpeg Render use a shared WebGPU compositor when available, with Canvas 2D as a fallback. Automatic export tries the browser's hardware-preferred WebCodecs encoder for the selected format and falls back to FFmpeg when needed. **Browser capabilities → Last render** shows the compositor and encoder used. High resolutions, concurrent video streams, and complex effects still affect playback and export speed. The Video player shows the live timeline before export and the finished video after rendering. Use its controls to seek, loop, enter fullscreen, or download the file.

## HTML export

Add **HTML export** from the card library and connect the cards for your page. The inputs are listed in the same order as on the card.

| Input | Compatible sources and placement |
| --- | --- |
| **Brand** | A Text or AI Three.js card supplies the brand name beside the logo. Its text takes precedence over the name entered in the editor. |
| **Headline** | A Text, 3D Texts, 3D Ribbon Text, or AI Three.js card supplies the main animated heading. |
| **Subtitle** | A Text, 3D Texts, 3D Ribbon Text, or AI Three.js card supplies a separate animated subtitle. |
| **Featured media** | Connect Background, AI Image Generation, Image and video animation, Video Editor, Layer Effect, Audio visualizer, or AI Three.js. The layout determines where the media appears. |
| **Extra layer** | A Text, 3D Texts, 3D Ribbon Text, or AI Three.js card animates over the entire width of the header, above the other content, using its own position and motion settings. |
| **Background** | A Background, AI Image Generation, or AI Three.js card supplies the page background behind the featured media. |

Open **Edit** and choose **Cinema**, **Cinema 2**, **Cinema 3**, **Split screen**, **Editorial**, **Gallery**, or **Media only**. Media only shows the featured media alone in the whole window, without captions, logo, buttons, or the built-in background. A connected background stays behind it. Cinema 2 keeps the featured media behind the whole page as you scroll. Cinema 3 keeps it within the header and gives the About section a selectable black or white background. Directly connected 3D headings and subtitles adapt to the browser's aspect ratio.

Use the desktop and mobile views to check the layout. You can upload a PNG logo, edit its link, set an accent color and background dimming, and add an optional call-to-action and About section. The built-in gradient serves as the background when no background card is connected. Turn it off with **Show built-in background**. Animation begins automatically, and the playback icon can pause, resume, or replay it. Use **Show playback icon** to control whether the icon appears.

**Preview** opens the page in a separate browser window. **Save as HTML** downloads one self-contained file with the playback engine, styles, and embedded media. Open the file directly in a compatible browser, or upload it to a static web host. The sound of AI Three.js cards is included and is turned on with the sound button, or by clicking anywhere in the Media only layout. Other exported media plays without audio. An audio visualizer keeps moving with the analyzed sound, and the audio file itself is not embedded. 3D text requires WebGL, and fonts installed locally may render differently on another device. Embedded video files include their original footage, including sections trimmed or masked in the project.

## Projects, presets, and storage

**Save** creates a portable project file with a canvas thumbnail when available. Projects with embedded media use the `.videonodes` format, which stores the source media and masks alongside the graph and settings. Projects without embedded media can use JSON. **Import project** opens a visual gallery with the starter project and available saves. **Open project file** accepts both `.videonodes` and older JSON projects. Download the rendered video separately from the header or the Video player.

Under **System settings → Save and restore**, use **Choose folder** to grant access to a local folder if your browser supports it. The browser remembers the selected folder and may ask you to renew access. With no folder selected, the app uses the browser’s download flow. Use **Import folder** or **Import files** in the appropriate gallery to load files manually when direct folder access is unavailable. Projects and presets are handled locally, including when you use the hosted editor.

- **Built-in and personal presets.** The app ships with a [bundled library](presets/bundled/README.md). Each gallery shows the types it can use. The common `.videonodes.json` format identifies the document type in both the filename and the JSON header, so you can keep several types in one folder and share individual files.
- **Legacy local saves.** When running the local server, older project saves in `backups/saves/` and older text presets in `presets/text/` can still be opened.
- **Text presets.** **Save text block** stores the text and its formatting. **Save settings** captures the complete text animation, including its phases and tuning. Both support saving a new file or overwriting a selected personal save. The trash control removes a personal save after confirmation when the app has write access to its directory. The text library also accepts declarative text-style and keyframe animation extensions as `.text-extension.videonodes.json` files.

## AI image generation

![The AI Image Generation editor showing the prompt, aspect ratio and image format controls, reference area, and style presets](docs/screenshots/ai-image-editor.jpg)

### AI connections

Open **System settings → Manage AI connections** and select a provider and default model. The connection serves the AI chats of [AI ManimGX](#ai-manimgx), [AI Three.js](#ai-threejs), and [Sound effects](#sound-effects) and, with an image-capable provider, AI image generation.

- **Claude Code CLI** and **Codex CLI** use the command-line programs installed on your computer, with the account you are signed in to there (`claude auth login` or `codex login`). The settings window shows the command to run if a program is missing, signed out, or outdated. These connections work only when you run the app locally, not on the hosted site. Claude Code handles text tasks only; Codex handles text and images. Your provider's terms, limits, and charges apply.
- **Sources and attachments** collects web pages, images, videos, PDF documents, and text files to send with the next request. Models that read pictures get still frames of a video, and models that take video get the file itself. Web pages are read by the local app, from public addresses only. CLI models can also be allowed to search and read the web themselves. Collected sources are kept until you close the app.

With [OpenRouter](https://openrouter.ai/), enter your own API key and choose an image-capable model. With [T3 Code](https://github.com/pingdotgg/t3code), pair with a running T3 Code service and choose one of its configured providers. The connector lists Claude Code, Codex, Cursor, OpenCode, Grok Build, Antigravity, Kiro, Pi, Muse Code, and fx. Availability depends on your T3 Code installation, account, and provider.

Add an **AI Image Generation** card and open **Generate images**. Enter a prompt or pick a localized style preset, drop in reference images if the model accepts them, and choose an aspect ratio and output format. Select and download a result, or wire it into a background connection. You can also connect the result to a Background card in image mode and use that card’s background controls.

T3 Code generation needs an Editor or Full access pairing and a provider session that can return a generated image. Model capabilities and any charges are determined by the provider. Prompts and reference images are sent to the configured AI service when you request generation. Connection credentials are stored separately from project files.

## Libraries and project status

VideoNodes Studio uses [ManimGX](https://github.com/academa-labs/manimgx) on [Pyodide](https://pyodide.org/) for AI ManimGX, [Three.js](https://threejs.org) for AI Three.js, [React Flow](https://reactflow.dev/) for the canvas, [ffmpeg.wasm](https://ffmpegwasm.netlify.app/) for MP4 encoding, [LibAV.js](https://github.com/Yahweasel/libav.js) for WebM encoding, and [Vanta.js](https://www.vantajs.com/) for selected procedural backgrounds. [Gradient Lab](https://www.thesmallsquare.com/tools/gradient-lab) inspired several gradient patterns.

Filament backgrounds use the bundled Fibril Motion 0.1.0 runtime. [Fibril Motion MIT license](vendor/fibril-motion/LICENSE)

The application is evolving, and the hosted demo can lag behind development.

## License

VideoNodes Studio is free and open-source software
released under the MIT License.

You are free to use, modify, and distribute the
software for personal and commercial purposes,
subject to the terms of the license.

Third-party libraries and components remain subject
to their respective licenses.

See the [LICENSE](LICENSE) file for details.

Copyright (c) 2026 TTomas65 - VideoNodes Studio.
