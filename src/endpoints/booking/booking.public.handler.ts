import {
  reportError,
  type EndpointAuthType,
  type EndpointHandler
} from 'node-server-engine';
import {
  createBooking,
  loadBooking,
  PAYMENTS_UNAVAILABLE,
  refreshPayment,
  type BookingRequest
} from 'actions';
import { Booking, Payment } from 'db';
import { passPng } from 'notifications';
import { gateway } from 'payments';
import { HttpError, pathParam, sendFailure } from 'utils';
import { publicView } from './booking.view';

export const BOOKING_NOT_FOUND = 'Booking not found';
const PAYMENT_INVALID = 'This payment does not belong to this booking.';

type PublicHandler = EndpointHandler<EndpointAuthType.NONE>;

/** Loads a booking or answers 404. */
async function bookingOr404(reference: string) {
  const booking = await loadBooking(reference);
  if (!booking) throw new HttpError(404, BOOKING_NOT_FOUND);
  return booking;
}

/** Books a pass. The price comes from the catalogue, never from the request. */
export const createBookingHandler: PublicHandler = async (req, res) => {
  try {
    const { requestKey, pass, quantity, name, phone } =
      req.body as BookingRequest;
    const { booking, created } = await createBooking({
      requestKey,
      pass,
      quantity,
      name,
      phone
    });
    res.status(created ? 201 : 200).json(publicView(booking));
  } catch (error) {
    sendFailure(res, error, 'Could not make the booking. Please try again.');
  }
};

/** The visitor's own booking. A waiting payment is checked with Razorpay. */
export const getPublicBookingHandler: PublicHandler = async (req, res) => {
  try {
    const booking = await bookingOr404(pathParam(req.params.reference));
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json(publicView(await refreshPayment(booking)));
  } catch (error) {
    sendFailure(res, error, 'Could not load the booking. Please try again.');
  }
};

/**
 * The callback Razorpay Checkout hands the browser after a payment. The
 * signature proves it came from Razorpay and names the payment; whether the
 * booking is paid still comes from asking Razorpay.
 */
export const verifyPaymentHandler: PublicHandler = async (req, res) => {
  try {
    const booking = await bookingOr404(pathParam(req.params.reference));
    const client = gateway();
    if (!client) throw new HttpError(503, PAYMENTS_UNAVAILABLE);

    const { razorpay_order_id, razorpay_payment_id, razorpay_signature } =
      req.body as Record<string, string>;
    if (booking.payment?.orderId !== razorpay_order_id) {
      throw new HttpError(400, PAYMENT_INVALID);
    }
    if (
      !client.verifyPaymentSignature(
        razorpay_order_id,
        razorpay_payment_id,
        razorpay_signature
      )
    ) {
      throw new HttpError(401, 'The payment could not be verified.');
    }
    res
      .status(200)
      .json(publicView(await refreshPayment(booking, razorpay_payment_id)));
  } catch (error) {
    sendFailure(res, error, 'Could not check the payment. Please try again.');
  }
};

/**
 * Razorpay's webhook, treated only as a hint.
 *
 * It names an order; we then ask Razorpay about that order ourselves. A forged
 * call can do no more than make us look again. Always 200, so Razorpay does not
 * keep retrying; the sweep covers anything that failed here.
 */
export const paymentWebhookHandler: PublicHandler = async (req, res) => {
  try {
    const { payload } = (req.body ?? {}) as {
      payload?: {
        order?: { entity?: { id?: unknown } };
        payment?: { entity?: { order_id?: unknown } };
      };
    };
    const orderId =
      payload?.order?.entity?.id ?? payload?.payment?.entity?.order_id;
    if (typeof orderId === 'string') {
      const payment = await Payment.findOne({ where: { orderId } });
      if (payment) {
        const booking = await Booking.findByPk(payment.bookingId, {
          include: [Payment]
        });
        if (booking) await refreshPayment(booking);
      }
    }
  } catch (error) {
    reportError(error);
  }
  res.status(200).json({ received: true });
};

/**
 * The pass as a picture, with its QR code. MSG91 downloads it for the WhatsApp
 * message and the website shows it. It exists only while the booking is
 * confirmed, and carries no name or phone.
 */
export const getPassImageHandler: PublicHandler = async (req, res) => {
  try {
    const booking = await bookingOr404(pathParam(req.params.reference));
    if (booking.status !== 'confirmed') {
      throw new HttpError(404, BOOKING_NOT_FOUND);
    }
    const png = await passPng(booking);
    res
      .status(200)
      .set({
        'Content-Type': 'image/png',
        'Cache-Control': 'private, max-age=300',
        // The website may be on another domain than this service.
        'Cross-Origin-Resource-Policy': 'cross-origin'
      })
      .send(png);
  } catch (error) {
    sendFailure(res, error, 'Could not draw the pass. Please try again.');
  }
};
