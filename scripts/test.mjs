// Runs the API tests against a real, throwaway Postgres, with stand-ins for
// Razorpay and MSG91. Extra arguments go to mocha.
import { spawnSync } from 'node:child_process';
import { generateKeyPairSync } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import EmbeddedPostgres from 'embedded-postgres';

const freePort = () =>
  new Promise((resolve, reject) => {
    const probe = createServer().on('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });

const directory = mkdtempSync(join(tmpdir(), 'mahayagam-test-'));
const [dbPort, port, secondaryPort] = [
  await freePort(),
  await freePort(),
  await freePort()
];
const database = new EmbeddedPostgres({
  databaseDir: join(directory, 'db'),
  user: 'test',
  password: 'test',
  port: dbPort,
  persistent: false,
  initdbFlags: ['--encoding=UTF8', '--locale=C'],
  onLog: () => {},
  onError: () => {}
});

let status = 1;
try {
  await database.initialise();
  await database.start();
  await database.createDatabase('test');
  const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  // Spelled out rather than inherited, so a developer's .env never reaches a test.
  const { PATH, Path, SystemRoot, TEMP, TMP, HOME, TMPDIR } = process.env;
  status =
    spawnSync(
      process.execPath,
      [
        'node_modules/mocha/bin/mocha.js',
        'test/hooks.ts',
        'test/**/*.test.ts',
        ...process.argv.slice(2)
      ],
      {
        stdio: 'inherit',
        env: {
          PATH: PATH ?? Path,
          SystemRoot,
          TEMP,
          TMP,
          HOME,
          TMPDIR,
          NODE_ENV: 'development',
          SILENCE_REPORT: 'true',
          PORT: String(port),
          SECONDARY_PORT: String(secondaryPort),
          DATABASE_URL: `postgresql://test:test@127.0.0.1:${dbPort}/test`,
          SQL_POOL_MAX: '10',
          PRIVATE_KEY: privateKey.export({ type: 'pkcs8', format: 'pem' }),
          ACCESS_TOKEN_AUDIENCE: 'mahayagam-staff',
          ACCESS_TOKEN_ISSUER: 'mahayagam-booking-service',
          ACCESS_TOKEN_EXPIRATION_TIME: '3600',
          SITE_URL: 'https://site.test',
          DISABLE_RATE_LIMIT: 'true',
          API_DOCS_ENABLED: 'false'
        }
      }
    ).status ?? 1;
} finally {
  await database.stop();
  rmSync(directory, { recursive: true, force: true });
}
process.exit(status);
