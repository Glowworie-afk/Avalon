import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRoleList, ROLE_META, toPublicRoom, type Room, type Role, type RoleInfo, ClientEvent as C, ServerEvent as S } from '@avalon/shared';
import { buildRoleInfo, dealRoles, initGame } from '../game/engine';
import { fixture } from './helpers/lobby';

const extras: Record<number, Role[]> = { 5: [], 6: [], 7: ['oberon'], 8: ['minion'], 9: ['mordred'], 10: ['mordred', 'oberon'] };
const goodCounts: Record<number, number> = { 5: 3, 6: 4, 7: 4, 8: 5, 9: 6, 10: 6 };
function expectedVision(room: Room, role: Role): Record<string, string[]> {
  const ids = (...roles: Role[]) => room.players.filter(p => roles.includes(p.role!)).map(p => p.openid);
  if (role === 'merlin') return { knownEvil: ids('morgana', 'assassin', 'oberon', 'minion', 'evil_lancelot') };
  if (role === 'percival') return { merlinCandidates: ids('merlin', 'morgana') };
  if (['morgana', 'assassin', 'mordred', 'minion'].includes(role)) {
    return { fellowEvil: room.players.filter(p => p.role !== role && ['morgana', 'assassin', 'mordred', 'minion', 'evil_lancelot'].includes(p.role!)).map(p => p.openid) };
  }
  return {};
}

for (const expansion of [false, true]) for (let count = expansion ? 7 : 5; count <= 10; count++) {
  test(`${expansion ? 'expansion' : 'base'} ${count}: exact confirmed roles, ratios, private views and reconnect`, async t => {
    const { host, room, fill, connect } = await fixture(t, count, expansion);
    const guests = await fill(); host.send(C.START_GAME, {}); await host.wait(S.GAME_STARTED);
    const expected: Role[] = ['merlin', 'percival', ...Array<Role>(goodCounts[count]! - 2).fill('loyal'), 'morgana', 'assassin', ...extras[count]!];
    if (expansion) {
      expected[expected.lastIndexOf('loyal')] = 'good_lancelot';
      expected[expected.indexOf(count === 10 ? 'oberon' : extras[count]![0]!)] = 'evil_lancelot';
    }
    assert.deepEqual(room.players.map(p => p.role).sort(), expected.sort());
    assert.equal(room.players.filter(p => p.team === 'good').length, goodCounts[count]);
    const initial = new Map<string, RoleInfo>();
    const peers = [host, ...guests];
    for (let i = 0; i < count; i++) {
      const p = room.players[i]!;
      const message = await peers[i]!.wait(S.ROLE_INFO);
      const info = (message.payload as { info: RoleInfo }).info;
      assert.deepEqual(info, { role: p.role, team: ROLE_META[p.role!].team, ...expectedVision(room, p.role!) });
      initial.set(p.openid, info);
    }
    // Loyalty changes only current allegiance, never original knowledge or identity.
    for (const p of room.players) if (p.role?.includes('lancelot')) p.team = p.team === 'good' ? 'evil' : 'good';
    for (const p of room.players) assert.deepEqual(buildRoleInfo(room, p.openid), { ...initial.get(p.openid), team: p.team });
    const state = JSON.stringify(room.game);
    const roles = room.players.map(p => [p.openid, p.role, p.team, p.seat]);
    for (const p of room.players) {
      const back = await connect(p.openid); back.send(C.JOIN_ROOM, { roomId: room.roomId });
      const restored = (await back.wait(S.ROLE_INFO)).payload as { info: RoleInfo; restored: boolean };
      assert.equal(restored.restored, true);
      assert.deepEqual(restored.info, { ...initial.get(p.openid), team: p.team });
      const update = await back.wait(S.ROOM_UPDATE);
      const publicText = JSON.stringify(update);
      for (const key of ['"role"', '"team"', 'knownEvil', 'fellowEvil', 'merlinCandidates', 'targetTeam', 'questActions', 'lancelotDeck']) assert.equal(publicText.includes(key), false, key);
    }
    assert.equal(JSON.stringify(room.game), state);
    assert.deepEqual(room.players.map(p => [p.openid, p.role, p.team, p.seat]), roles);
  });
}

test('redealing a new game derives fresh night information; returned views cannot mutate the source', async t => {
  const { room, fill } = await fixture(t, 10, true); await fill();
  dealRoles(room, () => 0.99999); initGame(room);
  const merlin = room.players.find(p => p.role === 'merlin')!;
  const original = buildRoleInfo(room, merlin.openid);
  const copy = buildRoleInfo(room, merlin.openid); copy.knownEvil!.length = 0;
  assert.deepEqual(buildRoleInfo(room, merlin.openid), original);
  assert.throws(() => buildRoleInfo(room, 'outsider'), /missing dealt role/);
  dealRoles(room, () => 0); initGame(room);
  for (const p of room.players) assert.deepEqual(buildRoleInfo(room, p.openid), { role: p.role, team: p.team, ...expectedVision(room, p.role!) });
  assert.equal(JSON.stringify(toPublicRoom(room)).includes('knownEvil'), false);
  assert.equal(buildRoleList(4).length, 0); assert.equal(buildRoleList(11).length, 0);
});
