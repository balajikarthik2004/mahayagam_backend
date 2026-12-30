import type { Booking } from 'db';
import { gateway } from 'payments';

/**
 * The booking as the visitor's browser may see it. No name or phone: whoever has
 * the reference sees the pass, never who booked it. `order` is there only while
 * there is something to pay, with the publishable key and never the secret.
 */
export function publicView(booking: Booking): Record<string, unknown> {
  const key = booking.status === 'pending' ? gateway()?.keyId : undefined;
  return {
    reference: booking.reference,
    pass: booking.pass,
    passName: booking.passName,
    quantity: booking.quantity,
    total: booking.total,
    status: booking.status,
    ...(key && booking.payment
      ? { order: { id: booking.payment.orderId, key } }
      : {})
  };
}

/** The booking as the event office sees it. */
export function staffView(booking: Booking): Record<string, unknown> {
  const { payment, messages } = booking;
  return {
    reference: booking.reference,
    pass: booking.pass,
    passName: booking.passName,
    unitPrice: booking.unitPrice,
    quantity: booking.quantity,
    total: booking.total,
    status: booking.status,
    name: booking.name,
    phone: booking.phone,
    checkedIn: booking.checkedIn,
    lastCheckedInAt: booking.lastCheckedInAt,
    confirmedAt: booking.confirmedAt,
    createdAt: booking.createdAt,
    payment: payment
      ? {
          orderId: payment.orderId,
          paymentId: payment.paymentId,
          amount: payment.amount,
          status: payment.status,
          paidAt: payment.paidAt
        }
      : null,
    ...(messages
      ? {
          messages: messages.map((message) => ({
            status: message.status,
            requestId: message.requestId,
            error: message.error,
            sentBy: message.sentBy,
            createdAt: message.createdAt
          }))
        }
      : {})
  };
}
