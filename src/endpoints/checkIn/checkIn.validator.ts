import type { Schema } from 'express-validator';
import { singleValues } from 'utils/singleValues';
import { MAX_PER_BOOKING } from 'catalogue';
import { referenceParam } from '../booking/booking.validator';

export const checkInValidator: Schema = singleValues({
  reference: referenceParam,
  people: {
    in: 'body',
    optional: true,
    isInt: {
      options: { min: 1, max: MAX_PER_BOOKING },
      errorMessage: `People must be 1 to ${MAX_PER_BOOKING}`
    },
    toInt: true
  }
});

export const lookupValidator: Schema = singleValues({
  code: {
    in: 'query',
    isString: { errorMessage: 'Enter one code', bail: true },
    matches: {
      options: /^[0-9a-f-]{6,36}$/i,
      errorMessage: 'Enter at least the first 6 characters of the reference'
    }
  }
});
