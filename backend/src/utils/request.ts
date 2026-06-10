import type { Request } from 'express';

/** 从请求中提取客户端 IP（支持代理头） */
export function getClientIp(req: Request): string {
  return (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim()
    ?? req.socket?.remoteAddress
    ?? 'unknown';
}

/** 从请求中提取 User-Agent */
export function getUserAgent(req: Request): string {
  return req.headers['user-agent'] ?? 'unknown';
}
