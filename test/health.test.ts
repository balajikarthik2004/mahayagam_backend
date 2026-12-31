import { expect } from 'chai';
import { call } from './helpers';

describe('Public health checks', () => {
  for (const path of ['/health', '/heartbeat']) {
    it(`responds to GET ${path} without a token`, async () => {
      const { status, body } = await call('GET', path);
      expect(status).to.equal(200);
      expect(body.toString()).to.equal('OK');
    });
  }
});
