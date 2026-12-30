import bcrypt from 'bcryptjs';
import {
  generateJwtToken,
  type EndpointAuthType,
  type EndpointHandler
} from 'node-server-engine';
import { User } from 'db';
import { sendFailure } from 'utils';

export const INVALID_CREDENTIALS = 'The email or password is not right.';

/** Compared against for an unknown email, so the answer takes as long either way. */
const DUMMY_HASH =
  '$2a$10$rXZGhrRiacdYFizj4MSj4.Utll6bnLO0SZcTm6X4sVFpOWuTWV11i';

/** Signs a staff account in. The same answer for every reason it can fail. */
export const loginHandler: EndpointHandler<EndpointAuthType.NONE> = async (
  req,
  res
) => {
  try {
    const { email, password } = req.body as { email: string; password: string };
    const user = await User.findOne({ where: { email } });
    const matches = await bcrypt.compare(
      password,
      user?.password ?? DUMMY_HASH
    );
    if (!user?.active || !matches) {
      res.status(401).json({ message: INVALID_CREDENTIALS });
      return;
    }
    await user.update({ lastLogin: new Date() });

    const account = {
      id: user.id as number,
      name: user.name,
      email: user.email,
      role: user.role
    };
    res
      .status(200)
      .json({ accessToken: generateJwtToken(account), user: account });
  } catch (error) {
    sendFailure(res, error, 'Could not sign you in. Please try again.');
  }
};
