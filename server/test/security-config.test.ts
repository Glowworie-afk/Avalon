import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readServerConfig } from '../config';

const production = {
  NODE_ENV: 'production', MOCK_LOGIN: 'false', WX_APPID: 'test-app', WX_SECRET: 'test-wx-secret',
  JWT_SECRET: '8369c160f1d48991704c1a2d3b6ee7ac',
};

test('production and unspecified environments fail closed on missing/default secrets and mock login', () => {
  for (const NODE_ENV of ['production', undefined]) {
    for (const JWT_SECRET of [undefined, '', '  ', 'dev-only-change-me', 'change-me'.repeat(8), 'short']) {
      assert.throws(() => readServerConfig({ ...production, NODE_ENV, JWT_SECRET }));
    }
    assert.throws(() => readServerConfig({ ...production, NODE_ENV, MOCK_LOGIN: 'true' }));
  }
  assert.equal(readServerConfig(production).debugEnabled, false);
  for (const TOKEN_TTL of ['0', '-1', 'NaN', 'Infinity', '1.5']) {
    assert.throws(() => readServerConfig({ ...production, TOKEN_TTL }));
  }
  assert.throws(() => readServerConfig({ ...production, MOCK_LOGIN: 'yes' }));
});

test('explicit local development/test allows mock login; real-login development has no debug tools', () => {
  for (const NODE_ENV of ['development', 'test']) {
    assert.equal(readServerConfig({ NODE_ENV, MOCK_LOGIN: 'true' }).debugEnabled, true);
    assert.equal(readServerConfig({ ...production, NODE_ENV }).debugEnabled, false);
  }
});
