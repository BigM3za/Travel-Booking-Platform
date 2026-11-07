import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';

export const ACCESS_SECONDS = 15 * 60;
type TokenKind = 'access' | 'refresh';
interface Claims {
  sub: string;
  sid: string;
  kind: TokenKind;
  iss: string;
  aud: string;
  iat: number;
  exp?: number;
  jti: string;
}

/** A deliberately narrow JWT profile: HS256 only, separate keys and audiences, no algorithm negotiation. */
@Injectable()
export class TokenService {
  private readonly keys: Record<TokenKind, string>;
  constructor(config: ConfigService) {
    const access = config.get<string>('JWT_ACCESS_SECRET');
    const refresh = config.get<string>('JWT_REFRESH_SECRET');
    if (
      !access ||
      !refresh ||
      Buffer.byteLength(access) < 32 ||
      Buffer.byteLength(refresh) < 32 ||
      access === refresh
    ) {
      throw new Error('JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must be distinct secrets of at least 32 bytes');
    }
    this.keys = { access, refresh };
  }
  issue(kind: TokenKind, userId: string, sessionId: string): string {
    const now = Math.floor(Date.now() / 1000);
    const payload: Claims = {
      sub: userId,
      sid: sessionId,
      kind,
      iss: 'travel-booking',
      aud: kind,
      iat: now,
      jti: randomUUID(),
      ...(kind === 'access' ? { exp: now + ACCESS_SECONDS } : {}),
    };
    // Refresh validity is the server-side sliding idle expiry, not a fixed JWT expiry.
    const input = `${Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url')}.${Buffer.from(JSON.stringify(payload)).toString('base64url')}`;
    return `${input}.${createHmac('sha256', this.keys[kind]).update(input).digest('base64url')}`;
  }
  verify(token: unknown, kind: TokenKind): Claims {
    try {
      if (typeof token !== 'string' || token.length > 2048) throw new Error();
      const parts = token.split('.');
      if (parts.length !== 3 || parts.some((p) => !/^[A-Za-z0-9_-]+$/.test(p))) throw new Error();
      const [header, body, signature] = parts;
      const actual = Buffer.from(signature, 'base64url');
      const expected = createHmac('sha256', this.keys[kind]).update(`${header}.${body}`).digest();
      if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) throw new Error();
      const h = JSON.parse(Buffer.from(header, 'base64url').toString());
      const p = JSON.parse(Buffer.from(body, 'base64url').toString()) as Claims;
      const now = Math.floor(Date.now() / 1000);
      if (
        h.alg !== 'HS256' ||
        h.typ !== 'JWT' ||
        p.kind !== kind ||
        p.iss !== 'travel-booking' ||
        p.aud !== kind ||
        !Number.isInteger(p.iat) ||
        p.iat > now ||
        typeof p.jti !== 'string' ||
        !/^[a-f0-9]{24}$/.test(p.sub) ||
        !/^[a-f0-9]{24}$/.test(p.sid)
      )
        throw new Error();
      if (kind === 'access' && (!Number.isInteger(p.exp) || p.exp! <= now)) throw new Error();
      return p;
    } catch {
      throw new UnauthorizedException({ code: 'INVALID_TOKEN', message: 'Invalid or expired authentication token' });
    }
  }
}
