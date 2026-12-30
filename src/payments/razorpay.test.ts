import { createHmac } from 'crypto';
import chai, { expect } from 'chai';
import chaiAsPromised from 'chai-as-promised';
import {
  createGateway,
  gatewayConfig,
  GatewayError,
  type RazorpayOrder
} from './razorpay';

chai.use(chaiAsPromised);

const KEY_ID = 'rzp_test_abc123';
const KEY_SECRET = 'secret-for-tests-only';

const env = (extra: Record<string, string | undefined> = {}) =>
  ({
    RAZORPAY_KEY_ID: KEY_ID,
    RAZORPAY_KEY_SECRET: KEY_SECRET,
    ...extra
  }) as NodeJS.ProcessEnv;

/** A fetch that answers with one canned body, and records what it was asked. */
function stubFetch(body: unknown, ok = true) {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  const impl = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} });
    return {
      ok,
      json: async () => body
    } as Response;
  }) as unknown as typeof fetch;
  return { impl, calls };
}

const order = (over: Partial<RazorpayOrder> = {}): RazorpayOrder => ({
  id: 'order_ABC123',
  amount: 250000,
  amount_paid: 0,
  currency: 'INR',
  receipt: '11111111-1111-1111-1111-111111111111',
  status: 'created',
  ...over
});

describe('Razorpay gateway', () => {
  describe('Configuration', () => {
    it('is not configured when either credential is missing', () => {
      expect(gatewayConfig(env({ RAZORPAY_KEY_ID: undefined }))).to.equal(null);
      expect(gatewayConfig(env({ RAZORPAY_KEY_SECRET: undefined }))).to.equal(
        null
      );
      expect(gatewayConfig(env({ RAZORPAY_KEY_ID: '  ' }))).to.equal(null);
    });

    it('reads credentials and trims the whitespace a .env file leaves behind', () => {
      const config = gatewayConfig(
        env({
          RAZORPAY_KEY_ID: `  ${KEY_ID}  `,
          RAZORPAY_KEY_SECRET: KEY_SECRET
        })
      );
      expect(config?.keyId).to.equal(KEY_ID);
      expect(config?.keySecret).to.equal(KEY_SECRET);
    });

    it('exposes only the publishable key, never the secret', () => {
      const client = createGateway(env(), stubFetch(order()).impl);
      expect(client?.keyId).to.equal(KEY_ID);
      expect(JSON.stringify(client)).to.not.contain(KEY_SECRET);
    });

    it('builds no client at all without credentials', () => {
      expect(createGateway(env({ RAZORPAY_KEY_ID: undefined }))).to.equal(null);
    });
  });

  describe('Creating an order', () => {
    it('sends the amount it was given, in paise, with the reference as receipt', async () => {
      const fetcher = stubFetch(order());
      const client = createGateway(env(), fetcher.impl);
      await client!.createOrder(250000, order().receipt);

      const [call] = fetcher.calls;
      expect(call.url).to.equal('https://api.razorpay.com/v1/orders');
      const body = JSON.parse(String(call.init.body));
      expect(body).to.deep.equal({
        amount: 250000,
        currency: 'INR',
        receipt: order().receipt,
        partial_payment: false
      });
    });

    it('authenticates with the key id and secret', async () => {
      const fetcher = stubFetch(order());
      await createGateway(env(), fetcher.impl)!.createOrder(
        250000,
        order().receipt
      );
      const header = (fetcher.calls[0].init.headers as Record<string, string>)
        .Authorization;
      expect(header).to.equal(
        'Basic ' + Buffer.from(`${KEY_ID}:${KEY_SECRET}`).toString('base64')
      );
    });

    it('refuses an amount that is not a positive whole number of paise', async () => {
      const client = createGateway(env(), stubFetch(order()).impl)!;
      for (const amount of [0, -1, 12.5, Number.MAX_SAFE_INTEGER + 2]) {
        await expect(
          client.createOrder(amount, order().receipt)
        ).to.be.rejectedWith(GatewayError);
      }
    });

    it('refuses an order that does not echo back what we asked for', async () => {
      const cases: Array<Partial<RazorpayOrder>> = [
        { amount: 1 },
        { receipt: 'someone-elses-booking' },
        { currency: 'USD' }
      ];
      for (const over of cases) {
        const client = createGateway(env(), stubFetch(order(over)).impl)!;
        await expect(
          client.createOrder(250000, order().receipt)
        ).to.be.rejectedWith(GatewayError);
      }
    });

    it('refuses a response that is not shaped like an order', async () => {
      for (const body of [null, {}, { id: 'not_an_order' }]) {
        const client = createGateway(env(), stubFetch(body).impl)!;
        await expect(
          client.createOrder(250000, order().receipt)
        ).to.be.rejectedWith(GatewayError);
      }
    });
  });

  describe('Reading an order', () => {
    it('refuses to fetch anything that is not an order id', async () => {
      const client = createGateway(env(), stubFetch(order()).impl)!;
      await expect(client.fetchOrder('../orders')).to.be.rejectedWith(
        GatewayError
      );
      await expect(client.fetchOrder('pay_ABC')).to.be.rejectedWith(
        GatewayError
      );
    });

    it('reads an order by id', async () => {
      const fetcher = stubFetch(order({ status: 'paid', amount_paid: 250000 }));
      const result = await createGateway(env(), fetcher.impl)!.fetchOrder(
        'order_ABC123'
      );
      expect(fetcher.calls[0].url).to.equal(
        'https://api.razorpay.com/v1/orders/order_ABC123'
      );
      expect(result.status).to.equal('paid');
      expect(result.amount_paid).to.equal(250000);
    });

    it('finds an order already opened for a reference, and nothing otherwise', async () => {
      const found = createGateway(env(), stubFetch({ items: [order()] }).impl)!;
      expect(await found.findOrderByReference(order().receipt)).to.include({
        id: 'order_ABC123'
      });

      const empty = createGateway(env(), stubFetch({ items: [] }).impl)!;
      expect(await empty.findOrderByReference(order().receipt)).to.equal(null);

      const other = createGateway(
        env(),
        stubFetch({ items: [order({ receipt: 'another' })] }).impl
      )!;
      expect(await other.findOrderByReference(order().receipt)).to.equal(null);
    });

    it('escapes the reference it puts in the query string', async () => {
      const fetcher = stubFetch({ items: [] });
      await createGateway(env(), fetcher.impl)!.findOrderByReference('a b&c=d');
      expect(fetcher.calls[0].url).to.contain('receipt=a%20b%26c%3Dd');
    });
  });

  describe('Gateway failures', () => {
    it('reports a refused response as a 503 without leaking the request', async () => {
      const client = createGateway(
        env(),
        stubFetch({ error: 'nope' }, false).impl
      )!;
      const error = await client
        .fetchOrder('order_ABC123')
        .catch((cause: unknown) => cause);
      expect(error).to.be.instanceOf(GatewayError);
      expect((error as GatewayError).statusCode).to.equal(503);
      expect((error as GatewayError).message).to.not.contain(KEY_SECRET);
    });

    it('reports a connection failure as a 503, not as the underlying error', async () => {
      const exploding = (async () => {
        throw new Error(`connect ECONNREFUSED with ${KEY_SECRET}`);
      }) as unknown as typeof fetch;
      const client = createGateway(env(), exploding)!;
      const error = await client
        .fetchOrder('order_ABC123')
        .catch((cause: unknown) => cause);
      expect(error).to.be.instanceOf(GatewayError);
      expect((error as GatewayError).message).to.not.contain(KEY_SECRET);
    });
  });

  describe('Payment signature', () => {
    const client = () => createGateway(env(), stubFetch(order()).impl)!;
    const sign = (secret: string, payload: string) =>
      createHmac('sha256', secret).update(payload).digest('hex');

    it('accepts the signature Razorpay computes over order|payment', () => {
      const signature = sign(KEY_SECRET, 'order_ABC123|pay_XYZ789');
      expect(
        client().verifyPaymentSignature('order_ABC123', 'pay_XYZ789', signature)
      ).to.equal(true);
    });

    it('rejects a signature made with the wrong secret', () => {
      const signature = sign('not-our-secret', 'order_ABC123|pay_XYZ789');
      expect(
        client().verifyPaymentSignature('order_ABC123', 'pay_XYZ789', signature)
      ).to.equal(false);
    });

    it('rejects a signature that belongs to a different order or payment', () => {
      const signature = sign(KEY_SECRET, 'order_OTHER|pay_XYZ789');
      expect(
        client().verifyPaymentSignature('order_ABC123', 'pay_XYZ789', signature)
      ).to.equal(false);
      expect(
        client().verifyPaymentSignature(
          'order_OTHER',
          'pay_DIFFERENT',
          signature
        )
      ).to.equal(false);
    });

    it('rejects anything that is not 64 hex characters, without throwing', () => {
      for (const bad of ['', 'zz', 'g'.repeat(64), '00'.repeat(40)]) {
        expect(
          client().verifyPaymentSignature('order_ABC123', 'pay_XYZ789', bad)
        ).to.equal(false);
      }
    });
  });
});
