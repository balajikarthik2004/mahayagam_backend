import { Endpoint, EndpointAuthType, EndpointMethod } from 'node-server-engine';
import { staffAccess } from 'app/staffAccess';
import {
  createBookingHandler,
  getPassImageHandler,
  getPublicBookingHandler,
  paymentWebhookHandler,
  verifyPaymentHandler
} from './booking.public.handler';
import {
  getBookingHandler,
  listBookingsHandler,
  resendPassHandler,
  updateStatusHandler
} from './booking.staff.handler';
import {
  createBookingValidator,
  listBookingsValidator,
  referenceValidator,
  updateStatusValidator,
  verifyPaymentValidator
} from './booking.validator';

/*
 * `/public/*` is for the website. Visitors have no account, so these are open,
 * but rate limited, reached only by an unguessable reference, and never return a
 * name or phone. `/bookings/*` is for the event office, behind a sign-in.
 */

export const createBookingEndpoint = new Endpoint({
  path: '/public/bookings',
  method: EndpointMethod.POST,
  handler: createBookingHandler,
  authType: EndpointAuthType.NONE,
  publicReason: 'Visitors book without an account',
  validator: createBookingValidator
});

export const getPublicBookingEndpoint = new Endpoint({
  path: '/public/bookings/:reference',
  method: EndpointMethod.GET,
  handler: getPublicBookingHandler,
  authType: EndpointAuthType.NONE,
  publicReason: 'Reached by an unguessable reference; no contact details',
  validator: referenceValidator
});

export const getPassImageEndpoint = new Endpoint({
  path: '/public/bookings/:reference/pass.png',
  method: EndpointMethod.GET,
  handler: getPassImageHandler,
  authType: EndpointAuthType.NONE,
  publicReason: 'MSG91 downloads it; no contact details',
  validator: referenceValidator
});

export const verifyPaymentEndpoint = new Endpoint({
  path: '/public/bookings/:reference/verify',
  method: EndpointMethod.POST,
  handler: verifyPaymentHandler,
  authType: EndpointAuthType.NONE,
  publicReason: 'Carries a signature from Razorpay',
  validator: verifyPaymentValidator
});

export const paymentWebhookEndpoint = new Endpoint({
  path: '/public/payments/razorpay/webhook',
  method: EndpointMethod.POST,
  handler: paymentWebhookHandler,
  authType: EndpointAuthType.NONE,
  publicReason: 'Only a hint: the order is read again from Razorpay',
  validator: {}
});

export const listBookingsEndpoint = new Endpoint({
  path: '/bookings',
  method: EndpointMethod.GET,
  handler: listBookingsHandler,
  authType: EndpointAuthType.JWT,
  validator: listBookingsValidator,
  middleware: [staffAccess('admin')]
});

export const getBookingEndpoint = new Endpoint({
  path: '/bookings/:reference',
  method: EndpointMethod.GET,
  handler: getBookingHandler,
  authType: EndpointAuthType.JWT,
  validator: referenceValidator,
  middleware: [staffAccess('admin')]
});

export const updateStatusEndpoint = new Endpoint({
  path: '/bookings/:reference/status',
  method: EndpointMethod.PUT,
  handler: updateStatusHandler,
  authType: EndpointAuthType.JWT,
  validator: updateStatusValidator,
  middleware: [staffAccess('admin')]
});

export const resendPassEndpoint = new Endpoint({
  path: '/bookings/:reference/whatsapp',
  method: EndpointMethod.POST,
  handler: resendPassHandler,
  authType: EndpointAuthType.JWT,
  validator: referenceValidator,
  middleware: [staffAccess('admin')]
});
