import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ClientEvent as C, ServerEvent as S, type ErrorPayload, type PublicRoom } from '@avalon/shared';
import { fixture } from './helpers/lobby';
import { getRoom } from '../store/roomStore';
import { invitationPath, prepareInvitation } from '../../client/src/utils/invitation';

for (const nickname of [null, { nickname: '' }, { nickname: '微信名字' }]) {
  test(`invitation survives login and profile setup: ${nickname?.nickname || 'new user'}`, async () => {
    const calls: string[] = [];
    const next = await prepareInvitation(' ab12 ', async () => { calls.push('login'); }, async () => {
      assert.deepEqual(calls, ['login']); calls.push('profile'); return nickname;
    });
    assert.equal(next.roomId, 'AB12');
    assert.equal(next.needsNickname, !nickname?.nickname);
    const setup = new URL(invitationPath(next.roomId, true), 'https://mini.invalid');
    const resumed = invitationPath(setup.searchParams.get('roomId')!);
    assert.equal(resumed, '/pages/room/index?mode=join&roomId=AB12');
  });
}

test('invalid invitations and login failures never continue to profile or join', async () => {
  for (const id of [undefined, '', 'ABC', 'AAAA&mode=create', '%', 'abcdefg']) {
    await assert.rejects(() => prepareInvitation(id, async () => { assert.fail('must not login'); }, async () => null), /邀请链接无效/);
  }
  await assert.rejects(() => prepareInvitation('AB12', async () => { throw new Error('登录失败'); }, async () => { assert.fail('must not continue'); }), /登录失败/);
});

test('switch needs explicit current-lobby confirmation; successful switch preserves identity and transfers host', async t => {
  const { host, room: old, join, connect, sync } = await fixture(t);
  await join('p1');
  const owner = await connect('owner'); owner.send(C.CREATE_ROOM, {});
  const target = ((await owner.wait(S.ROOM_UPDATE)).payload as { room: PublicRoom }).room;
  host.send(C.JOIN_ROOM, { roomId: target.roomId });
  const conflict = (await host.wait(S.ERROR)).payload as ErrorPayload;
  assert.equal(conflict.code, 'ROOM_CONFLICT'); assert.equal(conflict.targetRoomId, target.roomId);
  assert.equal(old.players.length, 2); // Cancelling the modal sends no mutation.
  host.send(C.JOIN_ROOM, { roomId: target.roomId, switchFrom: { roomId: old.roomId, actionId: conflict.currentRoom!.actionId } });
  await sync(host);
  const destination = (await getRoom(target.roomId))!;
  assert.equal(destination.players.filter(p => p.openid === 'p0').length, 1);
  assert.equal(old.players.some(p => p.openid === 'p0'), false);
  assert.equal(old.hostOpenid, 'p1');
  host.send(C.JOIN_ROOM, { roomId: target.roomId }); await sync(host);
  assert.equal(destination.players.length, 2);
});

test('unavailable target or stale confirmation leaves the old lobby unchanged', async t => {
  const { host, room: old, connect, join, sync } = await fixture(t);
  const owner = await connect('owner'); owner.send(C.CREATE_ROOM, {});
  const target = ((await owner.wait(S.ROOM_UPDATE)).payload as { room: PublicRoom }).room;
  const confirmation = { roomId: old.roomId, actionId: old.actionId };
  await join('p1'); await sync(host);
  const before = JSON.stringify(old);
  for (const roomId of ['NOPE', target.roomId]) {
    host.send(C.JOIN_ROOM, { roomId, switchFrom: confirmation }); await host.wait(S.ERROR);
    assert.equal(JSON.stringify(old), before);
  }
  const destination = (await getRoom(target.roomId))!;
  for (const unavailable of ['full', 'started']) {
    destination.status = unavailable === 'started' ? 'playing' : 'waiting';
    if (unavailable === 'full') destination.players = Array.from({ length: 10 }, (_, seat) => ({ ...destination.players[0]!, openid: `other${seat}`, seat }));
    host.send(C.JOIN_ROOM, { roomId: destination.roomId, switchFrom: { roomId: old.roomId, actionId: old.actionId } });
    const failure = (await host.wait(S.ERROR)).payload as ErrorPayload;
    assert.match(failure.message, unavailable === 'full' ? /已满/ : /已经开始/);
    assert.equal(JSON.stringify(old), before);
  }
});

test('active-game members cannot switch; invited returning members keep their role and seat', async t => {
  const { host, room, fill, connect, sync } = await fixture(t); await fill();
  const owner = await connect('owner'); owner.send(C.CREATE_ROOM, {});
  const target = ((await owner.wait(S.ROOM_UPDATE)).payload as { room: PublicRoom }).room;
  const oldContext = { roomId: room.roomId, actionId: room.actionId };
  host.send(C.START_GAME, {}); await host.wait(S.GAME_STARTED); await sync(host);
  const before = JSON.stringify(room);
  host.send(C.JOIN_ROOM, { roomId: target.roomId, switchFrom: oldContext }); await host.wait(S.ERROR);
  assert.equal(JSON.stringify(room), before);
  const role = room.players[0]!.role;
  const back = await connect('p0'); back.send(C.JOIN_ROOM, { roomId: room.roomId });
  await back.wait(S.ROLE_INFO); await sync(back);
  assert.equal(room.players.length, 5); assert.equal(room.players[0]!.role, role); assert.equal(room.players[0]!.seat, 0);
  owner.send(C.JOIN_ROOM, { roomId: room.roomId });
  assert.match(((await owner.wait(S.ERROR)).payload as ErrorPayload).message, /已经开始/);
});
