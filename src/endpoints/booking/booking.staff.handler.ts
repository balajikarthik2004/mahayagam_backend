import { col, fn, Op, type WhereOptions } from 'sequelize';
import type { EndpointAuthType, EndpointHandler } from 'node-server-engine';
import { loadBooking, queuePass, refreshPayment, sendPass } from 'actions';
import {
  Audit,
  Booking,
  BOOKING_STATUSES,
  Payment,
  WhatsAppMessage,
  withTransaction,
  type BookingStatus
} from 'db';
import { HttpError, pathParam, sendFailure } from 'utils';
import { BOOKING_NOT_FOUND } from './booking.public.handler';
import { staffView } from './booking.view';

type StaffHandler = EndpointHandler<EndpointAuthType.JWT>;

const DEFAULT_PAGE_SIZE = 25;

/** `%`, `_` and `\` are ordinary letters in a search. */
const escapeLike = (text: string): string => text.replace(/[\\%_]/g, '\\$&');

/** Bookings, people and paise for each status, over everything a filter matches. */
async function totalsByStatus(where: WhereOptions) {
  const rows = (await Booking.findAll({
    attributes: [
      'status',
      [fn('COUNT', col('id')), 'bookings'],
      [fn('SUM', col('quantity')), 'people'],
      [fn('SUM', col('total')), 'amount']
    ],
    where,
    group: ['status'],
    raw: true
  })) as unknown as Array<
    Record<'bookings' | 'people' | 'amount', string> & { status: BookingStatus }
  >;
  return Object.fromEntries(
    BOOKING_STATUSES.map((status) => {
      const row = rows.find((item) => item.status === status);
      return [
        status,
        {
          bookings: Number(row?.bookings ?? 0),
          people: Number(row?.people ?? 0),
          amount: Number(row?.amount ?? 0)
        }
      ];
    })
  );
}

/** Lists bookings, newest first, with totals for the filter. */
export const listBookingsHandler: StaffHandler = async (req, res) => {
  try {
    const {
      status,
      pass,
      search,
      page = 1,
      pageSize = DEFAULT_PAGE_SIZE
    } = req.query as unknown as {
      status?: BookingStatus;
      pass?: string;
      search?: string;
      page?: number;
      pageSize?: number;
    };
    const where: WhereOptions = {
      ...(status ? { status } : {}),
      ...(pass ? { pass } : {}),
      ...(search
        ? {
            [Op.or]: [
              { name: { [Op.iLike]: `%${escapeLike(search)}%` } },
              { phone: { [Op.like]: `${escapeLike(search)}%` } }
            ]
          }
        : {})
    };
    const [{ rows, count }, totals] = await Promise.all([
      Booking.findAndCountAll({
        where,
        include: [Payment],
        order: [
          ['createdAt', 'DESC'],
          ['id', 'DESC']
        ],
        limit: pageSize,
        offset: (page - 1) * pageSize
      }),
      totalsByStatus(where)
    ]);
    res.status(200).json({
      bookings: rows.map(staffView),
      page,
      pageSize,
      total: count,
      totals
    });
  } catch (error) {
    sendFailure(res, error, 'Could not load the bookings.');
  }
};

/** One booking in full, with its payment and WhatsApp messages. */
export const getBookingHandler: StaffHandler = async (req, res) => {
  try {
    const booking = await Booking.findOne({
      where: { reference: pathParam(req.params.reference) },
      include: [Payment, WhatsAppMessage],
      order: [[{ model: WhatsAppMessage, as: 'messages' }, 'id', 'DESC']]
    });
    if (!booking) throw new HttpError(404, BOOKING_NOT_FOUND);
    res.status(200).json(staffView(booking));
  } catch (error) {
    sendFailure(res, error, 'Could not load the booking.');
  }
};

/**
 * Confirms a booking paid another way, or cancels one. Cancelling is final.
 * Razorpay is asked first, so a payment on its way is not overlooked.
 */
export const updateStatusHandler: StaffHandler = async (req, res) => {
  try {
    const reference = pathParam(req.params.reference);
    const { status } = req.body as { status: 'confirmed' | 'cancelled' };
    const found = await loadBooking(reference);
    if (!found) throw new HttpError(404, BOOKING_NOT_FOUND);
    await refreshPayment(found);

    const changed = await withTransaction(async (transaction) => {
      const booking = await Booking.findByPk(found.id, {
        transaction,
        lock: transaction.LOCK.UPDATE,
        rejectOnEmpty: true
      });
      const previous = booking.status;
      if (previous === status) return false;
      if (previous === 'cancelled') {
        throw new HttpError(409, 'A cancelled booking cannot be changed.');
      }
      if (status === 'cancelled' && booking.checkedIn > 0) {
        throw new HttpError(
          409,
          'People on this booking have already come in.'
        );
      }
      await booking.update(
        {
          status,
          ...(status === 'confirmed' ? { confirmedAt: new Date() } : {})
        },
        { transaction }
      );
      await Audit.create(
        {
          entityType: 'Booking',
          entityId: booking.id,
          action: 'STATUS',
          previousData: { status: previous },
          newData: { status },
          performedBy: req.user?.id
        },
        { transaction }
      );
      return true;
    });
    if (changed && status === 'confirmed') queuePass(found.id);

    res.status(200).json(staffView((await loadBooking(reference)) ?? found));
  } catch (error) {
    sendFailure(res, error, 'Could not update the booking.');
  }
};

/** Sends the WhatsApp pass again, and waits to say whether it went. */
export const resendPassHandler: StaffHandler = async (req, res) => {
  try {
    const booking = await loadBooking(pathParam(req.params.reference));
    if (!booking) throw new HttpError(404, BOOKING_NOT_FOUND);
    switch (await sendPass(booking.id, req.user?.id as number)) {
      case 'sent':
        res.status(200).json({ sent: true });
        return;
      case 'not-configured':
        throw new HttpError(503, 'WhatsApp is not set up on this server.');
      case 'not-confirmed':
        throw new HttpError(
          409,
          'Only a confirmed booking has a pass to send.'
        );
      case 'duplicate':
        throw new HttpError(409, 'This pass is being sent right now.');
      case 'failed':
        throw new HttpError(
          502,
          'WhatsApp did not take the message. Try again.'
        );
    }
  } catch (error) {
    sendFailure(res, error, 'Could not send the pass.');
  }
};
