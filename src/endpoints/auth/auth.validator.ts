import type { Schema } from 'express-validator';
import { singleValues } from 'utils/singleValues';

export const loginValidator: Schema = singleValues({
  email: {
    in: 'body',
    isString: { errorMessage: 'Enter your email', bail: true },
    trim: true,
    toLowerCase: true,
    isEmail: { errorMessage: 'Enter a valid email' }
  },
  password: {
    in: 'body',
    isString: { errorMessage: 'Enter your password', bail: true },
    // bcrypt reads no more than 72 bytes.
    isLength: {
      options: { min: 1, max: 72 },
      errorMessage: 'Enter your password'
    }
  }
});
