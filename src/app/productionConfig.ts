import { isRemoteDatabaseHost } from 'db/databaseTls';

/**
 * Settings production must make explicitly, because leaving them out is unsafe
 * or would break bookings quietly. The service refuses to start while any is
 * wrong. Outside production nothing is checked.
 * @returns the problems found; empty when it is safe to serve
 */
export function productionConfigProblems(
  env: NodeJS.ProcessEnv = process.env
): string[] {
  if (env.NODE_ENV !== 'production') return [];
  const problems: string[] = [];

  // The engine allows every origin when CORS_ORIGIN is unset.
  const origins = (env.CORS_ORIGIN ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
  if (origins.length === 0 || origins.includes('*')) {
    problems.push(
      'CORS_ORIGIN must list the website origin, e.g. https://mahayagam.example.org. Unset or "*" lets every website call this service.'
    );
  }

  // The QR code on every pass holds this address.
  if (!/^https:\/\/[^/]+/.test(env.SITE_URL?.trim() ?? '')) {
    problems.push(
      'SITE_URL must be the https:// address of the website: every QR code points to it.'
    );
  }

  if (env.DISABLE_RATE_LIMIT === 'true') {
    problems.push('DISABLE_RATE_LIMIT is only for tests. Remove it.');
  }

  if (isRemoteDatabaseHost(env.SQL_HOST)) {
    if (env.PG_SSL !== 'true') {
      problems.push(
        'SQL_HOST is a remote Postgres but PG_SSL is not "true", so bookings would cross the network unencrypted.'
      );
    } else if (env.PG_SSL_REJECT_UNAUTHORIZED === 'false') {
      problems.push(
        'PG_SSL_REJECT_UNAUTHORIZED=false turns off the database certificate check. Remove it.'
      );
    }
  }
  return problems;
}
