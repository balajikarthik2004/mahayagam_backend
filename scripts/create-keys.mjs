// Makes the key that signs staff sign-ins: keys/private-key.pem. Never commit it.
import { generateKeyPairSync } from 'node:crypto';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';

const file = 'keys/private-key.pem';
if (existsSync(file)) {
  console.log(`${file} is already there; nothing changed.`);
} else {
  const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  mkdirSync('keys', { recursive: true });
  writeFileSync(file, privateKey.export({ type: 'pkcs8', format: 'pem' }), {
    mode: 0o600
  });
  console.log(`Created ${file}.`);
}
