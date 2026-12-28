// Copies the pinned ManimGX runtime (Pyodide from node_modules, Python wheels from vendor/)
// into public/, so the card works without a network and never picks up another version.
import { createHash } from 'node:crypto';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const target = new URL('public/manimgx/', root);
const pyodide = new URL('node_modules/pyodide/', root);
const vendor = new URL('vendor/manimgx/', root);

await mkdir(new URL('pyodide/', target), { recursive: true });
await mkdir(new URL('wheels/', target), { recursive: true });
await Promise.all(['pyodide.asm.mjs', 'pyodide.asm.wasm', 'python_stdlib.zip', 'pyodide-lock.json']
  .map((name) => copyFile(new URL(name, pyodide), new URL(`pyodide/${name}`, target))));

const packages = JSON.parse(await readFile(new URL('packages.json', vendor), 'utf8'));
await Promise.all(packages.map(async ({ name, sha256 }) => {
  const bytes = await readFile(new URL(`wheels/${name}`, vendor));
  if (createHash('sha256').update(bytes).digest('hex') !== sha256) throw new Error(`Damaged ManimGX package: ${name}`);
  await writeFile(new URL(`wheels/${name}`, target), bytes);
}));
await writeFile(new URL('wheels.json', target), JSON.stringify(packages.map(({ name }) => name)));
