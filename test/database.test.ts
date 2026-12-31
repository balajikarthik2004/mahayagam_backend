import { expect } from 'chai';
import { sequelize } from 'node-server-engine';
import { down, up } from 'db/migrations/20261229090000-create-tables';
import * as nominations from 'db/migrations/20261231090000-create-nominations';
import { Booking } from 'db';
import { bookPaid } from './helpers';

/** Every table but the two the engine records migrations in. */
const tables = async (): Promise<string[]> => {
  const [rows] = await sequelize.query(
    `SELECT tablename AS name FROM pg_catalog.pg_tables WHERE schemaname = 'public' AND lower(tablename) NOT IN ('sequelizemeta', 'sequelize_meta') ORDER BY 1`
  );
  return (rows as Array<{ name: string }>).map((row) => row.name);
};

describe('The database', () => {
  it('holds only the tables this service uses', async () => {
    expect(await tables()).to.deep.equal([
      'Audits',
      'Bookings',
      'Nominations',
      'Payments',
      'SponsorEnquiries',
      'Users',
      'WhatsAppMessages'
    ]);
  });

  it('refuses wrong money and too many arrivals by itself', async () => {
    const { reference } = await bookPaid({ quantity: 2 });
    for (const change of [{ total: 1 }, { checkedIn: 3 }, { status: 'free' }]) {
      const failed = await Booking.update(change, {
        where: { reference }
      }).then(
        () => false,
        () => true
      );
      expect(failed, JSON.stringify(change)).to.equal(true);
    }
  });

  it('can be taken down and built again', async () => {
    const queryInterface = sequelize.getQueryInterface();
    await nominations.down(queryInterface);
    await down(queryInterface);
    const left = await tables();
    await up(queryInterface);
    await nominations.up(queryInterface);
    expect(left).to.deep.equal([]);
    expect(await tables()).to.have.length(7);
  });
});
