import type { Schema } from 'express-validator';
import { singleValues } from 'utils/singleValues';
import { SPONSOR_TIERS } from 'catalogue';
import { SPONSOR_STATUSES } from 'db/statuses';
import { paging } from '../booking/booking.validator';

export const createSponsorValidator: Schema = singleValues({
  tier: {
    in: 'body',
    isIn: {
      options: [[...SPONSOR_TIERS]],
      errorMessage: `Choose one of: ${SPONSOR_TIERS.join(', ')}`
    }
  },
  brand: {
    in: 'body',
    isString: { errorMessage: "Enter your brand's name", bail: true },
    customSanitizer: {
      options: (value: string) => value.replace(/[\s\p{Cc}]+/gu, ' ').trim()
    },
    isLength: {
      options: { min: 1, max: 120 },
      errorMessage: "Enter your brand's name"
    }
  },
  email: {
    in: 'body',
    isString: { errorMessage: 'Enter a valid email', bail: true },
    trim: true,
    toLowerCase: true,
    isEmail: { errorMessage: 'Enter a valid email' },
    isLength: { options: { max: 254 }, errorMessage: 'Enter a valid email' }
  }
});

const status = {
  isIn: {
    options: [[...SPONSOR_STATUSES]] as [string[]],
    errorMessage: `Status must be one of: ${SPONSOR_STATUSES.join(', ')}`
  }
};

export const listSponsorsValidator: Schema = singleValues({
  ...paging,
  status: { in: 'query', optional: true, ...status }
});

export const updateSponsorValidator: Schema = singleValues({
  id: {
    in: 'params',
    isInt: {
      options: { min: 1, max: 2147483647 },
      errorMessage: 'This is not an enquiry'
    },
    toInt: true
  },
  status: { in: 'body', ...status }
});
