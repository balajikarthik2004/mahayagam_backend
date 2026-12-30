import { Endpoint, EndpointAuthType, EndpointMethod } from 'node-server-engine';
import { accountLoginLimiter } from 'app/security';
import { loginHandler } from './auth.handler';
import { loginValidator } from './auth.validator';

export const loginEndpoint = new Endpoint({
  path: '/auth/login',
  method: EndpointMethod.POST,
  handler: loginHandler,
  authType: EndpointAuthType.NONE,
  publicReason: 'Staff sign in here',
  validator: loginValidator,
  middleware: [accountLoginLimiter()]
});
