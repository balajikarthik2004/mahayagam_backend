// A Postgres for development, kept in .postgres/ and separate from any Postgres
// already on this computer. Leave it running and use the DATABASE_URL below.
import { existsSync } from 'node:fs';
import EmbeddedPostgres from 'embedded-postgres';

const port = 5433;
const database = new EmbeddedPostgres({
  databaseDir: '.postgres',
  user: 'mahayagam',
  password: 'mahayagam',
  port,
  persistent: true,
  initdbFlags: ['--encoding=UTF8', '--locale=C'],
  onLog: () => {}
});
const fresh = !existsSync('.postgres/PG_VERSION');
if (fresh) await database.initialise();
await database.start();
if (fresh) await database.createDatabase('mahayagam');
console.log(
  `Postgres is running. DATABASE_URL=postgresql://mahayagam:mahayagam@localhost:${port}/mahayagam\nCtrl+C stops it.`
);
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, async () => {
    await database.stop();
    process.exit(0);
  });
}
