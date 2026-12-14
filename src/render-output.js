const renderDirectory = 'videonodes-render-output';
const staleAfter = 24 * 60 * 60_000;
let directory;

async function openDirectory() {
  const root = await navigator.storage.getDirectory();
  const folder = await root.getDirectoryHandle(renderDirectory, { create: true });
  if (navigator.locks) {
    void (async () => {
      for await (const entry of folder.values()) {
        const time = Number(/^(\d+)-[a-f\d-]+\.tmp$/.exec(entry.name)?.[1]);
        if (entry.kind === 'file' && Date.now() - time > staleAfter) {
          await navigator.locks.request(entry.name, { ifAvailable: true }, lock => lock && folder.removeEntry(entry.name));
        }
      }
    })().catch(() => {});
  }
  return folder;
}

// The muxer can seek back to update headers. Keep its file on disk and apply
// backpressure on writes so encoded video never accumulates in a JS buffer.
export async function createRenderFile(mime) {
  if (!navigator.storage?.getDirectory || typeof globalThis.FileSystemFileHandle?.prototype.createWritable !== 'function') {
    return blobOutput(mime);
  }
  const folder = await (directory ??= openDirectory().catch(() => null));
  if (!folder) return blobOutput(mime);
  const name = `${Date.now()}-${crypto.randomUUID()}.tmp`;
  let unlock;
  if (navigator.locks) {
    await new Promise((resolve) => {
      void navigator.locks.request(name, () => new Promise((done) => { unlock = done; resolve(); })).catch(resolve);
    });
  }
  const remove = async () => {
    await folder.removeEntry(name).catch(() => {});
    unlock?.();
  };
  let handle;
  let writer;
  try {
    handle = await folder.getFileHandle(name, { create: true });
    writer = await handle.createWritable();
  } catch (issue) {
    await remove();
    throw issue;
  }
  return {
    write: (data, position) => writer.write({ type: 'write', position, data }),
    async finish() {
      await writer.close();
      const file = await handle.getFile();
      return { blob: file.slice(0, file.size, mime), dispose: remove };
    },
    async discard() {
      await writer.abort().catch(() => {});
      await remove();
    },
  };
}

function blobOutput(mime) {
  let parts = [];
  let size = 0;
  return {
    write(data, position) {
      const blob = new Blob([data]);
      const end = position + blob.size;
      if (position === size) {
        parts.push({ start: position, end, blob });
      } else {
        const remaining = [];
        for (const part of parts) {
          if (part.end <= position || part.start >= end) remaining.push(part);
          else {
            if (part.start < position) remaining.push({ start: part.start, end: position, blob: part.blob.slice(0, position - part.start) });
            if (part.end > end) remaining.push({ start: end, end: part.end, blob: part.blob.slice(end - part.start) });
          }
        }
        remaining.push({ start: position, end, blob });
        parts = remaining.sort((a, b) => a.start - b.start);
      }
      size = Math.max(size, end);
    },
    finish() {
      const blobs = [];
      let end = 0;
      for (const part of parts) {
        if (part.start > end) blobs.push(new Uint8Array(part.start - end));
        blobs.push(part.blob);
        end = part.end;
      }
      parts = [];
      return { blob: new Blob(blobs, { type: mime }), dispose() {} };
    },
    discard() { parts = []; },
  };
}

export async function writeMuxedVideo(format, writeTracks) {
  const { Output, Mp4OutputFormat, WebMOutputFormat, StreamTarget } = await import('mediabunny');
  const mp4 = format === 'mp4';
  const file = await createRenderFile(mp4 ? 'video/mp4' : 'video/webm');
  const output = new Output({
    format: mp4 ? new Mp4OutputFormat({ fastStart: false }) : new WebMOutputFormat(),
    target: new StreamTarget(new WritableStream({ write: ({ data, position }) => file.write(data, position) }),
      { chunked: true, chunkSize: 4 * 1024 ** 2 }),
  });
  try {
    await writeTracks(output);
    await output.finalize();
    return await file.finish();
  } catch (issue) {
    if (output.state !== 'finalized' && output.state !== 'canceled') await output.cancel().catch(() => {});
    await file.discard();
    throw issue;
  }
}
