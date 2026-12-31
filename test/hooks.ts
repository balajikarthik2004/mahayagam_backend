import 'db/useDatabaseUrl';
import bcrypt from 'bcryptjs';
import { runPendingMigrations, sequelize } from 'node-server-engine';
import { passesSettled } from 'actions';
import { createServer, useJwksFromEnv } from 'app';
import { User } from 'db';
import { connectDatabase } from 'db/connect';
import { ADMIN, GATE } from './helpers';
import { msg91, razorpay, startStubs } from './stubs';

/** One database and one server for the whole run; empty tables for every test. */
before(async function () {
  this.timeout(60_000);
  await startStubs();
  useJwksFromEnv();
  await connectDatabase();
  await runPendingMigrations();
  await createServer().init();
});

beforeEach(async () => {
  await passesSettled();
  await sequelize.query(
    'TRUNCATE "Audits", "Nominations", "SponsorEnquiries", "WhatsAppMessages", "Payments", "Bookings", "Users" RESTART IDENTITY CASCADE'
  );
  for (const account of [ADMIN, GATE]) {
    await User.create({
      ...account,
      name: account.role,
      password: await bcrypt.hash(account.password, 4)
    });
  }
  razorpay.orders.clear();
  razorpay.down = false;
  razorpay.created = 0;
  msg91.sent.length = 0;
  msg91.fail = false;
});
