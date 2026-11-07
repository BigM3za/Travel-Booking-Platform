import { ConfigService } from '@nestjs/config';
import { createHmac } from 'node:crypto';
import { TokenService } from './token.service';
import { cookieOptions } from './auth.controller';
const access = 'a'.repeat(32),
  refresh = 'r'.repeat(32);
const config = (extra = {}) => new ConfigService({ JWT_ACCESS_SECRET: access, JWT_REFRESH_SECRET: refresh, ...extra });
const user = '507f1f77bcf86cd799439011',
  session = '507f1f77bcf86cd799439012';
function signed(payload: object, header = { alg: 'HS256', typ: 'JWT' }) {
  const input = `${Buffer.from(JSON.stringify(header)).toString('base64url')}.${Buffer.from(JSON.stringify(payload)).toString('base64url')}`;
  return `${input}.${createHmac('sha256', access).update(input).digest('base64url')}`;
}
describe('ACC-19 JWT profile and cookies', () => {
  it('validates token signatures, type, algorithm, audience, issuer, expiry and identifiers', () => {
    const service = new TokenService(config());
    const token = service.issue('access', user, session);
    const claims = service.verify(token, 'access');
    expect(claims.sub).toBe(user);
    expect(() => service.verify(token, 'refresh')).toThrow();
    expect(() => service.verify(`${token.slice(0, -10)}tamperedxx`, 'access')).toThrow();
    for (const change of [
      { aud: 'other' },
      { iss: 'other' },
      { kind: 'refresh' },
      { exp: 1 },
      { exp: undefined },
      { sub: 'bad' },
      { iat: Date.now() },
    ])
      expect(() => service.verify(signed({ ...claims, ...change }), 'access')).toThrow();
    expect(() => service.verify(signed(claims, { alg: 'none', typ: 'JWT' }), 'access')).toThrow();
  });
  it('refuses missing, short or reused signing keys', () => {
    for (const cfg of [
      { JWT_ACCESS_SECRET: undefined },
      { JWT_REFRESH_SECRET: 'short' },
      { JWT_REFRESH_SECRET: access },
    ])
      expect(() => new TokenService(config(cfg))).toThrow();
  });
  it('sets Secure in production and always httpOnly, SameSite and the same path for clearing', () => {
    expect(cookieOptions(config({ NODE_ENV: 'production' }))).toEqual({
      httpOnly: true,
      sameSite: 'lax',
      secure: true,
      path: '/api',
    });
    expect(cookieOptions(config({ NODE_ENV: 'development' })).secure).toBe(false);
  });
});
