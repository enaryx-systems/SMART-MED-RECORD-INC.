import { AsyncLocalStorage } from "node:async_hooks";
import type { NextFunction, Request, Response } from "express";

/** Per-request details the audit log needs, without threading them through every service. */
interface RequestContext {
  ip: string | null;
}

export const requestContext = new AsyncLocalStorage<RequestContext>();

const header = (req: Request, name: string) => {
  const v = req.headers[name];
  return (Array.isArray(v) ? v[0] : v)?.trim() || null;
};

/**
 * The caller's address. Behind Render's proxy the socket address is the
 * proxy's, so the edge's client-IP headers come first, then the left-most
 * X-Forwarded-For entry, then the socket.
 */
export function clientIp(req: Request): string | null {
  const ip =
    header(req, "cf-connecting-ip") ??
    header(req, "true-client-ip") ??
    header(req, "x-forwarded-for")?.split(",")[0]?.trim() ??
    req.socket?.remoteAddress ??
    null;
  return ip ? ip.replace(/^::ffff:/, "").slice(0, 64) : null;
}

/** Express middleware: runs the rest of the request inside its context. */
export function requestContextMiddleware(req: Request, _res: Response, next: NextFunction) {
  requestContext.run({ ip: clientIp(req) }, next);
}
