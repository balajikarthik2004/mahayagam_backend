import type { Booking } from 'db';

/**
 * WhatsApp passes through MSG91, the same way the Azhagan Murugan Temple service
 * sends its tickets.
 *
 * WhatsApp only lets a business start a conversation with a template that Meta
 * has approved, so the wording lives in MSG91. This module fills the template's
 * numbered slots; their order is the contract between the two
 * (`passVariables` and `docs/WHATSAPP.md`).
 */

const LIVE_API =
  'https://api.msg91.com/api/v5/whatsapp/whatsapp-outbound-message/bulk/';
const TIMEOUT_MS = 10000;

export interface WhatsAppConfig {
  authKey: string;
  /** The WhatsApp number registered in MSG91, digits only with the country code. */
  sender: string;
  template: string;
  language: string;
  namespace?: string;
  /**
   * Whether the approved template has the "View pass" button. MSG91 refuses the
   * whole message when a button value is sent for a template without one.
   */
  button: boolean;
  apiUrl: string;
  /** This service's public address, which MSG91 fetches the picture from. */
  publicServiceUrl: string;
}

const trimUrl = (value: string | undefined): string =>
  (value ?? '').trim().replace(/\/+$/, '');

/** The website, which the QR code and the button open. */
export const siteUrl = (env: NodeJS.ProcessEnv = process.env): string =>
  trimUrl(env.SITE_URL) || 'http://localhost:5173';

/** The page that shows a booking: what the QR code holds. */
export const passUrl = (reference: string): string =>
  `${siteUrl()}/?pass=${reference}`;

/**
 * Reads the WhatsApp settings, or null when messages are not set up.
 *
 * MSG91 downloads the pass picture from PUBLIC_SERVICE_URL, so an address it
 * cannot reach, such as http://localhost, counts as not set up: every message
 * would fail or arrive without its QR code.
 */
export function whatsappConfig(
  env: NodeJS.ProcessEnv = process.env
): WhatsAppConfig | null {
  const authKey = env.MSG91_AUTH_KEY?.trim();
  const sender = env.MSG91_WHATSAPP_NUMBER?.replace(/\D/g, '');
  const template = env.MSG91_PASS_TEMPLATE?.trim();
  const publicServiceUrl = trimUrl(env.PUBLIC_SERVICE_URL);
  if (!authKey || !sender || !template) return null;
  if (!/^https:\/\/[^/]+/.test(publicServiceUrl)) return null;

  const override = env.MSG91_API_URL?.trim();
  if (override && env.NODE_ENV === 'production') {
    throw new Error('MSG91_API_URL cannot be overridden in production');
  }
  return {
    authKey,
    sender,
    template,
    language: env.MSG91_TEMPLATE_LANGUAGE?.trim() || 'en',
    namespace: env.MSG91_TEMPLATE_NAMESPACE?.trim() || undefined,
    button: env.MSG91_PASS_BUTTON?.trim().toLowerCase() === 'true',
    apiUrl: override || LIVE_API,
    publicServiceUrl
  };
}

export const rupees = (paise: number): string =>
  '₹' + (paise / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 });

export const peopleText = (quantity: number): string =>
  `${quantity} ${quantity === 1 ? 'person' : 'people'}`;

/**
 * The template's body slots in order, {{1}} to {{5}}. The date, hours and venue
 * are written into the template itself. Changing this order means submitting the
 * template again in MSG91 at the same time.
 */
export function passVariables(
  booking: Pick<
    Booking,
    'name' | 'passName' | 'quantity' | 'total' | 'reference'
  >
): string[] {
  return [
    booking.name,
    `${booking.passName} pass`,
    peopleText(booking.quantity),
    rupees(booking.total),
    booking.reference
  ];
}

/** The request MSG91's bulk template API expects. */
export function passMessage(
  config: WhatsAppConfig,
  booking: Pick<
    Booking,
    'name' | 'passName' | 'quantity' | 'total' | 'reference' | 'phone'
  >
): Record<string, unknown> {
  const components: Record<string, unknown> = {
    header_1: {
      type: 'image',
      value: `${config.publicServiceUrl}/public/bookings/${booking.reference}/pass.png`
    }
  };
  passVariables(booking).forEach((value, index) => {
    components[`body_${index + 1}`] = { type: 'text', value };
  });
  if (config.button) {
    components.button_1 = {
      subtype: 'url',
      type: 'text',
      value: booking.reference
    };
  }
  return {
    integrated_number: config.sender,
    content_type: 'template',
    payload: {
      messaging_product: 'whatsapp',
      type: 'template',
      template: {
        name: config.template,
        language: { code: config.language, policy: 'deterministic' },
        ...(config.namespace ? { namespace: config.namespace } : {}),
        // Bookings hold ten-digit Indian mobiles only.
        to_and_components: [{ to: [`91${booking.phone}`], components }]
      }
    }
  };
}

export interface DeliveryResult {
  ok: boolean;
  /** MSG91's request id when it accepted the message. */
  requestId?: string;
  error?: string;
}

/** Posts to MSG91 and reads its answer. Never throws. */
export async function deliver(
  config: WhatsAppConfig,
  body: Record<string, unknown>
): Promise<DeliveryResult> {
  try {
    const response = await fetch(config.apiUrl, {
      method: 'POST',
      headers: {
        authkey: config.authKey,
        'Content-Type': 'application/json',
        Accept: 'application/json'
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS)
    });
    const text = await response.text();
    let answer: Record<string, unknown> = {};
    try {
      answer = (JSON.parse(text) as Record<string, unknown> | null) ?? {};
    } catch {
      // Not JSON; the status code decides.
    }
    const failed =
      !response.ok ||
      answer.hasError === true ||
      ['fail', 'error'].includes(String(answer.status ?? '').toLowerCase());
    if (failed) {
      const detail = answer.errors ?? answer.message ?? text;
      const said = typeof detail === 'string' ? detail : JSON.stringify(detail);
      return {
        ok: false,
        error: `MSG91 ${response.status}: ${said}`.slice(0, 400)
      };
    }
    const requestId = answer.request_id ?? answer.requestId;
    return {
      ok: true,
      requestId: typeof requestId === 'string' ? requestId : undefined
    };
  } catch (error) {
    return {
      ok: false,
      error:
        `MSG91 unreachable: ${error instanceof Error ? error.message : 'unknown error'}`.slice(
          0,
          400
        )
    };
  }
}
