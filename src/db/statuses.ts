/**
 * The values the status columns may hold. Kept out of `db/models`, because every
 * export of that folder is registered as a Sequelize model.
 */
export const BOOKING_STATUSES = ['pending', 'confirmed', 'cancelled'] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];

export const PAYMENT_STATUSES = ['created', 'paid'] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const MESSAGE_STATUSES = ['sending', 'sent', 'failed'] as const;
export type MessageStatus = (typeof MESSAGE_STATUSES)[number];

export const SPONSOR_STATUSES = ['new', 'contacted', 'closed'] as const;
export type SponsorStatus = (typeof SPONSOR_STATUSES)[number];

/** Whether the creator filled in the form, or someone else did. */
export const NOMINATION_TYPES = ['self', 'other'] as const;
export type NominationType = (typeof NOMINATION_TYPES)[number];

export const NOMINATION_STATUSES = ['new', 'shortlisted', 'closed'] as const;
export type NominationStatus = (typeof NOMINATION_STATUSES)[number];

/** `admin` runs the event office; `gate` only scans passes. */
export const STAFF_ROLES = ['admin', 'gate'] as const;
export type StaffRole = (typeof STAFF_ROLES)[number];
