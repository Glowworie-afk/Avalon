import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { WebSocket } from 'ws';
import { setupWebSocket } from '../ws';
import { signToken } from '../utils/token';
import { config } from '../config';
import { saveRoom, getRoom, _clearAllRooms } from '../store/roomStore';
import { initGame, dealRoles, proposeTeam } from '../game/engine';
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
    const deadline = Date.now() + 2500;
    while (Date.now() < deadline) {
      const i = this.messages.findIndex(m => m.type === type);
      if (i >= 0) return this.messages.splice(i, 1)[0]!;
      await new Promise(resolve => setTimeout(resolve, 5));
    }
    throw new Error(`Missing ${type}; received ${JSON.stringify(this.messages)}`);
  }
  send(type: string, payload: unknown, context = this.context) {
    this.ws.send(JSON.stringify({ type, payload, context }));
  }
}

async function fixture(t: TestContext) {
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
  const room: Room = {
    roomId: 'SECURE', hostOpenid: 'p0', status: 'waiting', createdAt: Date.now(),
    config: { playerCount: 5, useLancelot: false, useLadyOfLake: false },
    players: Array.from({ length: 5 }, (_, seat) => ({ openid: `p${seat}`, nickname: `Player ${seat}`,
      avatarUrl: '', seat, isHost: seat === 0, isReady: true, connected: true })),
  };
  dealRoles(room, () => 0.999999);
  initGame(room);
  proposeTeam(room, 'p0', [0, 1]);
  await saveRoom(room);
  async function connect(openid: string, join = true) {
    const peer = new Peer(new WebSocket(`${url}?token=${signToken(openid)}`));
    peers.push(peer);
    await peer.wait(S.WELCOME);
    if (join) {
      peer.send(C.JOIN_ROOM, { roomId: room.roomId });
      await peer.wait(S.ROOM_UPDATE);
      await peer.wait(S.ROLE_INFO);
    }
    return peer;
  }
  async function reject(peer: Peer, type: string, payload: unknown, context = peer.context) {
    const before = JSON.stringify(room);
    peer.send(type, payload, context);
    const result = await peer.wait(S.ERROR);
    assert.notEqual((result.payload as { message: string }).message, '服务器内部错误');
    assert.equal(JSON.stringify(room), before, 'rejected action must not mutate any private or public room field');
  }
  async function sync(peer: Peer) {
    await saveRoom(room);
    peer.messages = [];
    peer.send(C.JOIN_ROOM, { roomId: room.roomId });
    await peer.wait(S.ROOM_UPDATE);
  }
  return { room, connect, reject, sync, wss };
}

test('malformed WS envelopes and payloads leave full room state unchanged; connection remains usable', async t => {
  const { room, connect, reject } = await fixture(t);
  const p = await connect('p0');
  for (const raw of ['{', 'null', '[]', '42', '"vote"', '{}', '{"type":"vote","payload":null}', '{"type":"room_update","payload":{}}']) {
    const before = JSON.stringify(room);
    p.ws.send(raw);
    await p.wait(S.ERROR);
    assert.equal(JSON.stringify(room), before);
  }
  for (const value of [null, 0, 1, '', 'false', 'true', [], {}]) {
    await reject(p, C.VOTE, { approve: value });
    await reject(p, C.QUEST_ACTION, { fail: value });
    await reject(p, C.JOIN_ROOM, { roomId: value });
    await reject(p, C.ASSASSINATE, { targetOpenid: value });
  }
  await reject(p, C.VOTE, {});
  await reject(p, C.VOTE, { approve: true }, { roomId: room.roomId, actionId: 'old' });
  for (const seats of [[0, 0], [0, '1'], [-1, 1], [0, 1.5], '0,1']) await reject(p, C.PROPOSE_TEAM, { seats });
  for (const invalid of [{ playerCount: '5' }, { playerCount: 11 }, { playerCount: 5.5 }, { useLancelot: 'false' }, { extra: true }]) {
    await reject(p, C.CREATE_ROOM, { config: invalid });
    await reject(p, C.UPDATE_CONFIG, { config: invalid });
  }
  await reject(p, C.DEBUG_SET_ROLES, { assignments: [null] });
  await reject(p, C.DEBUG_SET_ROLES, { assignments: [{ openid: 'p0', role: '__proto__' }] });
  p.ws.send(Buffer.from('{}'));
  await p.wait(S.ERROR);
  p.send(C.PING, {});
  await p.wait(S.PONG);
});

test('membership, phase, role, target and Good quest-card permissions are enforced without mutation', async t => {
  const { room, connect, reject, sync } = await fixture(t);
  const host = await connect('p0');
  const guest = await connect('p1');
  const outsider = await connect('outsider', false);
  await reject(outsider, C.VOTE, { approve: true }, host.context);
  await reject(guest, C.UPDATE_CONFIG, { config: { playerCount: 6 } });
  await reject(guest, C.START_GAME, {});
  await reject(host, C.UPDATE_CONFIG, { config: { playerCount: 6 } });
  await reject(guest, C.TOGGLE_READY, {});
  room.game!.phase = 'team_building';
  await sync(guest);
  await reject(guest, C.PROPOSE_TEAM, { seats: [0, 1] });
  await reject(guest, C.VOTE, { approve: true });
  room.game!.phase = 'quest';
  await sync(host);
  await reject(host, C.QUEST_ACTION, { fail: true });
  room.game!.proposedTeam = [2, 3];
  await sync(host);
  await reject(host, C.QUEST_ACTION, { fail: false });
  room.config.useLadyOfLake = true;
  room.game!.phase = 'lady'; room.game!.ladyOfLakeHolder = 0;
  await sync(guest);
  await reject(guest, C.LADY_INSPECT, { targetOpenid: 'p3' });
  await sync(host);
  await reject(host, C.LADY_INSPECT, { targetOpenid: 'outsider' });
  room.game!.phase = 'assassin';
  await sync(guest);
  await reject(guest, C.ASSASSINATE, { targetOpenid: 'p0' });
  const assassin = await connect('p4');
  await reject(assassin, C.ASSASSINATE, { targetOpenid: 'outsider' });
});

test('duplicate votes, old action windows and previous-game messages are rejected', async t => {
  const { room, connect, reject, sync } = await fixture(t);
  const p = await connect('p0');
  const old = p.context;
  p.send(C.VOTE, { approve: false });
  await p.wait(S.ROOM_UPDATE);
  assert.equal(room.game!.votes.p0, 'reject');
  await reject(p, C.VOTE, { approve: true });
  room.game!.round = 2; room.game!.votes = {};
  await sync(p);
  assert.notDeepEqual(p.context, old);
  await reject(p, C.VOTE, { approve: true }, old);
  const priorGame = p.context;
  initGame(room); proposeTeam(room, 'p0', [0, 1]);
  await sync(p);
  await reject(p, C.VOTE, { approve: true }, priorGame);
  p.send(C.VOTE, { approve: true });
  await p.wait(S.ROOM_UPDATE);
  assert.equal(room.game!.votes.p0, 'approve');
});

test('one identity cannot create or join another room, including after session replacement', async t => {
  const { room, connect, reject } = await fixture(t);
  const first = await connect('p0');
  const secondRoom: Room = { ...structuredClone(room), roomId: 'OTHER', players: [], status: 'waiting' };
  await saveRoom(secondRoom);
  await reject(first, C.CREATE_ROOM, {});
  await reject(first, C.JOIN_ROOM, { roomId: 'OTHER' });
  const closed = new Promise<number>(resolve => first.ws.once('close', resolve));
  const replacement = await connect('p0');
  assert.equal(await closed, 4002);
  assert.equal(room.players[0]!.connected, true, 'old socket close must not disconnect replacement');
  await reject(replacement, C.JOIN_ROOM, { roomId: 'OTHER' });
  assert.equal(secondRoom.players.length, 0);
  assert.equal(room.players.filter(p => p.openid === 'p0').length, 1);
  replacement.send(C.VOTE, { approve: true });
  await replacement.wait(S.ROOM_UPDATE);
  assert.equal(room.game!.votes.p0, 'approve');
});

test('debug messages are denied when debug is disabled even if mock login is set', async t => {
  const { room, connect, reject } = await fixture(t);
  const p = await connect('p0');
  const previous = config.debugEnabled;
  Object.assign(config, { debugEnabled: false });
  try {
    await reject(p, C.DEBUG_FILL_BOTS, {});
    await reject(p, C.DEBUG_SET_ROLES, { assignments: room.players.map(p => ({ openid: p.openid, role: p.role })) });
  } finally { Object.assign(config, { debugEnabled: previous }); }
});

test('oversized frames close the attacker without changing game state', async t => {
  const { room, connect } = await fixture(t);
  const p = await connect('outsider', false);
  const before = JSON.stringify(room);
  const closed = new Promise<number>(resolve => p.ws.once('close', resolve));
  p.ws.send('x'.repeat(17 * 1024));
  assert.equal(await closed, 1009);
  assert.equal(JSON.stringify(await getRoom(room.roomId)), before);
});
