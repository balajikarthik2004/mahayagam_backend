import type { Schema } from 'express-validator';

/**
 * Refuses a list where one value is expected.
 *
 * express-validator checks each item of a list on its own, so `quantity: [1, 2]`
 * would pass "a whole number from 1 to 10" and reach the handler as a list.
 */
export function singleValues(schema: Schema): Schema {
  return Object.fromEntries(
    Object.entries(schema).map(([field, rules]) => {
      const { in: location, optional, ...rest } = rules;
      return [
        field,
        {
          in: location,
          ...(optional ? { optional } : {}),
          isArray: {
            negated: true,
            bail: true,
            errorMessage: `Send one value for ${field}`
          },
          ...rest
        }
      ];
    })
  );
}
