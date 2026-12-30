import { Endpoint, EndpointAuthType, EndpointMethod } from 'node-server-engine';
import { staffAccess } from 'app/staffAccess';
import { referenceValidator } from '../booking/booking.validator';
import {
  checkInHandler,
  lookupHandler,
  summaryHandler,
  undoCheckInHandler
} from './checkIn.handler';
import { checkInValidator, lookupValidator } from './checkIn.validator';

/*
 * The gate. The QR code on a pass is a link to the booking on the website, so
 * scanning it with an ordinary phone camera only shows the pass. Letting people
 * in always needs a staff sign-in.
 */

export const checkInSummaryEndpoint = new Endpoint({
  path: '/check-in/summary',
  method: EndpointMethod.GET,
  handler: summaryHandler,
  authType: EndpointAuthType.JWT,
  validator: {},
  middleware: [staffAccess('admin', 'gate')]
});

export const checkInLookupEndpoint = new Endpoint({
  path: '/check-in/lookup',
  method: EndpointMethod.GET,
  handler: lookupHandler,
  authType: EndpointAuthType.JWT,
  validator: lookupValidator,
  middleware: [staffAccess('admin', 'gate')]
});

export const checkInEndpoint = new Endpoint({
  path: '/check-in/:reference',
  method: EndpointMethod.POST,
  handler: checkInHandler,
  authType: EndpointAuthType.JWT,
  validator: checkInValidator,
  middleware: [staffAccess('admin', 'gate')]
});

export const undoCheckInEndpoint = new Endpoint({
  path: '/check-in/:reference',
  method: EndpointMethod.DELETE,
  handler: undoCheckInHandler,
  authType: EndpointAuthType.JWT,
  validator: referenceValidator,
  middleware: [staffAccess('admin')]
});
