import { readFileSync } from 'fs';
import { join } from 'path';
import { expect } from 'chai';
import { findPass, PASS_IDS, PASSES, priceBooking, type Pass } from '.';

describe('The catalogue', () => {
  it('is the same file the website shows', () => {
    const read = (path: string) =>
      readFileSync(join(process.cwd(), path), 'utf8');
    expect(read('src/catalogue/passes.json')).to.equal(
      read('../frontend/src/data/passes.json')
    );
  });

  it('prices every pass in whole paise', () => {
    expect(PASSES.map((pass) => pass.id)).to.deep.equal([...PASS_IDS]);
    expect(priceBooking(findPass('rudra') as Pass, 3)).to.deep.equal({
      unitPrice: 250_000,
      total: 750_000
    });
  });
});
