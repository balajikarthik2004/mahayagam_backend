import { DataTypes, QueryInterface, Transaction, fn } from 'sequelize';

const id = {
  type: DataTypes.INTEGER,
  autoIncrement: true,
  primaryKey: true
};
const stamp = {
  type: DataTypes.DATE,
  allowNull: false,
  defaultValue: fn('now')
};
const reference = (table: string, onDelete: string, allowNull = false) => ({
  type: DataTypes.INTEGER,
  allowNull,
  references: { model: table, key: 'id' },
  onDelete
});

/** Rules the database holds on its own, whatever the code above it does. */
const CHECKS: Array<[table: string, name: string, rule: string]> = [
  ['Users', 'users_role', `"role" IN ('admin', 'gate')`],
  [
    'Bookings',
    'bookings_status',
    `"status" IN ('pending', 'confirmed', 'cancelled')`
  ],
  ['Bookings', 'bookings_quantity', `"quantity" > 0`],
  [
    'Bookings',
    'bookings_total',
    `"unitPrice" > 0 AND "total" = "unitPrice" * "quantity"`
  ],
  [
    'Bookings',
    'bookings_checked_in',
    `"checkedIn" >= 0 AND "checkedIn" <= "quantity"`
  ],
  ['Payments', 'payments_status', `"status" IN ('created', 'paid')`],
  ['Payments', 'payments_amount', `"amount" > 0`],
  [
    'WhatsAppMessages',
    'whatsapp_messages_status',
    `"status" IN ('sending', 'sent', 'failed')`
  ],
  [
    'SponsorEnquiries',
    'sponsor_enquiries_status',
    `"status" IN ('new', 'contacted', 'closed')`
  ]
];

async function createAll(
  queryInterface: QueryInterface,
  transaction: Transaction
): Promise<void> {
  const options = { transaction };

  await queryInterface.createTable(
    'Users',
    {
      id,
      name: { type: DataTypes.STRING(100), allowNull: false },
      email: { type: DataTypes.STRING(254), allowNull: false, unique: true },
      password: { type: DataTypes.STRING(100), allowNull: false },
      role: { type: DataTypes.STRING(10), allowNull: false },
      active: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: true
      },
      lastLogin: { type: DataTypes.DATE, allowNull: true },
      createdAt: stamp,
      updatedAt: stamp
    },
    options
  );

  await queryInterface.createTable(
    'Bookings',
    {
      id,
      reference: { type: DataTypes.UUID, allowNull: false, unique: true },
      requestKey: { type: DataTypes.UUID, allowNull: false, unique: true },
      digest: { type: DataTypes.STRING(64), allowNull: false },
      pass: { type: DataTypes.STRING(20), allowNull: false },
      passName: { type: DataTypes.STRING(60), allowNull: false },
      unitPrice: { type: DataTypes.INTEGER, allowNull: false },
      quantity: { type: DataTypes.INTEGER, allowNull: false },
      total: { type: DataTypes.INTEGER, allowNull: false },
      status: {
        type: DataTypes.STRING(10),
        allowNull: false,
        defaultValue: 'pending'
      },
      name: { type: DataTypes.STRING(80), allowNull: false },
      phone: { type: DataTypes.STRING(10), allowNull: false },
      confirmedAt: { type: DataTypes.DATE, allowNull: true },
      checkedIn: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 0
      },
      lastCheckedInAt: { type: DataTypes.DATE, allowNull: true },
      createdAt: stamp,
      updatedAt: stamp
    },
    options
  );

  await queryInterface.createTable(
    'Payments',
    {
      id,
      bookingId: { ...reference('Bookings', 'RESTRICT'), unique: true },
      orderId: { type: DataTypes.STRING(60), allowNull: false, unique: true },
      paymentId: { type: DataTypes.STRING(60), allowNull: true },
      amount: { type: DataTypes.INTEGER, allowNull: false },
      status: {
        type: DataTypes.STRING(10),
        allowNull: false,
        defaultValue: 'created'
      },
      paidAt: { type: DataTypes.DATE, allowNull: true },
      createdAt: stamp,
      updatedAt: stamp
    },
    options
  );

  await queryInterface.createTable(
    'WhatsAppMessages',
    {
      id,
      bookingId: reference('Bookings', 'RESTRICT'),
      template: { type: DataTypes.STRING(120), allowNull: false },
      status: {
        type: DataTypes.STRING(10),
        allowNull: false,
        defaultValue: 'sending'
      },
      requestId: { type: DataTypes.STRING(120), allowNull: true },
      error: { type: DataTypes.STRING(400), allowNull: true },
      sentBy: reference('Users', 'SET NULL', true),
      createdAt: stamp,
      updatedAt: stamp
    },
    options
  );

  await queryInterface.createTable(
    'SponsorEnquiries',
    {
      id,
      tier: { type: DataTypes.STRING(40), allowNull: false },
      brand: { type: DataTypes.STRING(120), allowNull: false },
      email: { type: DataTypes.STRING(254), allowNull: false },
      status: {
        type: DataTypes.STRING(10),
        allowNull: false,
        defaultValue: 'new'
      },
      createdAt: stamp,
      updatedAt: stamp
    },
    options
  );

  await queryInterface.createTable(
    'Audits',
    {
      id,
      entityType: { type: DataTypes.STRING(40), allowNull: false },
      entityId: { type: DataTypes.INTEGER, allowNull: false },
      action: { type: DataTypes.STRING(40), allowNull: false },
      previousData: { type: DataTypes.JSONB, allowNull: true },
      newData: { type: DataTypes.JSONB, allowNull: true },
      performedBy: reference('Users', 'SET NULL', true),
      createdAt: stamp
    },
    options
  );

  // The staff list (newest first, by status), search by phone, and the sweep.
  const indexes: Array<[table: string, name: string, fields: string[]]> = [
    ['Bookings', 'bookings_status_created', ['status', 'createdAt']],
    ['Bookings', 'bookings_phone', ['phone']],
    ['WhatsAppMessages', 'whatsapp_messages_booking', ['bookingId']],
    ['Audits', 'audits_entity', ['entityType', 'entityId']]
  ];
  for (const [table, name, fields] of indexes) {
    await queryInterface.addIndex(table, fields, { name, transaction });
  }

  // One enquiry per brand, tier and address: pressing the button twice is one.
  await queryInterface.addIndex(
    'SponsorEnquiries',
    ['tier', 'brand', 'email'],
    { name: 'sponsor_enquiries_once', unique: true, transaction }
  );

  for (const [table, name, rule] of CHECKS) {
    await queryInterface.sequelize.query(
      `ALTER TABLE "${table}" ADD CONSTRAINT "${name}" CHECK (${rule})`,
      options
    );
  }
}

export async function up(queryInterface: QueryInterface): Promise<void> {
  await queryInterface.sequelize.transaction((transaction) =>
    createAll(queryInterface, transaction)
  );
}

export async function down(queryInterface: QueryInterface): Promise<void> {
  await queryInterface.sequelize.transaction(async (transaction) => {
    for (const table of [
      'Audits',
      'SponsorEnquiries',
      'WhatsAppMessages',
      'Payments',
      'Bookings',
      'Users'
    ]) {
      await queryInterface.dropTable(table, { transaction });
    }
  });
}
