// Must stay first: turns DATABASE_URL into the SQL_* settings the engine reads on import.
import 'db/useDatabaseUrl';
import bcrypt from 'bcryptjs';
import { User, STAFF_ROLES, type StaffRole } from 'db';
import { connectDatabase } from 'db/connect';

/**
 * Creates a staff account, or gives an existing one a new password and role:
 *
 *   STAFF_PASSWORD=... npm run create-staff -- <email> <admin|gate> "<name>"
 *
 * The password comes from the environment so it is not left in the shell history
 * as an argument.
 */
async function main(): Promise<void> {
  const [emailArgument = '', role = '', name = ''] = process.argv.slice(2);
  const email = emailArgument.trim().toLowerCase();
  const password = process.env.STAFF_PASSWORD ?? '';

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('Give an email, a role (admin or gate) and a name.');
  }
  if (!STAFF_ROLES.includes(role as StaffRole)) {
    throw new Error(`The role must be one of: ${STAFF_ROLES.join(', ')}.`);
  }
  if (password.length < 10 || Buffer.byteLength(password) > 72) {
    throw new Error('Set STAFF_PASSWORD to 10 to 72 characters.');
  }

  await connectDatabase();
  const hash = await bcrypt.hash(password, 12);
  const existing = await User.findOne({ where: { email } });
  if (existing) {
    await existing.update({
      password: hash,
      role: role as StaffRole,
      active: true,
      ...(name ? { name } : {})
    });
    console.log(`Updated ${email} (${role}).`);
    return;
  }
  await User.create({ email, role, name: name || email, password: hash });
  console.log(`Created ${email} (${role}).`);
}

main()
  .then(() => process.exit(0))
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
