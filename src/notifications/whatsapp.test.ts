import { expect } from 'chai';
import { whatsappConfig } from './whatsapp';

const settings = (changes: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv => ({
  MSG91_AUTH_KEY: 'key',
  MSG91_WHATSAPP_NUMBER: '+91 90000 00000',
  MSG91_PASS_TEMPLATE: 'mahayagam_pass',
  PUBLIC_SERVICE_URL: 'https://api.example.org/',
  ...changes
});

describe('The WhatsApp settings', () => {
  it('are read when all are there', () => {
    const config = whatsappConfig(settings());
    expect(config?.sender).to.equal('919000000000');
    expect(config?.publicServiceUrl).to.equal('https://api.example.org');
  });

  it('count as missing when MSG91 cannot reach the pass picture', () => {
    for (const url of ['', 'http://localhost:8080', 'http://api.example.org']) {
      expect(whatsappConfig(settings({ PUBLIC_SERVICE_URL: url }))).to.equal(
        null
      );
    }
  });

  it('count as missing without a key, a number or a template', () => {
    for (const name of [
      'MSG91_AUTH_KEY',
      'MSG91_WHATSAPP_NUMBER',
      'MSG91_PASS_TEMPLATE'
    ]) {
      expect(whatsappConfig(settings({ [name]: '' }))).to.equal(null);
    }
  });
});
