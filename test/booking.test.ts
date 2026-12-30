import { expect } from 'chai';
import { createBooking } from 'actions';
import { EVENT } from 'catalogue';
import { Audit, Booking, Payment } from 'db';
import { book, bookingRequest, bookPaid, call } from './helpers';
import { KEY_ID, razorpay } from './stubs';

const UNKNOWN = '3f2b8c1e-7a4d-4e6b-9c0f-1d2e3f4a5b6c';

describe('Booking a pass', () => {
  it('prices the booking itself and opens an order for that amount', async () => {
    const { status, body } = await call('POST', '/public/bookings', {
      ...bookingRequest({ pass: 'maha', quantity: 3 }),
      total: 1,
      price: 1,
      status: 'confirmed'
    });
    expect(status).to.equal(201);
    expect(body).to.include({
      pass: 'maha',
      passName: 'Maha',
      quantity: 3,
      total: 1_500_000,
      status: 'pending'
    });
    expect(body.order.key).to.equal(KEY_ID);
    expect(razorpay.orders.get(body.order.id)).to.include({
      amount: 1_500_000,
      receipt: body.reference,
      currency: 'INR'
    });
    expect(await Audit.count({ where: { action: 'CREATE' } })).to.equal(1);
  });

  it('never returns the name, phone or secret', async () => {
    const { reference } = await book({ name: 'Private Person' });
    const { body } = await call('GET', `/public/bookings/${reference}`);
    expect(JSON.stringify(body)).to.not.match(/Private|98765|secret/);
  });

  it('makes one booking and one stored order from a double click', async () => {
    const request = bookingRequest();
    const answers = await Promise.all(
      Array.from({ length: 6 }, () => call('POST', '/public/bookings', request))
    );
    expect(answers.map((answer) => answer.status).sort()).to.deep.equal([
      200, 200, 200, 200, 200, 201
    ]);
    expect(new Set(answers.map((a) => a.body.reference)).size).to.equal(1);
    expect(new Set(answers.map((a) => a.body.order.id)).size).to.equal(1);
    expect(await Booking.count()).to.equal(1);
    expect(await Payment.count()).to.equal(1);
  });

  it('refuses the same request key with other details', async () => {
    const request = bookingRequest();
    await call('POST', '/public/bookings', request);
    const again = await call('POST', '/public/bookings', {
      ...request,
      quantity: 9
    });
    expect(again.status).to.equal(409);
  });

  it('continues a booking whose order failed to open', async () => {
    const request = bookingRequest();
    razorpay.down = true;
    expect((await call('POST', '/public/bookings', request)).status).to.equal(
      503
    );
    razorpay.down = false;
    const retry = await call('POST', '/public/bookings', request);
    expect(retry.status).to.equal(200);
    expect(retry.body.order.id).to.match(/^order_/);
    expect(await Booking.count()).to.equal(1);
  });

  it('refuses to book when Razorpay is not set up, writing nothing', async () => {
    const key = process.env.RAZORPAY_KEY_ID;
    delete process.env.RAZORPAY_KEY_ID;
    try {
      const { status } = await call(
        'POST',
        '/public/bookings',
        bookingRequest()
      );
      expect(status).to.equal(503);
      expect(await Booking.count()).to.equal(0);
    } finally {
      process.env.RAZORPAY_KEY_ID = key;
    }
  });

  it('stops selling when the night is over', async () => {
    const error = await createBooking(
      { ...bookingRequest(), phone: '9876543210' },
      EVENT.endsAt
    ).then(
      () => null,
      (reason: { statusCode?: number }) => reason
    );
    expect(error).to.have.property('statusCode', 409);
  });

  const wrong: Array<[string, Record<string, unknown>]> = [
    ['an unknown pass', { pass: 'vip' }],
    ['no people', { quantity: 0 }],
    ['too many people', { quantity: 11 }],
    ['part of a person', { quantity: 1.5 }],
    ['a negative number of people', { quantity: -2 }],
    ['a list as the quantity', { quantity: [1, 2] }],
    ['a list as the request key', { requestKey: [UNKNOWN] }],
    ['a list as the phone', { phone: ['9876543210', '9876543211'] }],
    ['no name', { name: '   ' }],
    ['a very long name', { name: 'x'.repeat(81) }],
    ['a name that is not text', { name: { $ne: '' } }],
    ['a short phone', { phone: '98765' }],
    ['a landline', { phone: '0442345678' }],
    ['a foreign number', { phone: '+1 415 555 2671' }],
    ['no request key', { requestKey: undefined }]
  ];
  for (const [name, change] of wrong) {
    it(`refuses ${name}`, async () => {
      const { status } = await call(
        'POST',
        '/public/bookings',
        bookingRequest(change)
      );
      expect(status).to.equal(400);
      expect(await Booking.count()).to.equal(0);
    });
  }

  it('accepts a number written with +91 and puts a name on one line', async () => {
    const { reference } = await book({
      phone: '+91 98765-43210',
      name: ' மீனா\n\tR '
    });
    const row = await Booking.findOne({ where: { reference } });
    expect(row).to.include({ phone: '9876543210', name: 'மீனா R' });
  });

  it('answers 404 for an unknown reference and 400 for a bad one', async () => {
    expect((await call('GET', `/public/bookings/${UNKNOWN}`)).status).to.equal(
      404
    );
    expect((await call('GET', '/public/bookings/1')).status).to.equal(400);
  });
});

describe('The pass picture', () => {
  it('is a PNG that another site may show, once paid', async () => {
    const { reference } = await bookPaid();
    const { status, body, headers } = await call(
      'GET',
      `/public/bookings/${reference}/pass.png`
    );
    expect(status).to.equal(200);
    expect(headers.get('content-type')).to.equal('image/png');
    expect(headers.get('cross-origin-resource-policy')).to.equal(
      'cross-origin'
    );
    expect(body.subarray(1, 4).toString()).to.equal('PNG');
  });

  it('does not exist before the payment', async () => {
    const { reference } = await book();
    const { status } = await call(
      'GET',
      `/public/bookings/${reference}/pass.png`
    );
    expect(status).to.equal(404);
  });
});
