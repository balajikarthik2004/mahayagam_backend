import { expect } from 'chai';
import { passesSettled, sweepPasses, sweepPayments } from 'actions';
import { Audit, Booking, Payment, WhatsAppMessage } from 'db';
import { ADMIN, book, bookPaid, call, signIn } from './helpers';
import { msg91, razorpay } from './stubs';

const statusOf = async (reference: string) =>
  (await Booking.findOne({ where: { reference } }))?.status;
const verify = (reference: string, body: unknown) =>
  call('POST', `/public/bookings/${reference}/verify`, body);
const webhook = (body: unknown) =>
  call('POST', '/public/payments/razorpay/webhook', body);

describe('Paying', () => {
  it('confirms the booking and sends one WhatsApp pass', async () => {
    const { reference, orderId } = await book();
    razorpay.pay(orderId);
    const { status, body } = await verify(
      reference,
      razorpay.callback(orderId)
    );
    expect(status).to.equal(200);
    expect(body.status).to.equal('confirmed');
    expect(body).to.not.have.property('order');
    await passesSettled();

    expect(msg91.sent).to.have.length(1);
    expect(msg91.sent[0].key).to.equal('stub-auth');
    const { integrated_number, payload } = JSON.parse(msg91.sent[0].body);
    expect(integrated_number).to.equal('919000000000');
    const [message] = payload.template.to_and_components;
    expect(message.to).to.deep.equal(['919876543210']);
    expect(message.components.header_1.value).to.equal(
      `https://api.test/public/bookings/${reference}/pass.png`
    );
    expect(
      [1, 2, 3, 4, 5].map((n) => message.components[`body_${n}`].value)
    ).to.deep.equal(['Meena R', 'Rudra pass', '2 people', '₹5,000', reference]);
    expect(await Payment.findOne()).to.include({
      status: 'paid',
      paymentId: 'pay_Stub123'
    });
    expect(await WhatsAppMessage.findOne()).to.include({
      status: 'sent',
      requestId: 'req-1'
    });
  });

  it('confirms once when callback, webhook, page and sweep all race', async () => {
    const { reference, orderId } = await book();
    razorpay.pay(orderId);
    const event = { payload: { order: { entity: { id: orderId } } } };
    await Promise.all([
      verify(reference, razorpay.callback(orderId)),
      verify(reference, razorpay.callback(orderId)),
      webhook(event),
      webhook(event),
      call('GET', `/public/bookings/${reference}`),
      sweepPayments()
    ]);
    await passesSettled();
    expect(await statusOf(reference)).to.equal('confirmed');
    expect(msg91.sent).to.have.length(1);
    expect(await Audit.count({ where: { action: 'PAYMENT' } })).to.equal(1);
    expect(await Payment.findOne()).to.include({ paymentId: 'pay_Stub123' });
  });

  it('does not believe a signed callback when Razorpay says unpaid', async () => {
    const { reference, orderId } = await book();
    const { status, body } = await verify(
      reference,
      razorpay.callback(orderId)
    );
    expect(status).to.equal(200);
    expect(body.status).to.equal('pending');
  });

  it('refuses a forged signature', async () => {
    const { reference, orderId } = await book();
    razorpay.pay(orderId);
    const { status } = await verify(reference, {
      ...razorpay.callback(orderId),
      razorpay_signature: 'a'.repeat(64)
    });
    expect(status).to.equal(401);
    expect(await statusOf(reference)).to.equal('pending');
  });

  it("refuses another booking's payment", async () => {
    const cheap = await book({ pass: 'deepam', quantity: 1 });
    const dear = await book({ pass: 'maha', quantity: 10 });
    razorpay.pay(cheap.orderId);
    const { status } = await verify(
      dear.reference,
      razorpay.callback(cheap.orderId)
    );
    expect(status).to.equal(400);
    expect(await statusOf(dear.reference)).to.equal('pending');
  });

  for (const [name, change] of [
    ['a smaller amount', { amount: 100, amount_paid: 100 }],
    ['part of the amount', { amount_paid: 100 }],
    ['another currency', { currency: 'USD' }],
    ['another receipt', { receipt: 'someone-else' }]
  ] as const) {
    it(`does not confirm an order with ${name}`, async () => {
      const { reference, orderId } = await book();
      razorpay.pay(orderId);
      Object.assign(razorpay.orders.get(orderId) as object, change);
      await verify(reference, razorpay.callback(orderId));
      expect(await statusOf(reference)).to.equal('pending');
    });
  }

  it('is confirmed by a payment webhook alone', async () => {
    const { reference, orderId } = await book();
    razorpay.pay(orderId);
    const { status } = await webhook({
      payload: { payment: { entity: { order_id: orderId } } }
    });
    expect(status).to.equal(200);
    expect(await statusOf(reference)).to.equal('confirmed');
    // the office needs it for a refund, and the webhook is only a hint
    expect((await Payment.findOne({ where: { orderId } }))?.paymentId).to.equal(
      'pay_Stub123'
    );
  });

  it('is not confirmed by a forged webhook, and survives nonsense', async () => {
    const { reference, orderId } = await book();
    await webhook({
      event: 'order.paid',
      payload: { order: { entity: { id: orderId, status: 'paid' } } }
    });
    for (const body of [
      {},
      [],
      { payload: null },
      { payload: { order: { entity: { id: { a: 1 } } } } }
    ]) {
      expect((await webhook(body)).status).to.equal(200);
    }
    expect(await statusOf(reference)).to.equal('pending');
  });

  it('stays pending while Razorpay is down, then the sweep confirms it', async () => {
    const { reference, orderId } = await book();
    razorpay.pay(orderId);
    razorpay.down = true;
    const { status, body } = await call('GET', `/public/bookings/${reference}`);
    expect([status, body.status]).to.deep.equal([200, 'pending']);
    razorpay.down = false;
    await sweepPayments();
    expect(await statusOf(reference)).to.equal('confirmed');
  });

  it('records a payment for a cancelled booking without reviving it', async () => {
    const { reference, orderId } = await book();
    const token = await signIn(ADMIN);
    await call(
      'PUT',
      `/bookings/${reference}/status`,
      { status: 'cancelled' },
      token
    );
    razorpay.pay(orderId);
    await verify(reference, razorpay.callback(orderId));
    await passesSettled();
    expect(await statusOf(reference)).to.equal('cancelled');
    expect(await Payment.findOne()).to.include({ status: 'paid' });
    expect(
      await Audit.count({ where: { action: 'PAID_AFTER_CANCELLATION' } })
    ).to.equal(1);
    expect(msg91.sent).to.be.empty;
  });
});

describe('WhatsApp when it fails', () => {
  const age = (minutes: number) => new Date(Date.now() - minutes * 60_000);

  it('keeps the booking, retries later, and stops after three tries', async () => {
    msg91.fail = true;
    const { reference } = await bookPaid();
    expect(await statusOf(reference)).to.equal('confirmed');
    expect(await WhatsAppMessage.findOne()).to.include({
      status: 'failed',
      error: 'MSG91 400: template paused'
    });

    await Booking.update({ confirmedAt: age(30) }, { where: { reference } });
    await sweepPasses();
    expect(msg91.sent, 'too soon to retry').to.have.length(1);

    for (let round = 0; round < 4; round += 1) {
      await WhatsAppMessage.sequelize?.query(
        `UPDATE "WhatsAppMessages" SET "createdAt" = now() - interval '10 minutes'`
      );
      await sweepPasses();
    }
    expect(msg91.sent).to.have.length(3);
  });

  it('sends it on the next try and never again', async () => {
    msg91.fail = true;
    const { reference } = await bookPaid();
    msg91.fail = false;
    await Booking.update({ confirmedAt: age(30) }, { where: { reference } });
    await WhatsAppMessage.sequelize?.query(
      `UPDATE "WhatsAppMessages" SET "createdAt" = now() - interval '10 minutes'`
    );
    await sweepPasses();
    await sweepPasses();
    expect(msg91.sent).to.have.length(2);
  });

  it('lets staff send it again, one at a time', async () => {
    const { reference } = await bookPaid();
    const token = await signIn(ADMIN);
    const again = () =>
      call('POST', `/bookings/${reference}/whatsapp`, undefined, token);
    const answers = await Promise.all([again(), again()]);
    expect(answers.map((a) => a.status).sort()[0]).to.equal(200);
    expect((await again()).body).to.deep.equal({ sent: true });
    msg91.fail = true;
    expect((await again()).status).to.equal(502);
  });
});
