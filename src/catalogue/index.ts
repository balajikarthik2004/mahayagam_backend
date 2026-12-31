import catalogue from './passes.json';

/**
 * What is sold, and for how much.
 *
 * `passes.json` is a byte-identical copy of the website's
 * `frontend/src/data/passes.json`, so a pass cannot cost one amount on the page
 * and another here. Change a price in both files in the same release;
 * `catalogue.test.ts` fails when they differ.
 */
export const PASS_IDS = ['deepam', 'rudra', 'maha'] as const;
export type PassId = (typeof PASS_IDS)[number];

export interface Pass {
  id: PassId;
  name: string;
  /** Rupees for one person. */
  price: number;
}

export const PASSES = catalogue.passes as Pass[];
export const MAX_PER_BOOKING = catalogue.maxPerBooking;
export const MAX_NAME = 80;

/** The night itself. The same facts as `frontend/src/data/event.ts`. */
export const EVENT = {
  name: 'Mahayagam 2.0',
  occasion: 'Maha Shivarathri night',
  day: 'Saturday, 6 March 2027',
  hours: '6 PM to 6 AM',
  venue: 'Adhiyaman College, Hosur',
  /** 6 AM on 7 March in Hosur (UTC+5:30). Passes are not sold after this. */
  endsAt: new Date('2027-03-07T00:30:00Z')
} as const;

/** The ways to sponsor that the website offers. */
export const SPONSOR_TIERS = [
  'Title partner',
  'Concert partner',
  'Annadanam partner',
  'Stall partner',
  'Community partner'
] as const;

/** The award categories. The same list as `frontend/awards/index.html`. */
export const AWARD_CATEGORIES = [
  'Spiritual Photographer',
  'Temple Vlogger',
  'Storyteller',
  'Devotional Singer or Musician',
  'Devotional Artist or Dancer',
  'Scripture and Wisdom Educator',
  'Rituals and Festivals Creator',
  'Young Spiritual Creator',
  'Other spiritual content'
] as const;

export const FOLLOWER_RANGES = [
  'Under 10K',
  '10K to 50K',
  '50K to 1 lakh',
  '1 lakh to 5 lakh',
  '5 lakh to 10 lakh',
  'Over 10 lakh'
] as const;

export function findPass(id: string): Pass | undefined {
  return PASSES.find((pass) => pass.id === id);
}

/**
 * The only thing that computes an amount of money. A price or total sent by a
 * browser is never read.
 * @returns the unit price and the total, in paise
 */
export function priceBooking(
  pass: Pass,
  quantity: number
): { unitPrice: number; total: number } {
  const unitPrice = pass.price * 100;
  return { unitPrice, total: unitPrice * quantity };
}
