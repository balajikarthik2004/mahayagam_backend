import { expect } from 'chai';
import { middleware } from 'node-server-engine';

describe('API docs', () => {
  it('can all be read by the engine', () => {
    expect(() => middleware.swaggerDocs()).to.not.throw();
  });
});
