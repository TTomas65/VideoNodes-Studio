// Plain text requests to the AI model selected in the app, over OpenRouter or T3 Code.
import { fetchAi, withT3Rpc } from './ai-t3';
import { referenceAttachment } from './ai-t3-image';
import { localizedError } from './i18n';

const terminal = new Set(['completed', 'interrupted', 'failed', 'cancelled', 'rolled_back']);

const wait = (signal) => new Promise((resolve, reject) => {
  if (signal.aborted) return reject(signal.reason);
  const timer = setTimeout(() => { signal.removeEventListener('abort', abort); resolve(); }, 1250);
  function abort() { clearTimeout(timer); reject(signal.reason); }
  signal.addEventListener('abort', abort, { once: true });
});

// Reads a server-sent event stream, reporting how far the answer has got.
async function readStream(response, onProgress) {
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let text = '';
  let thinking = 0;
  let usage = null;
  let provider = null;
  for (;;) {
    const { done, value } = await reader.read();
    buffer += decoder.decode(value, { stream: !done });
    const lines = buffer.split('\n');
    buffer = done ? '' : lines.pop();
    for (const line of lines) {
      // Comment lines keep the connection alive while the model is busy.
      if (line.startsWith(':')) onProgress({});
      if (!line.startsWith('data:')) continue;
      let data;
      try { data = JSON.parse(line.slice(5)); } catch { continue; }
      if (data.error) throw localizedError('Az OpenRouter nem tudta teljesíteni a kérést ({0}).', data.error.code ?? data.error.message);
      const delta = data.choices?.[0]?.delta;
      usage = data.usage ?? usage;
      provider = data.provider ?? provider;
      if (delta?.content) {
        text += delta.content;
        onProgress({ stage: 'write', chars: text.length });
      } else if (delta?.reasoning) {
        thinking += delta.reasoning.length;
        onProgress({ stage: 'think', thinking });
      }
    }
    if (done) return { text, usage, provider };
  }
}

const readUsage = (usage) => usage ? {
  input: usage.prompt_tokens, output: usage.completion_tokens,
  reasoning: usage.completion_tokens_details?.reasoning_tokens, cached: usage.prompt_tokens_details?.cached_tokens,
  cost: typeof usage.cost === 'number' ? usage.cost : null,
} : null;

export async function requestOpenRouterText({ token, model, system, prompt, images = [], videos = [], signal, onProgress }) {
  const send = (clips) => {
    const content = images.length || clips.length ? [{ type: 'text', text: prompt },
      ...images.map((url) => ({ type: 'image_url', image_url: { url } })),
      ...clips.map((url) => ({ type: 'video_url', video_url: { url } }))] : prompt;
    return fetchAi('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      signal,
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, stream: true, usage: { include: true },
        messages: [{ role: 'system', content: system }, { role: 'user', content }] }),
    });
  };
  onProgress({ stage: 'connect' });
  let response = await send(videos);
  // Not every provider of a video model takes an uploaded file: then its frames alone are sent.
  if (videos.length && [400, 404, 413, 415, 422].includes(response.status)) response = await send([]);
  if (!response.ok) throw localizedError('Az OpenRouter nem tudta teljesíteni a kérést ({0}).', response.status);
  onProgress({ stage: 'wait' });
  let answer;
  if (response.headers.get('content-type')?.includes('text/event-stream')) answer = await readStream(response, onProgress);
  else {
    const data = await response.json();
    answer = { text: data.choices?.[0]?.message?.content, usage: data.usage, provider: data.provider };
  }
  if (typeof answer.text !== 'string' || !answer.text.trim()) throw localizedError('Az AI üres választ adott.');
  return { text: answer.text, usage: readUsage(answer.usage), provider: answer.provider };
}

export async function requestT3Text({ credentials, instance, model, system, prompt, images = [], signal, onProgress }) {
  onProgress({ stage: 'connect' });
  return withT3Rpc(credentials, async (rpc, { mode }) => {
    if (mode === 'read') {
      throw localizedError('A T3 Code-os AI-chathez Szerkesztő vagy Teljes hozzáférés szükséges. Párosíts újra az AI-kapcsolatok panelen.');
    }
    signal.throwIfAborted();
    const { projectId } = await rpc.call('projects.ensureScratch', {});
    const threadId = crypto.randomUUID();
    const messageId = crypto.randomUUID();
    const attachments = images.length
      ? (await rpc.call('assets.persistChatAttachments', { threadId, messageId, attachments: images.map(referenceAttachment) })).attachments
      : [];
    let completed = false;
    try {
      let { projection } = await rpc.call('orchestration.launchThread', {
        commandId: crypto.randomUUID(), creationSource: 'web', threadId, projectId,
        title: 'VideoNodes Studio · ManimGX', generateTitle: false,
        modelSelection: { instanceId: instance, model },
        runtimeMode: 'approval-required', interactionMode: 'default', workspaceStrategy: { type: 'root' },
        initialMessage: { messageId, attachments, text: [
          'Answer directly with text. Do not use any tool, run commands, browse, delegate, or modify files.',
          system, prompt,
        ].join('\n\n') },
      }, 30000);
      for (;;) {
        signal.throwIfAborted();
        const run = projection?.runs?.find((item) => item.userMessageId === messageId);
        const partial = run && (projection.messages ?? []).filter((item) => item.role === 'assistant' && item.runId === run.id)
          .reduce((length, item) => length + (item.text?.length ?? 0), 0);
        onProgress(partial ? { stage: 'write', chars: partial, status: run.status } : { stage: 'wait', status: run?.status });
        if (run && terminal.has(run.status)) {
          completed = true;
          const answers = (projection.messages ?? []).filter((item) => item.role === 'assistant' && item.runId === run.id);
          const text = answers.map((item) => item.text ?? '').join('\n').trim();
          if (run.status !== 'completed' || !text) throw localizedError('A T3 Code AI-feladata sikertelen. Részletek a T3 Code beszélgetésében.');
          return { text, usage: null };
        }
        await wait(signal);
        projection = await rpc.call('orchestration.getThreadProjection', { threadId });
      }
    } finally {
      if (!completed && signal.aborted) await rpc.call('orchestration.forceStopThread', { threadId }, 4000).catch(() => {});
    }
  });
}
