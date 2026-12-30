import type { ParamSchema, Schema } from 'express-validator';
import { singleValues } from 'utils/singleValues';
import { MAX_NAME, MAX_PER_BOOKING, PASS_IDS } from 'catalogue';
import { BOOKING_STATUSES } from 'db/statuses';
import { indianMobile } from 'utils/indianMobile';

export const MAX_PAGE_SIZE = 100;

export const referenceParam: ParamSchema = {
  in: 'params',
  isUUID: { errorMessage: 'This is not a booking reference' }
};

export const referenceValidator: Schema = singleValues({
  reference: referenceParam
});

export const createBookingValidator: Schema = singleValues({
  requestKey: {
    in: 'body',
    isUUID: { errorMessage: 'A booking request key (UUID) is required' }
  },
  pass: {
    in: 'body',
    isIn: {
      options: [[...PASS_IDS]],
      errorMessage: `Pass must be one of: ${PASS_IDS.join(', ')}`
    }
  },
  quantity: {
    in: 'body',
    isInt: {
      options: { min: 1, max: MAX_PER_BOOKING },
      errorMessage: `Choose 1 to ${MAX_PER_BOOKING} passes`
    },
    toInt: true
  },
  name: {
    in: 'body',
    isString: { errorMessage: 'Enter your name', bail: true },
    // One line: WhatsApp refuses a template value with a line break or tab.
    customSanitizer: {
      options: (value: string) => value.replace(/[\s\p{Cc}]+/gu, ' ').trim()
    },
    isLength: {
      options: { min: 1, max: MAX_NAME },
      errorMessage: `Enter your name, up to ${MAX_NAME} letters`
    }
  },
  phone: {
    in: 'body',
    customSanitizer: { options: (value: unknown) => indianMobile(value) ?? '' },
    isLength: {
      options: { min: 10, max: 10 },
      errorMessage: 'Enter a valid 10-digit WhatsApp number'
    }
  }
});

/** What Razorpay Checkout hands the browser. The handler checks the signature. */
export const verifyPaymentValidator: Schema = singleValues({
  reference: referenceParam,
  razorpay_order_id: {
    in: 'body',
    matches: {
      options: /^order_[A-Za-z0-9]{1,50}$/,
      errorMessage: 'Order id is not valid'
    }
  },
  razorpay_payment_id: {
    in: 'body',
    matches: {
      options: /^pay_[A-Za-z0-9]{1,50}$/,
      errorMessage: 'Payment id is not valid'
    }
  },
  razorpay_signature: {
    in: 'body',
    matches: {
      options: /^[a-f0-9]{64}$/i,
      errorMessage: 'Payment signature is not valid'
    }
  }
});

const page: ParamSchema = {
  in: 'query',
  optional: true,
  isInt: {
    options: { min: 1, max: 100_000 },
    errorMessage: 'Page must be 1 or more'
  },
  toInt: true
};
const pageSize: ParamSchema = {
  in: 'query',
  optional: true,
  isInt: {
    options: { min: 1, max: MAX_PAGE_SIZE },
    errorMessage: `Page size must be 1 to ${MAX_PAGE_SIZE}`
  },
  toInt: true
};
export const paging: Schema = { page, pageSize };

export const listBookingsValidator: Schema = singleValues({
  ...paging,
  status: {
    in: 'query',
    optional: true,
    isIn: {
      options: [[...BOOKING_STATUSES]],
      errorMessage: `Status must be one of: ${BOOKING_STATUSES.join(', ')}`
    }
  },
  pass: {
    in: 'query',
    optional: true,
    isIn: {
      options: [[...PASS_IDS]],
      errorMessage: `Pass must be one of: ${PASS_IDS.join(', ')}`
    }
  },
  /** Part of a name, or the start of a phone number. */
  search: {
    in: 'query',
    optional: true,
    isString: { errorMessage: 'Search must be text', bail: true },
    trim: true,
    isLength: {
      options: { min: 2, max: 80 },
      errorMessage: 'Search for 2 to 80 letters'
    }
  }
});

export const updateStatusValidator: Schema = singleValues({
  reference: referenceParam,
  status: {
    in: 'body',
    isIn: {
      options: [['confirmed', 'cancelled']],
      errorMessage: 'Status must be confirmed or cancelled'
    }
  }
});
