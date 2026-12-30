import { Endpoint, EndpointAuthType, EndpointMethod } from 'node-server-engine';
import { staffAccess } from 'app/staffAccess';
import {
  createSponsorHandler,
  listSponsorsHandler,
  updateSponsorHandler
} from './sponsor.handler';
import {
  createSponsorValidator,
  listSponsorsValidator,
  updateSponsorValidator
} from './sponsor.validator';

export const createSponsorEndpoint = new Endpoint({
  path: '/public/sponsors',
  method: EndpointMethod.POST,
  handler: createSponsorHandler,
  authType: EndpointAuthType.NONE,
  publicReason: 'Brands ask for the sponsor details without an account',
  validator: createSponsorValidator
});

export const listSponsorsEndpoint = new Endpoint({
  path: '/sponsors',
  method: EndpointMethod.GET,
  handler: listSponsorsHandler,
  authType: EndpointAuthType.JWT,
  validator: listSponsorsValidator,
  middleware: [staffAccess('admin')]
});

export const updateSponsorEndpoint = new Endpoint({
  path: '/sponsors/:id',
  method: EndpointMethod.PUT,
  handler: updateSponsorHandler,
  authType: EndpointAuthType.JWT,
  validator: updateSponsorValidator,
  middleware: [staffAccess('admin')]
});
