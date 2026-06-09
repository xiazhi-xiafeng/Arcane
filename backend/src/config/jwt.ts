import jwt from 'jsonwebtoken';
import { v4 as uuidv4 } from 'uuid';

/** 获取必需的环境变量，缺失时抛出错误并记录日志 */
function requireEnvVar(name: string): string {
  const value = process.env[name];
  if (!value) {
    console.error(`[JWT] Missing environment variable ${name}`);
    throw new Error(`${name} environment variable is required`);
  }
  return value;
}

const ACCESS_SECRET = requireEnvVar('JWT_ACCESS_SECRET');
const REFRESH_SECRET = requireEnvVar('JWT_REFRESH_SECRET');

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
  return jwt.verify(token, ACCESS_SECRET) as unknown as TokenPayload;
}

export function verifyRefreshToken(token: string): TokenPayload {
  return jwt.verify(token, REFRESH_SECRET) as unknown as TokenPayload;
}

export function generateId(): string {
  return uuidv4();
}