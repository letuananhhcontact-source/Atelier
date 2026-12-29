import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { existsSync, readFileSync } from 'node:fs';
import { createServer } from 'node:net';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

export const localCodingProvider = 'local-coding';
export const localCodingContext = 8192;
export const localCodingMaxOutput = 2048;
export const localCodingModels = [
  { id: 'atelier-coder-3b', display_name: 'Qwen2.5-Coder 3B · Local', file: 'qwen2.5-coder-3b-instruct-q4_k_m.gguf' },
  { id: 'atelier-qwen35-4b', display_name: 'Qwen3.5 4B · Local', file: 'Qwen3.5-4B-Q4_K_M.gguf', tools: true },
];

const devices = { cuda: 'CUDA0', vulkan: 'Vulkan1' };
const idleMs = 120_000;
let installation;
let active;
let transitions = Promise.resolve();

export function configureLocalCoding(directory) {
  if (!directory) return;
  const file = path.join(directory, 'local-coding.json');
  if (!existsSync(file)) return;
  const { backend } = JSON.parse(readFileSync(file, 'utf8'));
  if (!Object.hasOwn(devices, backend)) throw new Error('Backend Local Coding không hợp lệ.');
  const executable = path.join(directory, backend, 'llama-server.exe');
  if (!existsSync(executable)) throw new Error('Thiếu llama-server.exe của Atelier Local.');
  const models = localCodingModels.filter(model => existsSync(path.join(directory, 'models', model.file)));
  if (models.length) installation = { directory, backend, executable, models };
}

export function installedLocalCodingModels() {
  return installation?.models.map(({ id, display_name }) => ({ id, display_name })) || [];
}

export function localCodingSupportsTools(model) {
  return localCodingModels.some(candidate => candidate.id === model && candidate.tools);
}

function transition(work) {
  const next = transitions.then(work);
  transitions = next.catch(() => {});
  return next;
}

async function reserveLoopbackPort() {
  const server = createServer();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const { port } = server.address();
  await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  return port;
}

async function startServer(model) {
  const port = await reserveLoopbackPort();
  const apiKey = randomBytes(24).toString('hex');
  const baseURL = `http://127.0.0.1:${port}`;
  const args = [
    '--model', path.join(installation.directory, 'models', model.file),
    '--host', '127.0.0.1', '--port', String(port), '--api-key', apiKey,
    '--device', devices[installation.backend], '--fit', 'on', '--fit-target', '384',
    '--ctx-size', String(localCodingContext), '--batch-size', '256', '--ubatch-size', '128',
    '--parallel', '1', '--cache-ram', '0', '--alias', model.id,
    '--jinja', '--reasoning', 'off', '--no-ui',
  ];
  const child = spawn(installation.executable, args, {
    cwd: path.dirname(installation.executable), windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'],
  });
  const server = { child, model: model.id, baseURL, apiKey, requests: 0, exited: false, stderr: '' };
  child.stderr.on('data', chunk => { server.stderr = (server.stderr + chunk.toString()).slice(-3000); });
  server.closed = new Promise(resolve => child.once('close', () => {
    server.exited = true;
    clearTimeout(server.idleTimer);
    resolve();
  }));
  child.once('error', error => { server.error = error.message; server.exited = true; });
  return server;
}

async function stopServer(server) {
  if (!server) return;
  clearTimeout(server.idleTimer);
  if (active === server) active = undefined;
  if (!server.exited) server.child.kill();
  await server.closed;
}

async function waitUntilReady(server, signal) {
  const deadline = Date.now() + 60_000;
  let connectionState;
  while (!server.exited && Date.now() < deadline) {
    signal?.throwIfAborted();
    const timeout = AbortSignal.timeout(1000);
    try {
      const response = await fetch(`${server.baseURL}/v1/models`, {
        headers: { Authorization: `Bearer ${server.apiKey}` }, redirect: 'error',
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      });
      if (response.ok && (await response.json()).data?.some(item => item.id === server.model)) return;
      connectionState = `HTTP ${response.status}`;
      await response.body?.cancel().catch(() => {});
    } catch (error) {
      signal?.throwIfAborted();
      connectionState = String(error.cause?.code || error.message);
    }
    await delay(250, undefined, { signal });
  }
  const detail = server.error || server.stderr.split(/\r?\n/).filter(line => /\b(error|failed|out of memory)\b/i.test(line)).at(-1) || connectionState;
  throw new Error('Atelier Local chưa nạp được model.' + (detail ? ` ${detail}` : ' Hãy thử lại sau khi giải phóng bộ nhớ GPU.'));
}

export async function acquireLocalCoding(modelId, signal) {
  return transition(async () => {
    signal?.throwIfAborted();
    const model = installation?.models.find(candidate => candidate.id === modelId);
    if (!model) throw new Error('Không tìm thấy model Atelier Local đã cài.');
    if (!active || active.exited || active.model !== modelId) {
      if (active && !active.exited && active.requests) throw new Error('Model Atelier Local kia đang trả lời. Hãy đợi lượt đó hoàn tất rồi đổi model.');
      await stopServer(active);
      active = await startServer(model);
      try { await waitUntilReady(active, signal); }
      catch (error) { await stopServer(active); throw error; }
    }
    const server = active;
    clearTimeout(server.idleTimer);
    server.requests++;
    return {
      url: `${server.baseURL}/v1/chat/completions`,
      headers: { Authorization: `Bearer ${server.apiKey}` },
      release() {
        if (--server.requests || server !== active) return;
        server.idleTimer = setTimeout(() => {
          void transition(async () => { if (!server.requests && active === server) await stopServer(server); });
        }, idleMs);
        server.idleTimer.unref();
      },
    };
  });
}

export function stopLocalCoding() {
  return transition(() => stopServer(active));
}
