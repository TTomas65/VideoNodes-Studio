import { useCallback, useEffect, useRef, useState } from 'react';
import { audioGain } from './audio-timeline';
import { readLayerFile } from './layer-media';

export function useTimelineAudio(clips, time, playing, measure = false) {
  const element = useRef(null);
  const players = useRef(new Map()).current;
  const graph = useRef(null);
  const [error, setError] = useState('');
  const [mediaRevision, assetReady] = useState(0);

  function audioGraph() {
    if (!graph.current && typeof AudioContext === 'function') {
      try {
        const context = new AudioContext();
        const master = context.createGain();
        master.channelCountMode = 'explicit';
        master.connect(context.destination);
        const splitter = context.createChannelSplitter(2);
        master.connect(splitter);
        const meters = [0, 1].map((channel) => {
          const analyser = context.createAnalyser();
          analyser.fftSize = 512;
          splitter.connect(analyser, channel);
          return { analyser, samples: new Float32Array(analyser.fftSize) };
        });
        graph.current = { context, master, meters };
      } catch {
        return null;
      }
    }
    if (graph.current?.context.state === 'suspended') graph.current.context.resume().catch(() => {});
    return graph.current;
  }

  function remove(port, lane) {
    lane.pending = null;
    lane.file = null;
    lane.media.pause();
    lane.source?.disconnect();
    lane.gain?.disconnect();
    lane.media.removeAttribute('src');
    lane.media.load();
    lane.media.remove();
    if (lane.url) URL.revokeObjectURL(lane.url);
    players.delete(port);
  }

  function laneFor(port) {
    if (!players.has(port)) {
      const media = document.createElement('audio');
      media.preload = 'auto';
      element.current.append(media);
      players.set(port, { media, file: null, clip: null, pending: null, failed: false });
    }
    return players.get(port);
  }

  function pause() {
    for (const { media } of players.values()) if (!media.paused) media.pause();
  }

  function sync(at, running, seek = false) {
    if (!element.current) return;
    const mixer = measure && running && clips?.length ? audioGraph() : graph.current;
    const active = new Set();
    for (const clip of clips ?? []) {
      if (at < clip.start || at >= clip.end) continue;
      active.add(clip.port);
      const lane = laneFor(clip.port);
      const { media } = lane;
      const fileChanged = lane.file !== clip.data.file;
      const changed = fileChanged || !lane.clip || clip.start > lane.clip.end + 1e-6
        || Math.abs((lane.clip.offset - lane.clip.start) - (clip.offset - clip.start)) > 1e-6;
      if (fileChanged) {
        media.pause();
        if (lane.url) {
          URL.revokeObjectURL(lane.url);
          lane.url = null;
        }
        lane.file = clip.data.file;
        lane.clip = null;
        lane.pending = null;
        lane.failed = false;
        lane.loading = !lane.file.src;
        if (!lane.loading) media.src = lane.file.src;
        else {
          const file = lane.file;
          media.removeAttribute('src');
          media.load();
          readLayerFile(file).then((blob) => {
            if (lane.file !== file) return;
            lane.url = URL.createObjectURL(blob);
            media.src = lane.url;
            lane.loading = false;
            assetReady((revision) => revision + 1);
          }).catch((issue) => {
            if (lane.file === file) setError(issue.uiMessage ?? 'A hangsáv lejátszása sikertelen.');
          });
        }
        setError('');
      }
      if (lane.loading) continue;
      const sourceTime = Math.max(0, clip.offset + at - clip.start);
      const cycle = clip.loopDuration ? Math.floor(sourceTime / clip.loopDuration) : 0;
      const offset = clip.loopDuration ? sourceTime % clip.loopDuration : sourceTime;
      media.loop = Boolean(clip.loopDuration && Math.abs(media.duration - clip.loopDuration) < .02);
      const now = performance.now();
      const discontinuity = changed || seek || at < (lane.time ?? at) - .03 || (cycle !== (lane.cycle ?? 0) && !media.loop);
      const drift = Math.abs(media.currentTime - offset);
      const correction = !media.seeking && (!running ? drift > .02
        : media.readyState >= 2 && drift > .35 && now - (lane.lastSeek ?? -Infinity) > 1000);
      if (discontinuity || correction) {
        media.currentTime = offset;
        lane.lastSeek = now;
      }
      lane.time = at;
      lane.cycle = cycle;
      lane.clip = clip;
      if (mixer && !lane.gain) {
        lane.source = mixer.context.createMediaElementSource(media);
        lane.gain = mixer.context.createGain();
        lane.source.connect(lane.gain).connect(mixer.master);
        media.volume = 1;
      }
      const level = audioGain(clip, at);
      if (lane.gain) {
        const now = mixer.context.currentTime;
        lane.gain.gain.cancelScheduledValues(now);
        if (changed || seek) lane.gain.gain.setValueAtTime(level, now);
        else lane.gain.gain.setTargetAtTime(level, now, .005);
      } else {
        media.volume = Math.min(1, level);
      }
      if (!running) { media.pause(); continue; }
      if (seek && lane.failed) { lane.failed = false; setError(''); }
      if (!media.paused || lane.pending || lane.failed || media.ended) continue;
      const pending = media.play();
      lane.pending = pending;
      pending.catch((issue) => {
        if (lane.pending !== pending || issue.name === 'AbortError') return;
        lane.failed = true;
        setError(issue.name === 'NotAllowedError' ? "A hangsáv indításához nyomd meg újra a lejátszásgombot." : "A hangsáv lejátszása sikertelen.");
      }).finally(() => { if (lane.pending === pending) lane.pending = null; });
    }
    for (const [port, lane] of players) {
      if (active.has(port)) continue;
      if (!clips?.some((clip) => clip.port === port)) remove(port, lane);
      else if (!lane.media.paused) lane.media.pause();
    }
  }

  const readLevels = useCallback(() => graph.current?.meters.map(({ analyser, samples }) => {
    analyser.getFloatTimeDomainData(samples);
    return samples.reduce((peak, sample) => Math.max(peak, Math.abs(sample)), 0);
  }) ?? [0, 0], []);

  useEffect(() => { sync(time, playing); }, [clips, time, playing, mediaRevision]);
  useEffect(() => () => {
    for (const [port, lane] of players) remove(port, lane);
    graph.current?.context.close().catch(() => {});
    graph.current = null;
  }, []);

  return { element, sync, pause, error, readLevels };
}
