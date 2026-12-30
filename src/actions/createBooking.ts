import { createHash, randomUUID } from 'crypto';
import { UniqueConstraintError } from 'sequelize';
import { EVENT, findPass, priceBooking } from 'catalogue';
import { Audit, Booking, Payment, withTransaction } from 'db';
import { gateway, type Gateway } from 'payments';
import { HttpError } from 'utils';
import { loadBooking } from './reconcilePayment';

export const PAYMENTS_UNAVAILABLE =
  'Online payments are not available right now. Please try again later.';
export const BOOKING_DETAILS_CHANGED =
  'These details differ from the original booking. Please start again.';
export const BOOKING_CLOSED = 'Booking is closed. The event is over.';

export interface BookingRequest {
  requestKey: string;
  pass: string;
  quantity: number;
  name: string;
  phone: string;
}

/** Fingerprint of a booking attempt, with the price it was given. */
const digestOf = (request: BookingRequest, total: number): string =>
  createHash('sha256')
    .update(
      JSON.stringify([
        request.pass,
        request.quantity,
        request.name,
        request.phone,
        total
      ])
    )
    .digest('hex');

/**
 * Writes the booking, or finds the one this request key already made.
 *
 * A double click sends two identical requests at once. Postgres lets one insert
 * through and refuses the other only after the first has committed, so the
 * second can always read the winner's row.
 */
async function writeBooking(
  request: BookingRequest,
  digest: string
): Promise<{ booking: Booking; created: boolean }> {
  const where = { requestKey: request.requestKey };
  const existing = await Booking.findOne({ where });
  if (existing) return { booking: existing, created: false };

  const pass = findPass(request.pass);
  if (!pass) throw new HttpError(400, 'This pass is not on sale.');
  try {
    const booking = await withTransaction(async (transaction) => {
      const row = await Booking.create(
        {
          ...priceBooking(pass, request.quantity),
          reference: randomUUID(),
          requestKey: request.requestKey,
          digest,
          pass: pass.id,
          passName: pass.name,
          quantity: request.quantity,
          name: request.name,
          phone: request.phone
        },
        { transaction }
      );
      await Audit.create(
        {
          entityType: 'Booking',
          entityId: row.id,
          action: 'CREATE',
          newData: {
            reference: row.reference,
            pass: row.pass,
            quantity: row.quantity,
            total: row.total
          }
        },
        { transaction }
      );
      return row;
    });
    return { booking, created: true };
  } catch (error) {
    if (!(error instanceof UniqueConstraintError)) throw error;
    const winner = await Booking.findOne({ where });
    if (!winner) throw error;
    return { booking: winner, created: false };
  }
}

/**
 * Makes sure the booking has one Razorpay order.
 *
 * Two requests may each open an order, but only one is stored: `bookingId` is
 * unique, and whoever comes second uses the stored one. The spare order is never
 * shown to anyone and expires unpaid.
 */
async function ensureOrder(
  booking: Booking,
  isRetry: boolean,
  client: Gateway
): Promise<void> {
  if (booking.status !== 'pending') return;
  if (await Payment.count({ where: { bookingId: booking.id } })) return;

  const earlier = isRetry
    ? await client.findOrderByReference(booking.reference)
    : null;
  const order =
    earlier && earlier.amount === booking.total
      ? earlier
      : await client.createOrder(booking.total, booking.reference);
  try {
    await Payment.create({
      bookingId: booking.id,
      orderId: order.id,
      amount: booking.total
    });
  } catch (error) {
    if (!(error instanceof UniqueConstraintError)) throw error;
  }
}

/**
 * Books a pass and opens its payment. Safe to repeat: the same request key gives
 * the same booking, and the same key with other details is refused.
 */
export async function createBooking(
  request: BookingRequest,
  now = new Date()
): Promise<{ booking: Booking; created: boolean }> {
  if (now >= EVENT.endsAt) throw new HttpError(409, BOOKING_CLOSED);
  // Refuse before writing: a booking we cannot charge for is not a booking.
  const client = gateway();
  if (!client) throw new HttpError(503, PAYMENTS_UNAVAILABLE);
  const pass = findPass(request.pass);
  if (!pass) throw new HttpError(400, 'This pass is not on sale.');

  const digest = digestOf(request, priceBooking(pass, request.quantity).total);
  const { booking, created } = await writeBooking(request, digest);
  if (booking.digest !== digest)
    throw new HttpError(409, BOOKING_DETAILS_CHANGED);

  await ensureOrder(booking, !created, client);
  return {
    booking: (await loadBooking(booking.reference)) ?? booking,
    created
  };
}
