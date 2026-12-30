import { expect } from 'chai';
import { productionConfigProblems } from './productionConfig';

const SAFE = {
  NODE_ENV: 'production',
  CORS_ORIGIN: 'https://mahayagam.example.org',
  SITE_URL: 'https://mahayagam.example.org'
};
const REMOTE = { ...SAFE, SQL_HOST: 'ep-x.aws.neon.tech', PG_SSL: 'true' };

describe('Production configuration', () => {
  it('accepts safe settings, and checks nothing outside production', () => {
    expect(productionConfigProblems(SAFE)).to.deep.equal([]);
    expect(productionConfigProblems(REMOTE)).to.deep.equal([]);
    expect(productionConfigProblems({ NODE_ENV: 'development' })).to.be.empty;
  });

  const unsafe: Array<[name: string, env: NodeJS.ProcessEnv, said: string]> = [
    ['no origin', { ...SAFE, CORS_ORIGIN: ' , ' }, 'CORS_ORIGIN'],
    ['any origin', { ...SAFE, CORS_ORIGIN: 'https://a.in, *' }, 'CORS_ORIGIN'],
    ['no website address', { ...SAFE, SITE_URL: undefined }, 'SITE_URL'],
    ['a plain http website', { ...SAFE, SITE_URL: 'http://a.in' }, 'SITE_URL'],
    ['rate limits off', { ...SAFE, DISABLE_RATE_LIMIT: 'true' }, 'RATE_LIMIT'],
    ['a remote database without TLS', { ...REMOTE, PG_SSL: '' }, 'PG_SSL'],
    [
      'an unchecked database certificate',
      { ...REMOTE, PG_SSL_REJECT_UNAUTHORIZED: 'false' },
      'certificate'
    ]
  ];
  for (const [name, env, said] of unsafe) {
    it(`refuses ${name}`, () => {
      const problems = productionConfigProblems(env);
      expect(problems).to.have.length(1);
      expect(problems[0]).to.contain(said);
    });
  }
});
