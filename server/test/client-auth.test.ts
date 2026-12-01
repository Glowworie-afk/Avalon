import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

// Stub the native Taro boundary while executing the real client auth/socket modules.
const clientRequire = createRequire(resolve(__dirname, '../../client/package.json'));
let token = '';
let loginCalls = 0;
let requests: string[] = [];
let status = 200;
const sockets: Array<{
  message: (event: { data: string }) => void;
  closed: () => void;
  sent: string[];
  close(): void;
}> = [];
const taro = {
  getStorageSync: () => token,
  setStorageSync: (_key: string, value: string) => { token = value; },
  removeStorageSync: () => { token = ''; },
  login: async () => { loginCalls++; return { code: 'wx-code' }; },
  request: async (options: { url: string }) => {
    requests.push(options.url);
    return options.url.endsWith('/api/login')
      ? { statusCode: 200, data: { token: 'renewed', openid: 'same-user' } }
      : { statusCode: status, data: { openid: 'same-user' } };
  },
  connectSocket: async () => {
    const socket = {
      message: (_event: { data: string }) => {}, closed: () => {}, sent: [] as string[],
      onMessage(fn: (event: { data: string }) => void) { this.message = fn; },
      onClose(fn: () => void) { this.closed = fn; },
      onError(_fn: () => void) {},
      send(data: { data: string }) { this.sent.push(data.data); },
      close() { this.closed(); },
    };
    sockets.push(socket); return socket;
  },
};
clientRequire.cache[clientRequire.resolve('@tarojs/taro')] = { exports: { __esModule: true, default: taro } } as NodeModule;
Object.assign(globalThis, { __API_ORIGIN__: 'https://test.invalid', __WS_ORIGIN__: 'wss://test.invalid' });
const auth = clientRequire('./src/utils/auth.ts') as { ensureLogin(): Promise<void> };
const socket = clientRequire('./src/utils/socket.ts') as {
  ensureSocket(): Promise<unknown>; closeSocket(): void;
};

test('concurrent app/page login shares one WeChat code exchange', async () => {
  token = ''; loginCalls = 0; requests = []; status = 200;
  await Promise.all([auth.ensureLogin(), auth.ensureLogin(), auth.ensureLogin()]);
  assert.equal(loginCalls, 1); assert.equal(token, 'renewed');
  assert.equal(requests.filter(url => url.endsWith('/api/login')).length, 1);
});

test('expired token renews once; valid token is reused and network/server failures do not change identity', async () => {
  token = 'expired'; loginCalls = 0; status = 401;
  await auth.ensureLogin(); assert.equal(token, 'renewed'); assert.equal(loginCalls, 1);
  status = 200; await auth.ensureLogin(); assert.equal(loginCalls, 1);
  status = 503; await assert.rejects(auth.ensureLogin());
  assert.equal(loginCalls, 1); assert.equal(token, 'renewed'); status = 200;
});

test('socket opens once, waits for authenticated welcome, and reconnects after token renewal', async () => {
  token = 'first'; const one = socket.ensureSocket(); const two = socket.ensureSocket();
  assert.equal(one, two);
  let ready = false; void one.then(() => { ready = true; });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(ready, false); assert.equal(sockets.length, 1);
  sockets[0]!.message({ data: JSON.stringify({ type: 'welcome', payload: { openid: 'same-user' } }) });
  await one; assert.equal(ready, true);
  token = 'second'; const next = socket.ensureSocket();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(sockets.length, 2);
  sockets[1]!.message({ data: JSON.stringify({ type: 'welcome', payload: { openid: 'same-user' } }) });
  await next; socket.closeSocket();
});
