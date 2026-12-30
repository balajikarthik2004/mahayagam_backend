// Must stay first: turns DATABASE_URL into the SQL_* settings the engine reads on import.
import 'db/useDatabaseUrl';
import {
  reportError,
  reportInfo,
  runPendingMigrations
} from 'node-server-engine';
import { createServer, productionConfigProblems, useJwksFromEnv } from 'app';
import { connectDatabase } from 'db/connect';
import { startSweep } from 'actions';
import { gateway } from 'payments';
import { whatsappConfig } from 'notifications';

/** Checks the settings, prepares the database, then starts taking requests. */
async function start(): Promise<void> {
  const problems = productionConfigProblems();
  if (problems.length > 0) {
    throw new Error(`Refusing to start:\n- ${problems.join('\n- ')}`);
  }
  useJwksFromEnv();

  await connectDatabase();
  if (process.env.RUN_DB_MIGRATION?.toLowerCase() === 'true') {
    await runPendingMigrations();
  }
  await createServer().init();

  reportInfo(`Razorpay: ${gateway() ? 'ready' : 'NOT SET UP, no bookings'}`);
  reportInfo(
    `WhatsApp: ${whatsappConfig() ? 'ready' : 'not set up, no messages (needs the MSG91 settings and an https:// PUBLIC_SERVICE_URL)'}`
  );
  reportInfo(`Payment and message sweep: ${startSweep() ? 'on' : 'off'}`);
}

start().catch((error: unknown) => {
  reportError(error);
  process.exit(1);
});
