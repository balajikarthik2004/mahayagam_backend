import { cast, col, fn, Op, where } from 'sequelize';
import {
  reportError,
  type EndpointAuthType,
  type EndpointHandler
} from 'node-server-engine';
import { loadBooking, refreshPayment } from 'actions';
import { PASSES } from 'catalogue';
import { Audit, Booking, withTransaction } from 'db';
import { HttpError, pathParam, sendFailure } from 'utils';

type StaffHandler = EndpointHandler<EndpointAuthType.JWT>;

const NOT_FOUND = 'No booking has this code. It is not a pass for this event.';
const FAILED = 'Could not check this pass. Please scan again.';
const LOOKUP_LIMIT = 5;

/** What the gate sees: enough to let the right group in, no phone or payment. */
const gateView = (booking: Booking) => ({
  reference: booking.reference,
  pass: booking.pass,
  passName: booking.passName,
  name: booking.name,
  status: booking.status,
  quantity: booking.quantity,
  checkedIn: booking.checkedIn,
  remaining: booking.quantity - booking.checkedIn,
  lastCheckedInAt: booking.lastCheckedInAt
});

/**
 * Lets people in on a pass. `people` is how many of the group are here; left
 * out, it is everyone who has not come in yet.
 *
 * 200 `admitted`, or 409 with the reason: `not-confirmed`, `already-used`, or
 * `too-many`. The row is locked while it changes, so a pass and a screenshot of
 * it scanned together never let in more people than were paid for.
 */
export const checkInHandler: StaffHandler = async (req, res) => {
  try {
    const reference = pathParam(req.params.reference);
    const asked = (req.body as { people?: number } | undefined)?.people;
    const found = await loadBooking(reference);
    if (!found) {
      res.status(404).json({ result: 'not-found', message: NOT_FOUND });
      return;
    }
    // Paid, but the news never reached us: do not turn them away.
    if (found.status === 'pending') {
      await refreshPayment(found).catch((error: unknown) => reportError(error));
    }

    const outcome = await withTransaction(async (transaction) => {
      const booking = await Booking.findByPk(found.id, {
        transaction,
        lock: transaction.LOCK.UPDATE,
        rejectOnEmpty: true
      });
      const remaining = booking.quantity - booking.checkedIn;
      const people = asked ?? remaining;

      let refusal: { result: string; message: string } | undefined;
      if (booking.status !== 'confirmed') {
        refusal = {
          result: 'not-confirmed',
          message:
            booking.status === 'cancelled'
              ? 'This booking was cancelled.'
              : 'This booking has not been paid for.'
        };
      } else if (remaining === 0) {
        refusal = {
          result: 'already-used',
          message: 'Everyone on this pass has already come in.'
        };
      } else if (people > remaining) {
        refusal = {
          result: 'too-many',
          message: `Only ${remaining} more can come in on this pass.`
        };
      }

      if (!refusal) {
        await booking.update(
          {
            checkedIn: booking.checkedIn + people,
            lastCheckedInAt: new Date()
          },
          { transaction }
        );
      }
      await Audit.create(
        {
          entityType: 'Booking',
          entityId: booking.id,
          action: refusal ? 'CHECK_IN_REFUSED' : 'CHECK_IN',
          newData: refusal
            ? { reason: refusal.result, people }
            : { people, checkedIn: booking.checkedIn },
          performedBy: req.user?.id
        },
        { transaction }
      );
      return { booking, people, refusal };
    });

    if (outcome.refusal) {
      res
        .status(409)
        .json({ ...outcome.refusal, booking: gateView(outcome.booking) });
      return;
    }
    res.status(200).json({
      result: 'admitted',
      people: outcome.people,
      booking: gateView(outcome.booking)
    });
  } catch (error) {
    sendFailure(res, error, FAILED);
  }
};

/** Takes back a scan made by mistake. Admins only, so the gate cannot reuse a pass. */
export const undoCheckInHandler: StaffHandler = async (req, res) => {
  try {
    const reference = pathParam(req.params.reference);
    const booking = await withTransaction(async (transaction) => {
      const row = await Booking.findOne({
        where: { reference },
        transaction,
        lock: transaction.LOCK.UPDATE
      });
      if (!row) throw new HttpError(404, NOT_FOUND);
      if (row.checkedIn === 0) {
        throw new HttpError(409, 'Nobody has come in on this pass.');
      }
      const previous = row.checkedIn;
      await row.update(
        { checkedIn: 0, lastCheckedInAt: null },
        { transaction }
      );
      await Audit.create(
        {
          entityType: 'Booking',
          entityId: row.id,
          action: 'CHECK_IN_UNDONE',
          previousData: { checkedIn: previous },
          newData: { checkedIn: 0 },
          performedBy: req.user?.id
        },
        { transaction }
      );
      return row;
    });
    res.status(200).json({ booking: gateView(booking) });
  } catch (error) {
    sendFailure(res, error, FAILED);
  }
};

/** Finds a booking by the start of its reference, for a QR that will not scan. */
export const lookupHandler: StaffHandler = async (req, res) => {
  try {
    // Only hex digits and dashes get past the validator: no LIKE wildcards.
    const code = String(req.query.code).toLowerCase();
    const found = await Booking.findAll({
      where: where(cast(col('reference'), 'TEXT'), {
        [Op.like]: `${code}%`
      }),
      order: [['createdAt', 'DESC']],
      limit: LOOKUP_LIMIT
    });
    res.status(200).json({ bookings: found.map(gateView) });
  } catch (error) {
    sendFailure(res, error, FAILED);
  }
};

/** How many of the people who booked have come in, for each pass. */
export const summaryHandler: StaffHandler = async (_req, res) => {
  try {
    const rows = (await Booking.findAll({
      attributes: [
        'pass',
        [fn('SUM', col('quantity')), 'people'],
        [fn('SUM', col('checkedIn')), 'checkedIn']
      ],
      where: { status: 'confirmed' },
      group: ['pass'],
      raw: true
    })) as unknown as Array<{
      pass: string;
      people: string;
      checkedIn: string;
    }>;
    const passes = PASSES.map(({ id, name }) => {
      const row = rows.find((item) => item.pass === id);
      return {
        pass: id,
        name,
        people: Number(row?.people ?? 0),
        checkedIn: Number(row?.checkedIn ?? 0)
      };
    });
    const sum = (key: 'people' | 'checkedIn') =>
      passes.reduce((total, row) => total + row[key], 0);
    res.status(200).json({
      people: sum('people'),
      checkedIn: sum('checkedIn'),
      passes
    });
  } catch (error) {
    sendFailure(res, error, FAILED);
  }
};
