import { Op } from 'sequelize';
import { reportError } from 'node-server-engine';
import { Booking, WhatsAppMessage, withTransaction } from 'db';
import { deliver, passMessage, whatsappConfig } from 'notifications';

export type SendOutcome =
  | 'sent'
  | 'failed'
  | 'not-configured'
  | 'not-confirmed'
  /** Already sent, or on its way right now. */
  | 'duplicate';

/** A message still marked `sending` after this long was cut off by a restart. */
export const SENDING_TIMEOUT = 2 * 60 * 1000;

/**
 * Takes the right to send, by writing the attempt down first.
 *
 * The booking row is locked while we look, so the payment callback, the webhook
 * and the sweep can all ask at once and exactly one of them sends. Staff may
 * send a pass again after it went out, but not while one is on its way.
 */
async function claim(
  bookingId: number,
  template: string,
  sentBy?: number
): Promise<
  { booking: Booking; message: WhatsAppMessage } | 'not-confirmed' | 'duplicate'
> {
  return withTransaction(async (transaction) => {
    const booking = await Booking.findByPk(bookingId, {
      transaction,
      lock: transaction.LOCK.UPDATE
    });
    if (booking?.status !== 'confirmed') return 'not-confirmed';

    const onItsWay = {
      status: 'sending',
      createdAt: { [Op.gt]: new Date(Date.now() - SENDING_TIMEOUT) }
    };
    const standing = await WhatsAppMessage.count({
      where: {
        bookingId,
        [Op.or]: sentBy ? [onItsWay] : [onItsWay, { status: 'sent' }]
      },
      transaction
    });
    if (standing > 0) return 'duplicate';

    const message = await WhatsAppMessage.create(
      { bookingId, template, sentBy: sentBy ?? null },
      { transaction }
    );
    return { booking, message };
  });
}

/**
 * Sends the pass for a confirmed booking on WhatsApp and records the outcome.
 * `sentBy` is the staff account when someone asked for it by hand.
 */
export async function sendPass(
  bookingId: number,
  sentBy?: number
): Promise<SendOutcome> {
  const config = whatsappConfig();
  if (!config) return 'not-configured';

  const claimed = await claim(bookingId, config.template, sentBy);
  if (typeof claimed === 'string') return claimed;

  const { booking, message } = claimed;
  const result = await deliver(config, passMessage(config, booking));
  await message.update({
    status: result.ok ? 'sent' : 'failed',
    requestId: result.requestId ?? null,
    error: result.error ?? null
  });
  if (!result.ok) {
    reportError(new Error(`WhatsApp pass not sent: ${result.error}`));
    return 'failed';
  }
  return 'sent';
}

const inflight = new Set<Promise<unknown>>();

/**
 * Sends a pass without making anyone wait. The booking is already saved when
 * this is called; if the message fails, the sweep tries it again.
 */
export function queuePass(bookingId: number): void {
  const delivery = sendPass(bookingId)
    .catch((error: unknown) => reportError(error))
    .finally(() => inflight.delete(delivery));
  inflight.add(delivery);
}

/** Resolves once every queued pass has been handled. Used by the tests. */
export async function passesSettled(): Promise<void> {
  await Promise.all([...inflight]);
}
