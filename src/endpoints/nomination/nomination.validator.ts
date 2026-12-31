import type { ParamSchema, Schema } from 'express-validator';
import { singleValues } from 'utils/singleValues';
import { indianMobile } from 'utils/indianMobile';
import { AWARD_CATEGORIES, FOLLOWER_RANGES, MAX_NAME } from 'catalogue';
import { NOMINATION_STATUSES, NOMINATION_TYPES } from 'db/statuses';
import { paging } from '../booking/booking.validator';

const blankIsMissing = { options: { values: 'falsy' as const } };

/** One line of text that must be there. */
const line = (max: number, errorMessage: string): ParamSchema => ({
  in: 'body',
  isString: { errorMessage, bail: true },
  customSanitizer: {
    options: (value: string) => value.replace(/[\s\p{Cc}]+/gu, ' ').trim()
  },
  isLength: { options: { min: 1, max }, errorMessage }
});

const category = {
  isIn: {
    options: [[...AWARD_CATEGORIES]] as [string[]],
    errorMessage: 'Choose a category from the list'
  }
};

export const createNominationValidator: Schema = singleValues({
  entryType: {
    in: 'body',
    isIn: {
      options: [[...NOMINATION_TYPES]],
      errorMessage: `Entry type must be one of: ${NOMINATION_TYPES.join(', ')}`
    }
  },
  name: line(MAX_NAME, "Enter the creator's name"),
  handle: line(120, 'Enter an Instagram or Facebook handle'),
  category: { in: 'body', ...category },
  followers: {
    in: 'body',
    optional: blankIsMissing,
    isIn: {
      options: [[...FOLLOWER_RANGES]],
      errorMessage: 'Choose a number of followers from the list'
    }
  },
  city: line(80, 'Enter the city'),
  phone: {
    in: 'body',
    customSanitizer: { options: (value: unknown) => indianMobile(value) ?? '' },
    isLength: {
      options: { min: 10, max: 10 },
      errorMessage: 'Enter a valid 10-digit WhatsApp number'
    }
  },
  email: {
    in: 'body',
    optional: blankIsMissing,
    isString: { errorMessage: 'Enter a valid email', bail: true },
    trim: true,
    toLowerCase: true,
    isEmail: { errorMessage: 'Enter a valid email' },
    isLength: { options: { max: 254 }, errorMessage: 'Enter a valid email' }
  },
  // The office opens this link, so only web addresses are let in.
  link: {
    in: 'body',
    optional: blankIsMissing,
    isString: { errorMessage: 'Enter a valid link', bail: true },
    trim: true,
    isURL: {
      options: { protocols: ['http', 'https'], require_protocol: true },
      errorMessage: 'Enter a valid link'
    },
    isLength: { options: { max: 500 }, errorMessage: 'This link is too long' }
  },
  nominatorName: {
    in: 'body',
    customSanitizer: {
      options: (value: unknown) =>
        typeof value === 'string'
          ? value.replace(/[\s\p{Cc}]+/gu, ' ').trim()
          : ''
    },
    custom: {
      options: (value: string, { req }) =>
        req.body?.entryType !== 'other' ||
        (value.length > 0 && value.length <= MAX_NAME),
      errorMessage: 'Enter your name'
    }
  }
});

const status = {
  isIn: {
    options: [[...NOMINATION_STATUSES]] as [string[]],
    errorMessage: `Status must be one of: ${NOMINATION_STATUSES.join(', ')}`
  }
};

export const listNominationsValidator: Schema = singleValues({
  ...paging,
  status: { in: 'query', optional: true, ...status },
  category: { in: 'query', optional: true, ...category }
});

export const updateNominationValidator: Schema = singleValues({
  id: {
    in: 'params',
    isInt: {
      options: { min: 1, max: 2147483647 },
      errorMessage: 'This is not a nomination'
    },
    toInt: true
  },
  status: { in: 'body', ...status }
});
