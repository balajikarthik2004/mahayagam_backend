import { randomUUID } from 'crypto';
import { passesSettled } from 'actions';
import { razorpay } from './stubs';

export const ADMIN = {
  email: 'office@test.in',
  password: 'office-password',
  role: 'admin'
};
export const GATE = {
  email: 'gate@test.in',
  password: 'gate-password',
  role: 'gate'
};

export interface Answer {
  status: number;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- tests read any answer
  body: any;
  headers: Headers;
}

/** Calls the running service over HTTP. */
export async function call(
  method: string,
  path: string,
  body?: unknown,
  token?: string
): Promise<Answer> {
  const response = await fetch(`http://127.0.0.1:${process.env.PORT}${path}`, {
    method,
    headers: {
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {})
    },
    body: body ? JSON.stringify(body) : undefined
  });
  const json = response.headers.get('content-type')?.includes('json');
  return {
    status: response.status,
    headers: response.headers,
    body: json
      ? await response.json()
      : Buffer.from(await response.arrayBuffer())
  };
}

export const bookingRequest = (changes: Record<string, unknown> = {}) => ({
  requestKey: randomUUID(),
  pass: 'rudra',
  quantity: 2,
  name: 'Meena R',
  phone: '98765 43210',
  ...changes
});

export async function book(
  changes: Record<string, unknown> = {}
): Promise<{ reference: string; orderId: string }> {
  const { body } = await call(
    'POST',
    '/public/bookings',
    bookingRequest(changes)
  );
  return { reference: body.reference, orderId: body.order.id };
}

/** A booking that has been paid and whose pass has been handled. */
export async function bookPaid(
  changes: Record<string, unknown> = {}
): Promise<{ reference: string; orderId: string }> {
  const booking = await book(changes);
  razorpay.pay(booking.orderId);
  await call(
    'POST',
    `/public/bookings/${booking.reference}/verify`,
    razorpay.callback(booking.orderId)
  );
  await passesSettled();
  return booking;
}

export async function signIn(account: {
  email: string;
  password: string;
}): Promise<string> {
  const { email, password } = account;
  return (await call('POST', '/auth/login', { email, password })).body
    .accessToken;
}
