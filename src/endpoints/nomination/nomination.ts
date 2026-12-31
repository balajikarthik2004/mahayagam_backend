import { Endpoint, EndpointAuthType, EndpointMethod } from 'node-server-engine';
import { staffAccess } from 'app/staffAccess';
import {
  createNominationHandler,
  listNominationsHandler,
  updateNominationHandler
} from './nomination.handler';
import {
  createNominationValidator,
  listNominationsValidator,
  updateNominationValidator
} from './nomination.validator';

export const createNominationEndpoint = new Endpoint({
  path: '/public/nominations',
  method: EndpointMethod.POST,
  handler: createNominationHandler,
  authType: EndpointAuthType.NONE,
  publicReason: 'Visitors nominate creators for the awards without an account',
  validator: createNominationValidator
});

export const listNominationsEndpoint = new Endpoint({
  path: '/nominations',
  method: EndpointMethod.GET,
  handler: listNominationsHandler,
  authType: EndpointAuthType.JWT,
  validator: listNominationsValidator,
  middleware: [staffAccess('admin')]
});

export const updateNominationEndpoint = new Endpoint({
  path: '/nominations/:id',
  method: EndpointMethod.PUT,
  handler: updateNominationHandler,
  authType: EndpointAuthType.JWT,
  validator: updateNominationValidator,
  middleware: [staffAccess('admin')]
});
