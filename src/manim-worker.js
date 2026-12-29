// Runs block code in Python (Pyodide) and hands back ManimGX "takes": the recorded film that
// the engine on the page draws at any time. Everything is loaded from the app's own files.
import { loadPyodide } from 'pyodide';

const RUNNER = `
import dataclasses, importlib.util, json, linecache, os, sys, traceback
from pathlib import Path
import numpy
from pyodide.ffi import to_js
import manimgx.caches
from manimgx import _engine
from manimgx.drawing import typesetting
from manimgx.mobjects.text import Text
from manimgx.config import Config, config
from manimgx.rendering import feed
from manimgx.scene import Camera, Scene

SHIPPED_FONTS = typesetting.FONTS
THETA, PHI = Camera.get_theta, Camera.get_phi
VIEW, WIDTH = feed.view, Config.frame_width

def widen(x, y):
    """Records x by y times the frame around it. The block code keeps the frame it lays out in."""
    if x == 1 and y == 1:
        feed.view, Config.frame_width = VIEW, WIDTH
        return
    Config.frame_width = property(lambda c: c.frame_height * c.pixel_width / x / (c.pixel_height / y))
    wide_w = property(lambda camera: camera.frame.width * x)
    wide_h = property(lambda camera: camera.frame.height * y)
    def view(*args, **kwargs):
        kept = Camera.frame_width, Camera.frame_height
        Camera.frame_width, Camera.frame_height = wide_w, wide_h
        try:
            return VIEW(*args, **kwargs)
        finally:
            Camera.frame_width, Camera.frame_height = kept
    feed.view = view

def run(source, width, height, fps, font, folder, pictures, turn, rise, over_x, over_y, send):
    out = lambda data: send(to_js(data))
    path = Path("/home/pyodide/scene.py")
    try:
        fonts = (folder, *SHIPPED_FONTS) if folder else SHIPPED_FONTS
        if fonts != typesetting.FONTS:
            typesetting.FONTS = fonts
            manimgx.caches.clear()
        Text.set_default()
        if font:
            Text.set_default(font=font)
        path.write_text(source, encoding="utf-8")
        # Block code opens the card's pictures by their file name.
        os.chdir(pictures or "/home/pyodide")
        # The user's own angle on a 3D block, added to whatever its code does with the camera.
        Camera.get_theta = lambda camera: THETA(camera) + numpy.radians(turn)
        Camera.get_phi = lambda camera: PHI(camera) - numpy.radians(rise)
        linecache.cache.pop(str(path), None)
        defaults = Config()
        for field in dataclasses.fields(Config):
            setattr(config, field.name, getattr(defaults, field.name))
        # The frame's short side is 8 units, whatever is recorded around it.
        widen(over_x, over_y)
        if over_x != 1 or over_y != 1:
            config.frame_height = 8.0 * max(1.0, height / width)
        config.pixel_width, config.pixel_height, config.frame_rate = round(width * over_x), round(height * over_y), fps
        config.background_opacity = 0.0
        spec = importlib.util.spec_from_file_location("scene", path)
        module = importlib.util.module_from_spec(spec)
        module.__dict__["np"] = numpy
        sys.modules["scene"] = module
        exec(compile(source, str(path), "exec"), module.__dict__)
        scenes = [v for v in vars(module).values() if isinstance(v, type) and issubclass(v, Scene) and v.__module__ == "scene"]
        if not scenes:
            raise ValueError("the source defines no scene (a subclass of manimgx.Scene)")
        kind = scenes[0]
        out(_engine.note(json.dumps({"scenes": [s.__name__ for s in scenes], "scene": kind.__name__})))
        kind().render(take=out)
        return None
    except BaseException as error:
        frames = [f for f in traceback.extract_tb(error.__traceback__) if f.filename == str(path)]
        line = frames[-1].lineno if frames else getattr(error, "lineno", None)
        return json.dumps({"message": str(error), "type": type(error).__name__, "line": line})

run
`;

async function boot(base) {
  const py = await loadPyodide({ indexURL: `${base}pyodide/`, stdout: () => {}, stderr: () => {} });
  const names = await (await fetch(`${base}wheels.json`)).json();
  const problems = [];
  await py.loadPackage(names.map((name) => `${base}wheels/${name}`), { messageCallback: () => {}, errorCallback: (text) => problems.push(text) });
  if (problems.length) throw new Error(problems.join(' '));
  const built = py.runPython(`
from manimgx import _engine
from manimgx.drawing.typesetting import FONTS
(*_engine.web(), _engine.face_fonts(list(FONTS)))`);
  const [js, wasm, fonts] = built.toJs();
  built.destroy();
  const run = py.runPython(RUNNER);
  // Block code may come from a shared file or from an AI. Once everything is loaded,
  // it gets no network and no access to what the page keeps in the browser.
  for (const name of ['fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource', 'indexedDB', 'caches', 'BroadcastChannel', 'importScripts', 'Worker']) {
    Object.defineProperty(self, name, { value: undefined, configurable: false, writable: false });
  }
  postMessage({ engine: { js, wasm, fonts } }, [wasm.buffer, ...fonts.map((font) => font.buffer)]);
  return { py, run };
}

// The user's fonts for one block, in a folder of their own: ManimGX remembers what a folder held.
function fontFolder(py, fonts) {
  if (!fonts?.length) return '';
  const folder = `/home/pyodide/fonts/${fonts.map(({ id }) => id).sort().join('_').slice(0, 200)}`;
  py.FS.mkdirTree(folder);
  for (const { id, bytes } of fonts) py.FS.writeFile(`${folder}/${id}.ttf`, bytes);
  return folder;
}

// The pictures one block opens, in a folder of their own.
function imageFolder(py, images) {
  if (!images?.length) return '';
  const folder = `/home/pyodide/images/${images.map(({ id }) => id).sort().join('_').slice(0, 200)}`;
  py.FS.mkdirTree(folder);
  for (const { id, bytes } of images) py.FS.writeFile(`${folder}/${id}`, bytes);
  return folder;
}

let booted;
let queue = Promise.resolve();

onmessage = ({ data }) => {
  if (data.boot) {
    booted = boot(data.boot);
    booted.catch((error) => postMessage({ failure: String(error?.message ?? error) }));
    return;
  }
  queue = queue.then(async () => {
    const { py, run } = await booted;
    const { id, source, width, height, fps, font, fonts, images, view, over } = data;
    postMessage({ id, started: true });
    const failure = run(source, width, height, fps, font ?? '', fontFolder(py, fonts),
      imageFolder(py, images), view?.[0] ?? 0, view?.[1] ?? 0, over?.[0] ?? 1, over?.[1] ?? 1, (bytes) => postMessage({ id, chunk: bytes }, [bytes.buffer]));
    postMessage({ id, done: true, error: failure ? JSON.parse(failure) : null });
  }).catch((error) => postMessage({ id: data.id, done: true, error: { message: String(error?.message ?? error) } }));
};
