import 'dotenv/config';

/**
 * 统一的服务端配置。
 * 所有敏感信息（appsecret、jwt 密钥）都从 .env 读取，绝不写死在代码里、绝不提交到 git。
 */

function required(name: string, value: string | undefined): string {
  if (!value?.trim()) {
    throw new Error(`缺少必需的环境变量：${name}，请在 server/.env 中配置`);
  }
  return value;
}

export function readServerConfig(env: NodeJS.ProcessEnv) {
  const development = env.NODE_ENV === 'development' || env.NODE_ENV === 'test';
  if (env.MOCK_LOGIN !== undefined && !['true', 'false'].includes(env.MOCK_LOGIN)) {
    throw new Error('MOCK_LOGIN must be true or false');
  }
  const mockLogin = env.MOCK_LOGIN === 'true';
  if (mockLogin && !development) throw new Error('Mock login is development/test only');
  const jwtSecret = development ? (env.JWT_SECRET ?? 'dev-only-change-me') : required('JWT_SECRET', env.JWT_SECRET);
  if (!development && (jwtSecret.trim().length < 32 || /dev-only|change[-_ ]?me|example|test-secret/i.test(jwtSecret))) {
    throw new Error('JWT_SECRET must be a non-default random secret of at least 32 characters');
  }
  const tokenTtl = Number(env.TOKEN_TTL ?? 60 * 60 * 24 * 7);
  if (!Number.isSafeInteger(tokenTtl) || tokenTtl <= 0) throw new Error('TOKEN_TTL must be a positive integer');
  return {
    port: Number(env.PORT ?? 3000),
    mockLogin,
    debugEnabled: development && mockLogin,
    wxAppId: mockLogin ? (env.WX_APPID ?? '') : required('WX_APPID', env.WX_APPID),
    wxSecret: mockLogin ? (env.WX_SECRET ?? '') : required('WX_SECRET', env.WX_SECRET),
    jwtSecret,
    tokenTtl,
  } as const;
}

export const config = readServerConfig(process.env);
