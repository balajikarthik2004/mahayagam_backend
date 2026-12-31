import helmet from 'helmet';
import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import type { Request, RequestHandler } from 'express';

/**
 * Security headers and rate limits, in front of every endpoint.
 *
 * Limits are per client address. Behind a proxy or load balancer set
 * TRUST_PROXY to the number of proxies (usually 1): the engine then makes
 * `req.ip` the visitor's address. Left unset behind a proxy, everyone would
 * share one limit; set without a proxy, a caller could forge a new address.
 */

const MINUTE = 60_000;

function limiter(options: {
  minutes: number;
  max: number;
  message: string;
  only?: (req: Request) => boolean;
  key?: (req: Request) => string;
  failuresOnly?: boolean;
}): RequestHandler {
  return rateLimit({
    windowMs: options.minutes * MINUTE,
    limit: options.max,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    skip: (req) =>
      process.env.DISABLE_RATE_LIMIT === 'true' ||
      (options.only ? !options.only(req) : false),
    keyGenerator:
      options.key ??
      ((req) =>
        ipKeyGenerator(req.ip ?? req.socket.remoteAddress ?? 'unknown')),
    skipSuccessfulRequests: options.failuresOnly ?? false,
    handler: (_req, res) => {
      res.status(429).json({ message: options.message });
    }
  });
}

const SIGN_IN_MESSAGE =
  'Too many sign-in attempts. Please wait a few minutes and try again.';

/**
 * Password guessing against one account, from any address. Runs on the login
 * endpoint, after the validator has put the email in one form.
 */
export const accountLoginLimiter = (): RequestHandler =>
  limiter({
    minutes: 15,
    max: 20,
    message: SIGN_IN_MESSAGE,
    key: (req) => `account:${String(req.body?.email ?? '').toLowerCase()}`,
    failuresOnly: true
  });

/** The global middleware chain. Stricter limits come before wider ones. */
export const securityMiddleware = (): Array<
  RequestHandler | { path: string; middleware: RequestHandler }
> => [
  helmet({
    // This service answers JSON and one picture; nothing may load or frame it.
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'none'"],
        frameAncestors: ["'none'"],
        baseUri: ["'none'"],
        formAction: ["'none'"]
      }
    },
    referrerPolicy: { policy: 'no-referrer' },
    hsts: process.env.NODE_ENV === 'production'
  }),
  {
    path: '/auth/login',
    middleware: limiter({ minutes: 15, max: 10, message: SIGN_IN_MESSAGE })
  },
  {
    // Each new booking opens an order at Razorpay. The mount path also covers a
    // receipt being read, which `only` leaves out.
    path: '/public/bookings',
    middleware: limiter({
      minutes: 60,
      max: 30,
      message: 'Too many booking attempts. Please try again later.',
      only: (req) => req.method === 'POST' && req.path === '/'
    })
  },
  {
    path: '/public/sponsors',
    middleware: limiter({
      minutes: 60,
      max: 10,
      message: 'Too many requests. Please try again later.'
    })
  },
  {
    path: '/public/nominations',
    middleware: limiter({
      minutes: 60,
      max: 20,
      message: 'Too many nominations from here. Please try again later.'
    })
  },
  {
    // An open payment is asked about every 4 seconds, and many visitors share one
    // address on college Wi-Fi or a mobile network.
    // Razorpay sends every event from a few addresses; it has its own limit.
    path: '/public',
    middleware: limiter({
      minutes: 15,
      max: 1200,
      message: 'Too many requests. Please wait a moment and try again.',
      only: (req) => !req.path.startsWith('/payments/')
    })
  },
  {
    path: '/public/payments',
    middleware: limiter({
      minutes: 5,
      max: 600,
      message: 'Too many requests.'
    })
  }
];
