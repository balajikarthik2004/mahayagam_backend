import type { NextFunction, Request, Response } from 'express';
import { User, type StaffRole } from 'db';

export const STAFF_SIGNED_OUT = 'Your access has ended. Please sign in again.';
export const STAFF_FORBIDDEN = 'Your account cannot do this.';

/**
 * Guards a staff route: the account must be active and hold one of `roles` now.
 *
 * The role is read from the database on every request, not from the token, so an
 * account that is switched off or changed loses access at once instead of when
 * its token expires.
 */
export function staffAccess(...roles: StaffRole[]) {
  return async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    const id = (req as Request & { user?: { id?: number } }).user?.id;
    const account = id
      ? await User.findByPk(id, { attributes: ['id', 'role', 'active'] })
      : null;
    if (!account?.active) {
      res.status(401).json({ message: STAFF_SIGNED_OUT });
      return;
    }
    if (!roles.includes(account.role)) {
      res.status(403).json({ message: STAFF_FORBIDDEN });
      return;
    }
    next();
  };
}
