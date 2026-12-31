import { expect } from 'chai';
import { Audit, Booking, Nomination, SponsorEnquiry, User } from 'db';
import { ADMIN, book, bookPaid, call, GATE, signIn } from './helpers';

const UNKNOWN = '3f2b8c1e-7a4d-4e6b-9c0f-1d2e3f4a5b6c';

describe('Staff sign-in', () => {
  it('signs in and says who it is', async () => {
    const { status, body } = await call('POST', '/auth/login', {
      email: ' OFFICE@test.in ',
      password: ADMIN.password
    });
    expect(status).to.equal(200);
    expect(body.user).to.include({ email: ADMIN.email, role: 'admin' });
    expect(JSON.stringify(body)).to.not.contain('$2');
  });

  it('gives one answer for a wrong password, no account, or one switched off', async () => {
    await User.update({ active: false }, { where: { email: GATE.email } });
    const answers = await Promise.all([
      call('POST', '/auth/login', { ...ADMIN, password: 'wrong' }),
      call('POST', '/auth/login', { ...ADMIN, email: 'nobody@test.in' }),
      call('POST', '/auth/login', GATE)
    ]);
    expect(answers.map((a) => a.status)).to.deep.equal([401, 401, 401]);
    expect(new Set(answers.map((a) => a.body.message)).size).to.equal(1);
  });

  it('keeps visitors and gate staff out of the office routes', async () => {
    const gate = await signIn(GATE);
    const { reference } = await book();
    const routes: Array<[string, string, unknown?]> = [
      ['GET', '/bookings'],
      ['GET', `/bookings/${reference}`],
      ['PUT', `/bookings/${reference}/status`, { status: 'confirmed' }],
      ['POST', `/bookings/${reference}/whatsapp`],
      ['DELETE', `/check-in/${reference}`],
      ['GET', '/sponsors'],
      ['PUT', '/sponsors/1', { status: 'closed' }],
      ['GET', '/nominations'],
      ['PUT', '/nominations/1', { status: 'closed' }]
    ];
    for (const [method, path, body] of routes) {
      expect((await call(method, path, body)).status, path).to.equal(401);
      expect((await call(method, path, body, 'x.y.z')).status, path).to.equal(
        401
      );
      expect((await call(method, path, body, gate)).status, path).to.equal(403);
    }
    for (const [method, path] of [
      ['POST', `/check-in/${reference}`],
      ['GET', '/check-in/summary'],
      ['GET', '/check-in/lookup?code=abcdef']
    ]) {
      expect((await call(method, path)).status, path).to.equal(401);
    }
  });

  it('ends access at once when an account is switched off', async () => {
    const token = await signIn(ADMIN);
    await User.update({ active: false }, { where: { email: ADMIN.email } });
    expect((await call('GET', '/bookings', undefined, token)).status).to.equal(
      401
    );
  });
});

describe('The event office', () => {
  it('lists, filters, searches, pages and totals bookings', async () => {
    const token = await signIn(ADMIN);
    await bookPaid({ name: 'Arun 100%', pass: 'deepam', quantity: 4 });
    await book({ name: 'Bhavani', phone: '9000000001' });
    await book({ name: 'Chitra', phone: '9000000002' });
    const list = async (query: string) =>
      (await call('GET', `/bookings?${query}`, undefined, token)).body;

    const all = await list('pageSize=2');
    expect(all.total).to.equal(3);
    expect(all.bookings.map((b: { name: string }) => b.name)).to.deep.equal([
      'Chitra',
      'Bhavani'
    ]);
    expect(all.totals.confirmed).to.deep.equal({
      bookings: 1,
      people: 4,
      amount: 400_000
    });
    expect((await list('pageSize=2&page=2')).bookings).to.have.length(1);
    expect((await list('status=confirmed')).total).to.equal(1);
    expect((await list('pass=rudra')).total).to.equal(2);
    expect((await list('search=bhav')).total).to.equal(1);
    expect((await list('search=900000000')).total).to.equal(2);
    expect((await list('search=0%25')).total, 'a % is a letter').to.equal(1);
    expect(
      (await call('GET', '/bookings?status=x', undefined, token)).status
    ).to.equal(400);
  });

  it('opens one booking with its payment and messages, newest first', async () => {
    const token = await signIn(ADMIN);
    const { reference, orderId } = await bookPaid();
    await call('POST', `/bookings/${reference}/whatsapp`, undefined, token);
    const open = (code: string) =>
      call('GET', `/bookings/${code}`, undefined, token);
    const { status, body } = await open(reference);
    expect(status).to.equal(200);
    expect(body).to.include({
      reference,
      name: 'Meena R',
      status: 'confirmed'
    });
    expect(body.payment).to.include({ orderId, status: 'paid' });
    expect(
      body.messages.map((message: { requestId: string }) => message.requestId)
    ).to.deep.equal(['req-2', 'req-1']);
    expect((await open(UNKNOWN)).status).to.equal(404);
  });

  it('confirms by hand, cancels for good, and records who did it', async () => {
    const token = await signIn(ADMIN);
    const { reference } = await book();
    const set = (status: string) =>
      call('PUT', `/bookings/${reference}/status`, { status }, token);
    expect((await set('confirmed')).body.status).to.equal('confirmed');
    expect((await set('cancelled')).body.status).to.equal('cancelled');
    expect((await set('confirmed')).status).to.equal(409);
    expect((await set('pending')).status).to.equal(400);
    const audits = await Audit.findAll({ where: { action: 'STATUS' } });
    expect(audits).to.have.length(2);
    expect(audits[0].performedBy).to.be.a('number');
  });
});

describe('The gate', () => {
  const scan = (reference: string, token: string, people?: number) =>
    call(
      'POST',
      `/check-in/${reference}`,
      people === undefined ? undefined : { people },
      token
    );

  it('lets a group in, together or in parts, and no more', async () => {
    const token = await signIn(GATE);
    const { reference } = await bookPaid({ quantity: 5 });
    const first = await scan(reference, token, 2);
    expect(first.body).to.include({ result: 'admitted', people: 2 });
    expect(first.body.booking).to.include({ checkedIn: 2, remaining: 3 });
    expect(JSON.stringify(first.body)).to.not.contain('98765');
    expect((await scan(reference, token, 4)).body.result).to.equal('too-many');
    expect((await scan(reference, token)).body.people).to.equal(3);
    const used = await scan(reference, token);
    expect([used.status, used.body.result]).to.deep.equal([
      409,
      'already-used'
    ]);
  });

  it('admits once when a pass and its screenshot are scanned together', async () => {
    const token = await signIn(GATE);
    const { reference } = await bookPaid({ quantity: 3 });
    const answers = await Promise.all(
      Array.from({ length: 6 }, () => scan(reference, token, 1))
    );
    expect(answers.filter((a) => a.status === 200)).to.have.length(3);
    expect(await Booking.findOne()).to.include({ checkedIn: 3 });
  });

  it('refuses an unpaid, cancelled or unknown pass', async () => {
    const [gate, admin] = [await signIn(GATE), await signIn(ADMIN)];
    const { reference } = await book();
    expect((await scan(reference, gate)).body.result).to.equal('not-confirmed');
    await call(
      'PUT',
      `/bookings/${reference}/status`,
      { status: 'cancelled' },
      admin
    );
    expect((await scan(reference, gate)).body.message).to.contain('cancelled');
    expect((await scan(UNKNOWN, gate)).status).to.equal(404);
  });

  it('counts arrivals, finds a typed code, and lets an admin undo', async () => {
    const [gate, admin] = [await signIn(GATE), await signIn(ADMIN)];
    const { reference } = await bookPaid({ quantity: 4 });
    await scan(reference, gate, 3);
    const summary = await call('GET', '/check-in/summary', undefined, gate);
    expect(summary.body).to.include({ people: 4, checkedIn: 3 });
    const code = reference.slice(0, 8).toUpperCase();
    const found = await call(
      'GET',
      `/check-in/lookup?code=${code}`,
      undefined,
      gate
    );
    expect(found.body.bookings[0].reference).to.equal(reference);
    const undone = await call(
      'DELETE',
      `/check-in/${reference}`,
      undefined,
      admin
    );
    expect(undone.body.booking.checkedIn).to.equal(0);
  });
});

describe('Sponsors', () => {
  const enquiry = {
    tier: 'Title partner',
    brand: 'Kaveri Foods',
    email: 'Hello@Kaveri.in'
  };

  it('keeps one enquiry however often the button is pressed', async () => {
    const answers = await Promise.all(
      Array.from({ length: 4 }, () => call('POST', '/public/sponsors', enquiry))
    );
    expect(answers.map((a) => a.status).sort()).to.deep.equal([
      200, 200, 200, 201
    ]);
    expect(await SponsorEnquiry.count()).to.equal(1);
  });

  it('refuses an unknown tier, no brand, or a bad email', async () => {
    for (const change of [{ tier: 'x' }, { brand: ' ' }, { email: 'a@b' }]) {
      const { status } = await call('POST', '/public/sponsors', {
        ...enquiry,
        ...change
      });
      expect(status).to.equal(400);
    }
  });

  it('is listed and followed up by the office', async () => {
    const token = await signIn(ADMIN);
    await call('POST', '/public/sponsors', enquiry);
    const { body } = await call('GET', '/sponsors', undefined, token);
    expect(body.enquiries[0]).to.include({
      brand: 'Kaveri Foods',
      email: 'hello@kaveri.in',
      status: 'new'
    });
    const updated = await call(
      'PUT',
      `/sponsors/${body.enquiries[0].id}`,
      { status: 'contacted' },
      token
    );
    expect(updated.body.status).to.equal('contacted');
    expect(
      (await call('PUT', '/sponsors/999', { status: 'closed' }, token)).status
    ).to.equal(404);
  });
});

describe('Award nominations', () => {
  const entry = {
    entryType: 'self',
    name: 'Meena  Iyer',
    handle: '@meena.sings',
    category: 'Devotional Singer or Musician',
    followers: '10K to 50K',
    city: 'Hosur',
    phone: '+91 98765 43210',
    email: 'Meena@Site.in',
    link: 'https://instagram.com/reel/abc'
  };
  const send = (change: object = {}) =>
    call('POST', '/public/nominations', { ...entry, ...change });

  it('keeps one entry however often the button is pressed', async () => {
    const answers = await Promise.all(Array.from({ length: 4 }, () => send()));
    expect(answers.map((a) => a.status).sort()).to.deep.equal([
      200, 200, 200, 201
    ]);
    expect(await Nomination.count()).to.equal(1);
  });

  it('accepts an entry with only what is needed', async () => {
    const { status } = await send({ followers: '', email: '', link: '' });
    expect(status).to.equal(201);
    const saved = await Nomination.findOne();
    expect(saved).to.include({ followers: null, email: null, link: null });
  });

  it('refuses details that are missing or wrong', async () => {
    for (const change of [
      { entryType: 'x' },
      { name: ' ' },
      { handle: '' },
      { category: 'x' },
      { followers: 'x' },
      { city: ['a', 'b'] },
      { phone: '12345' },
      { email: 'a@b' },
      { link: 'javascript:alert(1)' },
      { link: 'instagram.com/x' },
      { entryType: 'other' },
      { entryType: 'other', nominatorName: ' ' }
    ]) {
      expect((await send(change)).status, JSON.stringify(change)).to.equal(400);
    }
    expect(await Nomination.count()).to.equal(0);
  });

  it('is listed and shortlisted by the office', async () => {
    const token = await signIn(ADMIN);
    await send();
    await send({ entryType: 'other', handle: '@b', nominatorName: 'Ravi' });
    const { body } = await call('GET', '/nominations', undefined, token);
    expect(body.total).to.equal(2);
    expect(body.nominations[0]).to.include({
      entryType: 'other',
      nominatorName: 'Ravi',
      email: null
    });
    expect(body.nominations[1]).to.include({
      name: 'Meena Iyer',
      phone: '9876543210',
      email: 'meena@site.in',
      nominatorName: null,
      status: 'new'
    });
    const updated = await call(
      'PUT',
      `/nominations/${body.nominations[1].id}`,
      { status: 'shortlisted' },
      token
    );
    expect(updated.body.status).to.equal('shortlisted');
    expect(await Audit.count({ where: { entityType: 'Nomination' } })).to.equal(
      1
    );
    const shortlisted = await call(
      'GET',
      '/nominations?status=shortlisted',
      undefined,
      token
    );
    expect(shortlisted.body.total).to.equal(1);
    expect(
      (await call('PUT', '/nominations/999', { status: 'closed' }, token))
        .status
    ).to.equal(404);
  });
});
