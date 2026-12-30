import { ConnectionError, type Options } from 'sequelize';
import { sequelize } from 'node-server-engine';
import { applyDatabaseTls } from './databaseTls';
import * as models from './models';

/** Opens the database connection and registers the models. */
export async function connectDatabase(): Promise<void> {
  // Verified TLS for a hosted Postgres; must be set before the client exists.
  applyDatabaseTls();
  await sequelize.init();
  sequelize.addModels(Object.values(models));

  // The engine retries every failed statement. Inside a transaction Postgres
  // answers the retry with "transaction is aborted", which hides the real error:
  // a double click would see that instead of the unique key it can recover from.
  // Only a connection that could not be opened is worth another try.
  const client = models.User.sequelize as unknown as { options: Options };
  client.options.retry = { max: 3, match: [ConnectionError] };
}
