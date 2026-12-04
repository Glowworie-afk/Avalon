import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
const clientRequire = createRequire(resolve(__dirname, '../../client/package.json'));
const React = clientRequire('react');
Object.assign(globalThis, { React }); // tsx's Node JSX transform uses the classic React runtime.
const { renderToStaticMarkup } = clientRequire('react-dom/server');
clientRequire.extensions['.scss'] = () => {};
clientRequire.extensions['.jpg'] = (module: NodeModule, filename: string) => { module.exports = filename; };
let buttons: Array<{ children: unknown; className?: string; onClick: () => void }> = [];
const component = (tag: string) => (props: any) => {
  if (tag === 'button') buttons.push(props);
  return React.createElement(tag, { className: props.className, 'aria-label': props['aria-label'] }, props.children);
};
clientRequire.cache[clientRequire.resolve('@tarojs/components')] = { exports: {
  View: component('div'), Text: component('span'), Button: component('button'), Image: component('img'),
} } as NodeModule;
clientRequire.cache[clientRequire.resolve('@tarojs/taro')] = { exports: { __esModule: true, default: {} } } as NodeModule;
Object.assign(globalThis, { __WS_ORIGIN__: 'wss://test.invalid', __API_ORIGIN__: 'https://test.invalid' });
const RoleDeal = clientRequire('./src/components/RoleDeal/index.tsx').default;
const GameBoard = clientRequire('./src/components/GameBoard/index.tsx').default;
const room = { roomId: 'TEST', config: { playerCount: 5 }, players: [
  { openid: 'me', nickname: '本人', seat: 0 }, { openid: 'evil', nickname: '秘密目标', seat: 1 },
], game: { phase: 'team_building', round: 1, leaderSeat: 0, proposedTeam: [], questResults: [], rejectCount: 0, ladyHistory: [] } };
const roleInfo = { role: 'merlin', team: 'good', knownEvil: ['evil'] };

test('first deal does not render secrets until the reveal button is clicked', t => {
  let revealed = false; let completed = false;
  t.mock.method(React, 'useState', () => [revealed, (value: boolean) => { revealed = value; }]);
  const render = () => { buttons = []; return renderToStaticMarkup(React.createElement(RoleDeal, { room, roleInfo, onComplete: () => { completed = true; } })); };
  const back = render();
  assert.ok(back.includes('揭晓你的身份')); assert.equal(back.includes('梅林'), false); assert.equal(back.includes('秘密目标'), false);
  buttons.find(p => p.children === '揭晓你的身份')!.onClick();
  const front = render(); assert.ok(front.includes('梅林')); assert.ok(front.includes('秘密目标'));
  assert.equal(front.includes('结合讨论'), false);
  assert.equal(front.includes('返回'), false);
  buttons.find(p => p.className === 'identity-back')!.onClick(); assert.equal(completed, true);
});

test('restored game board defaults to hidden identity and supports explicit open/close', t => {
  const state: unknown[] = []; let index = 0;
  t.mock.method(React, 'useState', (initial: unknown) => {
    const i = index++; if (!(i in state)) state[i] = initial;
    return [state[i], (value: unknown) => { state[i] = value; }];
  });
  const render = () => { index = 0; buttons = []; return renderToStaticMarkup(React.createElement(GameBoard, { room, myOpenid: 'me', roleInfo, questResult: null, gameOver: null, ladyResult: null })); };
  assert.equal(render().includes('identity-front'), false);
  buttons.find(p => p.className === 'role-eye-btn')!.onClick();
  assert.ok(render().includes('开局可见信息'));
  buttons.find(p => p.className === 'identity-back')!.onClick();
  assert.equal(render().includes('identity-front'), false);
});

test('identity card retains all private targets without advice or role-specific public avatars', t => {
  t.mock.method(React, 'useState', () => [true, () => {}]);
  const players = Array.from({ length: 5 }, (_, seat) => ({ openid: `p${seat}`, nickname: `访客${seat}`, seat }));
  const html = renderToStaticMarkup(React.createElement(RoleDeal, {
    room: { ...room, players }, roleInfo: { role: 'merlin', team: 'good', knownEvil: ['p1', 'p2', 'p3', 'p4'] }, onComplete() {},
  }));
  for (let i = 1; i <= 4; i++) assert.ok(html.includes(`访客${i}`));
  assert.equal((html.match(/class="role-vision-player evil"/g) || []).length, 4);
  assert.ok(html.includes('aria-label="收起身份"'));
  assert.equal(html.includes('identity-advice'), false);
});
