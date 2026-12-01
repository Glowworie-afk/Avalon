import { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { WebSocket } from 'ws';
import { setupWebSocket } from '../../ws';
import { signToken } from '../../utils/token';
import { saveRoom, getRoom, _clearAllRooms } from '../../store/roomStore';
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

export async function fixture(t: TestContext, count = 5, expansion = false) {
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

