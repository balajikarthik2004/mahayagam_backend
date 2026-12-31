import { DataTypes, QueryInterface, fn } from 'sequelize';

const stamp = {
  type: DataTypes.DATE,
  allowNull: false,
  defaultValue: fn('now')
};

/** Rules the database holds on its own, whatever the code above it does. */
const CHECKS: Array<[name: string, rule: string]> = [
  ['nominations_entry_type', `"entryType" IN ('self', 'other')`],
  ['nominations_status', `"status" IN ('new', 'shortlisted', 'closed')`],
  [
    'nominations_nominator',
    `("entryType" = 'other') = ("nominatorName" IS NOT NULL)`
  ]
];

export async function up(queryInterface: QueryInterface): Promise<void> {
  await queryInterface.sequelize.transaction(async (transaction) => {
    await queryInterface.createTable(
      'Nominations',
      {
        id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
        entryType: { type: DataTypes.STRING(10), allowNull: false },
        name: { type: DataTypes.STRING(80), allowNull: false },
        handle: { type: DataTypes.STRING(120), allowNull: false },
        category: { type: DataTypes.STRING(60), allowNull: false },
        followers: { type: DataTypes.STRING(30), allowNull: true },
        city: { type: DataTypes.STRING(80), allowNull: false },
        phone: { type: DataTypes.STRING(10), allowNull: false },
        email: { type: DataTypes.STRING(254), allowNull: true },
        link: { type: DataTypes.STRING(500), allowNull: true },
        nominatorName: { type: DataTypes.STRING(80), allowNull: true },
        status: {
          type: DataTypes.STRING(12),
          allowNull: false,
          defaultValue: 'new'
        },
        createdAt: stamp,
        updatedAt: stamp
      },
      { transaction }
    );
    // One entry per creator, category and sender: pressing the button twice is one.
    await queryInterface.addIndex(
      'Nominations',
      ['category', 'handle', 'phone'],
      { name: 'nominations_once', unique: true, transaction }
    );
    for (const [name, rule] of CHECKS) {
      await queryInterface.sequelize.query(
        `ALTER TABLE "Nominations" ADD CONSTRAINT "${name}" CHECK (${rule})`,
        { transaction }
      );
    }
  });
}

export async function down(queryInterface: QueryInterface): Promise<void> {
  await queryInterface.dropTable('Nominations');
}
