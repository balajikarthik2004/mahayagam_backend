import { literal, Op } from 'sequelize';
import { reportError } from 'node-server-engine';
import { Booking, Payment, WhatsAppMessage } from 'db';
import { whatsappConfig } from 'notifications';
import { refreshPayment } from './reconcilePayment';
import { sendPass } from './sendPass';

/**
 * The safety net behind Razorpay's webhook and MSG91.
 *
 * On a phone, a UPI payment is made in GPay or PhonePe and many people never
 * come back to the page. The webhook normally confirms them; if it is late or
 * lost, this asks Razorpay instead. It also sends again the passes MSG91 did not
 * take. It uses the same steps as everything else, so nothing happens twice.
 */

const MINUTE = 60 * 1000;
export const RECENT = 30 * MINUTE;
/** Past this an unpaid order is abandoned, and an unsent pass is left to staff. */
export const OLDEST = 24 * 60 * MINUTE;
/** So a backlog never trips Razorpay's rate limit. */
export const SWEEP_LIMIT = 50;
export const MAX_ATTEMPTS = 3;
export const RETRY_AFTER = 5 * MINUTE;

/** Runs `work` for each row; one failing never stops the rest. */
async function each<T>(
  rows: T[],
  work: (row: T) => Promise<unknown>
): Promise<void> {
  for (const row of rows) {
    try {
      await work(row);
    } catch (error) {
      reportError(error);
    }
  }
}

/** Asks Razorpay about the bookings still waiting for their payment. */
export async function sweepPayments(includeOlder = false): Promise<void> {
  const since = new Date(Date.now() - (includeOlder ? OLDEST : RECENT));
  const waiting = await Booking.findAll({
    where: { status: 'pending', createdAt: { [Op.gte]: since } },
    include: [{ model: Payment, required: true, where: { status: 'created' } }],
    order: [['createdAt', 'DESC']],
    limit: SWEEP_LIMIT
  });
  await each(waiting, (booking) => refreshPayment(booking));
}

/** Sends the passes of confirmed bookings that have not gone out. */
export async function sweepPasses(): Promise<void> {
  if (!whatsappConfig()) return;
  const now = Date.now();
  const unsent = await Booking.findAll({
    where: {
      status: 'confirmed',
      confirmedAt: {
        [Op.gte]: new Date(now - OLDEST),
        // A minute's grace: the first attempt is made as the payment lands.
        [Op.lte]: new Date(now - MINUTE)
      },
      [Op.and]: [
        literal(
          `NOT EXISTS (SELECT 1 FROM "WhatsAppMessages" m WHERE m."bookingId" = "Booking"."id" AND m."status" = 'sent')`
        ),
        // Given up on: left out, or they would fill the batch for good.
        literal(
          `(SELECT COUNT(*) FROM "WhatsAppMessages" m WHERE m."bookingId" = "Booking"."id") < ${MAX_ATTEMPTS}`
        )
      ]
    },
    include: [WhatsAppMessage],
    order: [['confirmedAt', 'ASC']],
    limit: SWEEP_LIMIT
  });
  await each(unsent, async (booking) => {
    const attempts = booking.messages ?? [];
    const last = Math.max(
      0,
      ...attempts.map((message) => new Date(message.createdAt).getTime())
    );
    if (now - last < RETRY_AFTER) return;
    await sendPass(booking.id);
  });
}

/** SWEEP_ENABLED=true|false, or else only in production. */
export function sweepEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  const flag = env.SWEEP_ENABLED?.trim().toLowerCase();
  return flag ? flag === 'true' : env.NODE_ENV === 'production';
}

/** Starts the sweep every minute; older bookings are looked at every tenth time. */
export function startSweep(env: NodeJS.ProcessEnv = process.env): boolean {
  if (!sweepEnabled(env)) return false;
  let tick = 0;
  let running = false;
  const timer = setInterval(() => {
    if (running) return;
    running = true;
    const includeOlder = tick % 10 === 0;
    tick += 1;
    sweepPayments(includeOlder)
      .then(sweepPasses)
      .catch((error: unknown) => reportError(error))
      .finally(() => {
        running = false;
      });
  }, MINUTE);
  timer.unref();
  return true;
}
