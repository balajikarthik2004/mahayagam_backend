import { createHmac } from 'crypto';
import { createServer, type Server } from 'http';
import type { AddressInfo } from 'net';

/** Stand-ins for Razorpay and MSG91, on real HTTP, so nothing leaves this computer. */

interface Order {
  id: string;
  amount: number;
  amount_paid: number;
  currency: string;
  receipt: string;
  status: string;
}

async function listen(server: Server): Promise<string> {
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

const readBody = async (request: AsyncIterable<Buffer>): Promise<string> => {
  const parts: Buffer[] = [];
  for await (const part of request) parts.push(part);
  return Buffer.concat(parts).toString();
};

export const KEY_ID = 'rzp_test_stub';
const KEY_SECRET = 'stub_secret';

export const razorpay = {
  orders: new Map<string, Order>(),
  /** Answers 500 to everything, as when Razorpay is down. */
  down: false,
  created: 0,
  /** What a buyer paying in Checkout does to the order. */
  pay(orderId: string): void {
    const order = this.orders.get(orderId) as Order;
    order.status = 'paid';
    order.amount_paid = order.amount;
  },
  /** What Checkout then hands the browser. */
  callback(orderId: string, paymentId = 'pay_Stub123') {
    return {
      razorpay_order_id: orderId,
      razorpay_payment_id: paymentId,
      razorpay_signature: createHmac('sha256', KEY_SECRET)
        .update(`${orderId}|${paymentId}`)
        .digest('hex')
    };
  }
};

export const msg91 = {
  sent: [] as Array<{ key: string; body: string }>,
  fail: false
};

export async function startStubs(): Promise<void> {
  const gateway = createServer(async (req, res) => {
    const text = await readBody(req);
    const auth = `Basic ${Buffer.from(`${KEY_ID}:${KEY_SECRET}`).toString('base64')}`;
    const answer = (status: number, body: unknown) => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(body));
    };
    if (razorpay.down) return answer(500, {});
    if (req.headers.authorization !== auth) return answer(401, {});
    const url = new URL(req.url ?? '/', 'http://stub');
    if (req.method === 'POST' && url.pathname === '/orders') {
      const { amount, currency, receipt } = JSON.parse(text) as Order;
      razorpay.created += 1;
      const order: Order = {
        id: `order_Stub${razorpay.created}`,
        amount,
        amount_paid: 0,
        currency,
        receipt,
        status: 'created'
      };
      razorpay.orders.set(order.id, order);
      return answer(200, order);
    }
    if (url.pathname === '/orders') {
      const receipt = url.searchParams.get('receipt');
      const items = [...razorpay.orders.values()].filter(
        (order) => order.receipt === receipt
      );
      return answer(200, { items });
    }
    const [, , id, payments] = url.pathname.split('/');
    const order = razorpay.orders.get(id);
    if (order && payments) {
      const failed = { id: 'pay_StubFailed', status: 'failed' };
      const captured = { id: 'pay_Stub123', status: 'captured' };
      return answer(200, {
        items: order.status === 'paid' ? [failed, captured] : [failed]
      });
    }
    return order ? answer(200, order) : answer(400, {});
  });

  const whatsapp = createServer(async (req, res) => {
    const body = await readBody(req);
    msg91.sent.push({ key: String(req.headers.authkey), body });
    res.writeHead(msg91.fail ? 400 : 200, {
      'Content-Type': 'application/json'
    });
    res.end(
      JSON.stringify(
        msg91.fail
          ? { status: 'fail', errors: 'template paused' }
          : { status: 'success', request_id: `req-${msg91.sent.length}` }
      )
    );
  });

  Object.assign(process.env, {
    RAZORPAY_KEY_ID: KEY_ID,
    RAZORPAY_KEY_SECRET: KEY_SECRET,
    RAZORPAY_API_BASE: await listen(gateway),
    MSG91_AUTH_KEY: 'stub-auth',
    MSG91_WHATSAPP_NUMBER: '+91 90000 00000',
    MSG91_PASS_TEMPLATE: 'mahayagam_pass',
    MSG91_API_URL: await listen(whatsapp),
    PUBLIC_SERVICE_URL: 'https://api.test'
  });
}
