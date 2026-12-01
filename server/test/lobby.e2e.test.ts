import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { WebSocket } from 'ws';
import { setupWebSocket } from '../ws';
import { signToken } from '../utils/token';
import { saveRoom, getRoom, _clearAllRooms } from '../store/roomStore';
import { ClientEvent as C, ServerEvent as S, type Room, type Message, type PublicRoom } from '@avalon/shared';

class Peer {
  messages: Message[] = [];
  context: Message['context'];
  constructor(readonly ws: WebSocket) {
    ws.on('message', raw => {
      const msg = JSON.parse(raw.toString()) as Message;
      this.messages.push(msg);
      if (msg.type === S.ROOM_UPDATE) {
        const room = (msg.payload as { room: PublicRoom }).room;
        this.context = { roomId: room.roomId, actionId: room.actionId! };
      }
    });
  }
  async wait(type: string): Promise<Message> {
    const deadline = performance.now() + 2500;
    while (performance.now() < deadline) {
      const i = this.messages.findIndex(m => m.type === type);
      if (i >= 0) return this.messages.splice(i, 1)[0]!;
      await new Promise(resolve => setImmediate(resolve));
    }
    throw new Error(`Missing ${type}; received ${JSON.stringify(this.messages)}`);
  }
  send(type: string, payload: unknown, context = this.context) {
    this.ws.send(JSON.stringify({ type, payload, context }));
  }
}

async function fixture(t: TestContext, count = 5, expansion = false) {
  await _clearAllRooms();
  const server = createServer();
  const wss = setupWebSocket(server);
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const url = `ws://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const peers: Peer[] = [];
  t.after(async () => {
    for (const p of peers) p.ws.terminate();
    for (const ws of wss.clients) ws.terminate();
    await new Promise<void>(resolve => wss.close(() => resolve()));
    await new Promise<void>(resolve => server.close(() => resolve()));
    await _clearAllRooms();
  });
  async function connect(id: string) {
    const p = new Peer(new WebSocket(`${url}?token=${signToken(id)}`));
    peers.push(p); await p.wait(S.WELCOME); return p;
  }
  const host = await connect('p0');
  host.send(C.CREATE_ROOM, { config: { playerCount: count, useLancelot: expansion, useLadyOfLake: expansion } });
  const created = (await host.wait(S.ROOM_UPDATE)).payload as { room: PublicRoom };
  const room = (await getRoom(created.room.roomId))!;
  async function sync(p: Peer) {
    p.send(C.PING, {}); await p.wait(S.PONG); p.messages = [];
  }
  async function join(id: string) {
    const p = await connect(id); p.send(C.JOIN_ROOM, { roomId: room.roomId });
    await p.wait(S.ROOM_UPDATE); await sync(host); return p;
  }
  async function reject(p: Peer, event: string, payload: unknown) {
    await sync(p); const before = JSON.stringify(room);
    p.send(event, payload); await p.wait(S.ERROR);
    assert.equal(JSON.stringify(room), before);
  }
  async function fill() {
    const guests: Peer[] = [];
    for (let i = 1; i < count; i++) {
      const p = await join(`p${i}`); p.send(C.TOGGLE_READY, {}); await p.wait(S.ROOM_UPDATE); guests.push(p);
    }
    await sync(host); return guests;
  }
  return { host, room, connect, join, reject, sync, fill };
}

for (const expansion of [false, true]) {
  for (let count = expansion ? 7 : 5; count <= 10; count++) {
    test(`${expansion ? 'expansion' : 'base'} ${count} players starts with fixed flags and no host readiness`, async t => {
      const { room, host, fill } = await fixture(t, count, expansion);
      await fill(); room.players[0]!.isReady = false;
      host.send(C.START_GAME, {}); await host.wait(S.GAME_STARTED);
      assert.equal(room.status, 'playing');
      assert.equal(room.config.playerCount, count);
      assert.equal(room.config.useLancelot, expansion); assert.equal(room.config.useLadyOfLake, expansion);
    });
  }
}

test('invalid counts, single expansions and mode changes do not mutate the lobby', async t => {
  const { room, host, connect, reject } = await fixture(t);
  const outsider = await connect('outsider');
  for (const playerCount of [0, 4, 11, 5.5, '7', null]) {
    await reject(outsider, C.CREATE_ROOM, { config: { playerCount } });
    await reject(host, C.UPDATE_CONFIG, { config: { playerCount } });
  }
  for (const flags of [{ useLancelot: true }, { useLadyOfLake: true }]) {
    await reject(outsider, C.CREATE_ROOM, { config: { playerCount: 7, ...flags } });
  }
  await reject(host, C.UPDATE_CONFIG, { config: { playerCount: 7, useLancelot: true, useLadyOfLake: true } });
  assert.equal(room.players.length, 1);
});

test('start requires full count, guest readiness and online players; in-game controls are rejected', async t => {
  const { room, host, fill, reject } = await fixture(t);
  await reject(host, C.START_GAME, {});
  const guests = await fill();
  room.players[1]!.isReady = false; await reject(host, C.START_GAME, {});
  room.players[1]!.isReady = true; room.players[1]!.connected = false;
  await reject(host, C.START_GAME, {}); room.players[1]!.connected = true;
  host.send(C.START_GAME, {}); await host.wait(S.GAME_STARTED);
  await reject(host, C.UPDATE_CONFIG, { config: { playerCount: 6 } });
  await reject(host, C.REMOVE_PLAYER, { targetOpenid: 'p1' });
  await reject(guests[0]!, C.TOGGLE_READY, {});
});

test('only host removes guests; invite rejoin is allowed and old action windows are rejected', async t => {
  const { room, host, join, reject, sync } = await fixture(t);
  const guest = await join('p1'); const old = guest.context;
  await reject(guest, C.REMOVE_PLAYER, { targetOpenid: 'p0' });
  await reject(host, C.REMOVE_PLAYER, { targetOpenid: 'p0' });
  await reject(host, C.REMOVE_PLAYER, { targetOpenid: 'missing' });
  host.send(C.REMOVE_PLAYER, { targetOpenid: 'p1' });
  await guest.wait(S.ROOM_LEFT); await host.wait(S.ROOM_UPDATE);
  assert.equal(room.players.length, 1);
  await reject(guest, C.TOGGLE_READY, {});
  guest.send(C.JOIN_ROOM, { roomId: room.roomId }); await guest.wait(S.ROOM_UPDATE);
  assert.equal(room.players[1]!.isReady, false);
  assert.notDeepEqual(guest.context, old);
  const before = JSON.stringify(room);
  guest.send(C.TOGGLE_READY, {}, old); await guest.wait(S.ERROR);
  assert.equal(JSON.stringify(room), before);
  await sync(guest); guest.send(C.TOGGLE_READY, {}); await guest.wait(S.ROOM_UPDATE);
  assert.equal(room.players[1]!.isReady, true);
});

test('host departure chooses next online player; all-offline room waits for a returning host', async t => {
  const { room, host, join, sync } = await fixture(t);
  const first = await join('p1'); const second = await join('p2');
  room.players[1]!.connected = false;
  await sync(host); host.send(C.LEAVE_ROOM, {}); await host.wait(S.ROOM_LEFT); await sync(second);
  assert.equal(room.hostOpenid, 'p2'); assert.deepEqual(room.players.map(p => p.seat), [0, 1]);
  second.send(C.LEAVE_ROOM, {}); await second.wait(S.ROOM_LEFT);
  assert.equal(room.hostOpenid, ''); assert.equal(room.players.length, 1);
  first.send(C.JOIN_ROOM, { roomId: room.roomId }); await sync(first);
  assert.equal(room.hostOpenid, 'p1'); assert.equal(room.players[0]!.isHost, true);
});

for (const action of [C.START_GAME, C.REMOVE_PLAYER] as const) {
  test(`serialized start/remove race: ${action} arrives first`, async t => {
    const { room, host, fill, sync } = await fixture(t); await fill();
    const other = action === C.START_GAME ? C.REMOVE_PLAYER : C.START_GAME;
    host.send(action, action === C.REMOVE_PLAYER ? { targetOpenid: 'p1' } : {});
    host.send(other, other === C.REMOVE_PLAYER ? { targetOpenid: 'p1' } : {});
    await sync(host);
    assert.equal(room.players.length, action === C.START_GAME ? 5 : 4);
    assert.equal(room.status, action === C.START_GAME ? 'playing' : 'waiting');
  });
}

test('concurrent joins never exceed capacity; join/leave keeps unique contiguous seats', async t => {
  const { room, host, join, connect, sync } = await fixture(t);
  for (let i = 1; i < 9; i++) await join(`p${i}`);
  const a = await connect('a'); const b = await connect('b');
  a.send(C.JOIN_ROOM, { roomId: room.roomId }); b.send(C.JOIN_ROOM, { roomId: room.roomId });
  await sync(a); await sync(b);
  assert.equal(room.players.length, 10);
  assert.equal([a, b].filter(p => p.context).length, 1);
  const joined = a.context ? a : b; const excluded = a.context ? b : a;
  joined.send(C.LEAVE_ROOM, {}); excluded.send(C.JOIN_ROOM, { roomId: room.roomId });
  await sync(joined); await sync(excluded); await sync(host);
  assert.ok(room.players.length <= 10);
  assert.equal(new Set(room.players.map(p => p.openid)).size, room.players.length);
  assert.deepEqual(room.players.map(p => p.seat), room.players.map((_, i) => i));
});

test('start racing the final join cannot bypass guest readiness', async t => {
  const { host, room, join, connect, sync } = await fixture(t);
  for (let i = 1; i < 4; i++) {
    const p = await join(`p${i}`); p.send(C.TOGGLE_READY, {}); await p.wait(S.ROOM_UPDATE);
  }
  await sync(host);
  const last = await connect('last');
  last.send(C.JOIN_ROOM, { roomId: room.roomId }); host.send(C.START_GAME, {});
  await sync(host); await sync(last);
  assert.equal(room.status, 'waiting'); assert.equal(room.players.length, 5);
  assert.equal(room.players.find(p => p.openid === 'last')!.isReady, false);
});

test('start racing a guest departure cannot start with missing members', async t => {
  const { host, room, fill, sync } = await fixture(t);
  const guests = await fill(); const leaving = guests[0]!;
  await sync(leaving);
  leaving.send(C.LEAVE_ROOM, {}); host.send(C.START_GAME, {});
  await sync(host); await sync(leaving);
  if (room.players.length === 4) {
    assert.equal(room.status, 'waiting'); assert.equal(room.game, undefined);
  } else {
    // Existing in-game departure behavior is intentionally retained until the abort/reconnect issue.
    assert.equal(room.players.length, 5); assert.equal(room.status, 'finished');
    assert.equal(room.players[1]!.connected, false);
  }
});

test('lobby host retains ownership for exactly 60 seconds then transfers to the next online seat', async t => {
  const { room, host, join, sync } = await fixture(t);
  const guest = await join('p1');
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const started = Date.now();
  const closed = new Promise(resolve => host.ws.once('close', resolve)); host.ws.close(); await closed;
  await sync(guest);
  assert.equal(room.hostOpenid, 'p0'); assert.equal(room.hostReconnectDeadline, started + 60_000);
  t.mock.timers.tick(59_999); await sync(guest);
  assert.equal(room.hostOpenid, 'p0');
  t.mock.timers.tick(1); await sync(guest);
  assert.equal(room.hostOpenid, 'p1'); assert.equal(room.hostReconnectDeadline, undefined);
  assert.equal(room.players[0]!.isHost, false); assert.equal(room.players[1]!.isHost, true);
  t.mock.timers.reset();
});

test('host reconnect cancels its old grace period; a second disconnect gets a new deadline', async t => {
  const { room, host, join, connect, sync } = await fixture(t);
  const guest = await join('p1');
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const closed = new Promise(resolve => host.ws.once('close', resolve)); host.ws.close(); await closed; await sync(guest);
  t.mock.timers.tick(30_000);
  const back = await connect('p0'); back.send(C.JOIN_ROOM, { roomId: room.roomId }); await sync(back);
  assert.equal(room.hostReconnectDeadline, undefined);
  const closedAgain = new Promise(resolve => back.ws.once('close', resolve)); back.ws.close(); await closedAgain; await sync(guest);
  const newDeadline = room.hostReconnectDeadline;
  t.mock.timers.tick(30_000); await sync(guest);
  assert.equal(room.hostOpenid, 'p0'); assert.equal(room.hostReconnectDeadline, newDeadline);
  t.mock.timers.tick(30_000); await sync(guest);
  assert.equal(room.hostOpenid, 'p1');
  t.mock.timers.reset();
});

test('host timeout with no online successor retains room until someone rejoins', async t => {
  const { room, host, connect, sync } = await fixture(t);
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const closed = new Promise(resolve => host.ws.once('close', resolve)); host.ws.close(); await closed;
  const outsider = await connect('observer'); await sync(outsider);
  t.mock.timers.tick(60_000); await sync(outsider);
  assert.equal(room.hostOpenid, ''); assert.ok(await getRoom(room.roomId));
  const back = await connect('p0'); back.send(C.JOIN_ROOM, { roomId: room.roomId }); await sync(back);
  assert.equal(room.hostOpenid, 'p0'); assert.equal(room.players[0]!.isHost, true);
  t.mock.timers.reset();
});

for (const expansion of [false, true]) {
  test(`actual population replaces old requested count for ${expansion ? 'expansion' : 'base'} games`, async t => {
    const { room, host, join, sync } = await fixture(t, 10, expansion);
    const actual = expansion ? 7 : 5;
    for (let i = 1; i < actual; i++) {
      const p = await join(`p${i}`); p.send(C.TOGGLE_READY, {}); await p.wait(S.ROOM_UPDATE);
    }
    await sync(host); host.send(C.START_GAME, {}); await host.wait(S.GAME_STARTED);
    assert.equal(room.config.playerCount, actual);
    assert.equal(room.players.filter(p => p.role).length, actual);
  });
}
