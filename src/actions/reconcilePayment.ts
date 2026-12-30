import { reportError } from 'node-server-engine';
import { Audit, Booking, Payment, withTransaction } from 'db';
import { gateway, GatewayError, type RazorpayOrder } from 'payments';
import { queuePass } from './sendPass';

/**
 * Applies what Razorpay says about an order to its booking.
 *
 * The order must be the one we opened, for this booking, for exactly the amount
 * we priced. The rows are locked while they change, so the browser's callback,
 * the webhook and the sweep can land together and the payment is still recorded
 * once, the booking confirmed once and the pass sent once.
 *
 * A cancelled booking is never revived. When money arrives for one, the payment
 * is recorded as paid and the audit says so, for the office to refund.
 */
async function applyOrder(
  booking: Booking,
  order: RazorpayOrder,
  paymentId?: string
): Promise<void> {
  if (
    order.id !== booking.payment?.orderId ||
    order.receipt !== booking.reference ||
    order.amount !== booking.total ||
    order.currency !== 'INR'
  ) {
    throw new GatewayError('Payment order could not be verified.', 502);
  }
  if (order.status !== 'paid' || order.amount_paid !== booking.total) return;

  const confirmed = await withTransaction(async (transaction) => {
    const lock = transaction.LOCK.UPDATE;
    const row = await Booking.findByPk(booking.id, { transaction, lock });
    const payment = await Payment.findOne({
      where: { bookingId: booking.id },
      transaction,
      lock
    });
    if (!row || !payment) return false;
    // The first to arrive may not know the payment id; keep it when it comes.
    if (payment.status === 'paid') {
      if (paymentId && !payment.paymentId) {
        await payment.update({ paymentId }, { transaction });
      }
      return false;
    }

    const now = new Date();
    await payment.update(
      {
        status: 'paid',
        paidAt: now,
        paymentId: paymentId ?? payment.paymentId
      },
      { transaction }
    );
    const previous = row.status;
    if (previous === 'pending') {
      await row.update(
        { status: 'confirmed', confirmedAt: now },
        { transaction }
      );
    }
    await Audit.create(
      {
        entityType: 'Booking',
        entityId: row.id,
        action:
          previous === 'cancelled' ? 'PAID_AFTER_CANCELLATION' : 'PAYMENT',
        previousData: { status: previous },
        newData: {
          status: row.status,
          orderId: order.id,
          paymentId: payment.paymentId,
          amount: payment.amount
        }
      },
      { transaction }
    );
    if (previous === 'cancelled') {
      reportError(
        new Error(
          `Booking ${row.reference} was paid after it was cancelled; refund it in Razorpay`
        )
      );
    }
    return previous === 'pending';
  });

  if (confirmed) queuePass(booking.id);
}

/** A booking with its payment, fresh from the database. */
export const loadBooking = (reference: string): Promise<Booking | null> =>
  Booking.findOne({ where: { reference }, include: [Payment] });

/**
 * Asks Razorpay what a booking's order actually is, and applies the answer.
 *
 * This, and not a browser callback or a webhook body, is what confirms a
 * booking. When Razorpay cannot be reached the booking stays as it is.
 */
export async function refreshPayment(
  booking: Booking,
  paymentId?: string
): Promise<Booking> {
  const { payment } = booking;
  if (!payment || (payment.status === 'paid' && !paymentId)) return booking;
  const client = gateway();
  if (!client) return booking;
  try {
    const order = await client.fetchOrder(payment.orderId);
    // Only the browser's callback names the payment; for the rest, look it up.
    const settledBy =
      paymentId ??
      (order.status === 'paid'
        ? await client.findPaymentId(payment.orderId)
        : null);
    await applyOrder(booking, order, settledBy ?? undefined);
  } catch (error) {
    if (error instanceof GatewayError && error.statusCode === 503)
      return booking;
    throw error;
  }
  return (await loadBooking(booking.reference)) ?? booking;
}
