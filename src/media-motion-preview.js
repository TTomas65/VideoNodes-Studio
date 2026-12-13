import { openVideoElement, readLayerFile } from './layer-media';

const openingLimit = 4;
const startupLimit = 10000;
const seekTolerance = .18;
const correctionTolerance = .05;
const sourceTime = ({ clip, time }) => Math.max(0, time - clip.start) + clip.offset;

function playerKey(scope, { clip }) {
  // Looping copies of the same input within one composition have the same source clock.
  return JSON.stringify([scope, clip.file.id, clip.loopDuration || clip.id]);
}

export function createMotionVideoPreview(proxies) {
  const players = new Map();
  const rejected = new Set();
  let opening = 0;

  function finishOpening(player) {
    if (player.opening) opening--;
    player.opening = false;
  }

  function closePlayer(key, player) {
    finishOpening(player);
    player.loading.abort();
    player.resource?.close();
    players.delete(key);
  }

  function open(key, player) {
    player.opening = true;
    player.started = performance.now();
    opening++;
    const fail = () => {
      if (players.get(key) !== player) return;
      rejected.add(player.file.id);
      closePlayer(key, player);
    };
    Promise.resolve(proxies?.get(player.file.id) ?? readLayerFile(player.file, { signal: player.loading.signal })).then(blob => {
      if (players.get(key) !== player) return;
      player.resource = openVideoElement(blob, fail);
      player.fail = fail;
    }).catch(fail);
  }

  function update(player, time, cycle, now) {
    const video = player.resource?.video;
    if (!video || video.readyState < 1) return;
    const nativeLoop = cycle > 0 && Math.abs(video.duration - cycle) < .02;
    const target = Math.min(time, Math.max(0, video.duration - .001));
    const drift = target - video.currentTime;
    const delta = nativeLoop && Math.abs(drift) > cycle / 2 ? drift - Math.sign(drift) * cycle : drift;
    const initial = player.target === undefined;
    const elapsed = (now - player.lastUpdate) / 1000;
    const step = target - player.target;
    const wrap = nativeLoop && Math.abs(step + cycle - elapsed) < .1;
    const jumped = !initial && !wrap && Math.abs(step) > Math.max(.25, elapsed + .12);
    player.target = target;
    player.lastUpdate = now;
    video.loop = nativeLoop;
    if (!video.seeking && (initial || video.ended || (video.readyState >= 2 && (jumped || Math.abs(delta) > seekTolerance)))) {
      if (Math.abs(drift) > .022) video.currentTime = target;
    }
    if (video.paused && !player.playRequest) {
      player.playRequest = video.play().catch(player.fail).finally(() => { player.playRequest = null; });
    }
    if (video.seeking || video.readyState < 2) return;
    finishOpening(player);
    const rate = Math.abs(delta) > correctionTolerance ? Math.max(.94, Math.min(1.06, 1 + delta * .4)) : 1;
    if (Math.abs(rate - video.playbackRate) > .02) video.playbackRate = rate;
  }

  return {
    update(groups) {
      const requested = new Map();
      for (const { scope, frames } of groups) for (const item of frames) {
        if (!item.moving || rejected.has(item.clip.file.id)) continue;
        const key = playerKey(scope, item);
        if (!requested.has(key)) requested.set(key, item);
      }
      for (const [key, player] of players) if (!requested.has(key)) closePlayer(key, player);
      const now = performance.now();
      // Start the closest cards first when an entire group enters at once.
      const priority = [...requested].sort((a, b) => b[1].panel.z - a[1].panel.z);
      for (const [key, item] of priority) {
        let player = players.get(key);
        if (player?.opening && now - player.started > startupLimit) {
          rejected.add(player.file.id);
          closePlayer(key, player);
          continue;
        }
        if (!player) {
          if (opening >= openingLimit) continue;
          player = { file: item.clip.file, loading: new AbortController() };
          players.set(key, player);
          open(key, player);
        }
        update(player, sourceTime(item), item.clip.loopDuration, now);
      }
    },
    handles(item) {
      return item.moving && !rejected.has(item.clip.file.id);
    },
    frame(scope, item) {
      const player = players.get(playerKey(scope, item));
      const video = player?.resource?.video;
      return player?.target !== undefined && video?.readyState >= 2 ? video : null;
    },
    close() {
      for (const [key, player] of players) closePlayer(key, player);
    },
  };
}
