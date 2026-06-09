import jwt from 'jsonwebtoken';
import { v4 as uuidv4 } from 'uuid';

const ACCESS_SECRET = process.env.JWT_ACCESS_SECRET;
const REFRESH_SECRET = process.env.JWT_REFRESH_SECRET;

if (!ACCESS_SECRET) {
  console.error('[JWT] Missing environment variable JWT_ACCESS_SECRET');
  throw new Error('JWT_ACCESS_SECRET environment variable is required');
}
if (!REFRESH_SECRET) {
  console.error('[JWT] Missing environment variable JWT_REFRESH_SECRET');
  throw new Error('JWT_REFRESH_SECRET environment variable is required');
}

console.info('[JWT] Successfully loaded JWT secrets from environment variables');

export interface TokenPayload {
  userId: string;
  type: 'access' | 'refresh';
}

export function generateAccessToken(userId: string): string {
  return jwt.sign(
    { userId, type: 'access' } satisfies TokenPayload,
    ACCESS_SECRET,
    { expiresIn: '15m' },
  );
}

export function generateRefreshToken(userId: string): string {
  return jwt.sign(
    { userId, type: 'refresh' } satisfies TokenPayload,
    REFRESH_SECRET,
    { expiresIn: '7d' },
  );
}

export function generateTokenPair(userId: string): {
  accessToken: string;
  refreshToken: string;
} {
  return {
    accessToken: generateAccessToken(userId),
    refreshToken: generateRefreshToken(userId),
  };
}

export function verifyAccessToken(token: string): TokenPayload {
  return jwt.verify(token, ACCESS_SECRET) as TokenPayload;
}

export function verifyRefreshToken(token: string): TokenPayload {
  return jwt.verify(token, REFRESH_SECRET) as TokenPayload;
}

export function generateId(): string {
  return uuidv4();
}