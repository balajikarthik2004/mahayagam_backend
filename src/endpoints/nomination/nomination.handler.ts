import type { EndpointAuthType, EndpointHandler } from 'node-server-engine';
import { Audit, Nomination, withTransaction, type NominationStatus } from 'db';
import { HttpError, sendFailure } from 'utils';

const DEFAULT_PAGE_SIZE = 25;

const view = (nomination: Nomination) => ({
  id: nomination.id as number,
  entryType: nomination.entryType,
  name: nomination.name,
  handle: nomination.handle,
  category: nomination.category,
  followers: nomination.followers,
  city: nomination.city,
  phone: nomination.phone,
  email: nomination.email,
  link: nomination.link,
  nominatorName: nomination.nominatorName,
  status: nomination.status,
  createdAt: nomination.createdAt as Date
});

/** Saves a nomination. Sending the same creator twice keeps one. */
export const createNominationHandler: EndpointHandler<
  EndpointAuthType.NONE
> = async (req, res) => {
  try {
    const body = req.body as Record<string, string | undefined>;
    const { category, handle, phone, entryType } = body;
    const self = entryType === 'self';
    const [, created] = await Nomination.findOrCreate({
      where: { category, handle, phone },
      defaults: {
        entryType,
        name: body.name,
        followers: body.followers || null,
        city: body.city,
        email: (self && body.email) || null,
        link: body.link || null,
        nominatorName: self ? null : body.nominatorName
      }
    });
    res.status(created ? 201 : 200).json({ received: true });
  } catch (error) {
    sendFailure(res, error, 'Could not send your entry. Please try again.');
  }
};

/** Lists nominations for the office, newest first. */
export const listNominationsHandler: EndpointHandler<
  EndpointAuthType.JWT
> = async (req, res) => {
  try {
    const {
      status,
      category,
      page = 1,
      pageSize = DEFAULT_PAGE_SIZE
    } = req.query as unknown as {
      status?: NominationStatus;
      category?: string;
      page?: number;
      pageSize?: number;
    };
    const { rows, count } = await Nomination.findAndCountAll({
      where: { ...(status && { status }), ...(category && { category }) },
      order: [['id', 'DESC']],
      limit: pageSize,
      offset: (page - 1) * pageSize
    });
    res
      .status(200)
      .json({ nominations: rows.map(view), page, pageSize, total: count });
  } catch (error) {
    sendFailure(res, error, 'Could not load the nominations.');
  }
};

/** Marks a nomination as shortlisted or closed. */
export const updateNominationHandler: EndpointHandler<
  EndpointAuthType.JWT
> = async (req, res) => {
  try {
    const id = Number(req.params.id);
    const { status } = req.body as { status: NominationStatus };
    const nomination = await withTransaction(async (transaction) => {
      const row = await Nomination.findByPk(id, {
        transaction,
        lock: transaction.LOCK.UPDATE
      });
      if (!row) throw new HttpError(404, 'Nomination not found');
      const previous = row.status;
      if (previous === status) return row;
      await row.update({ status }, { transaction });
      await Audit.create(
        {
          entityType: 'Nomination',
          entityId: row.id,
          action: 'STATUS',
          previousData: { status: previous },
          newData: { status },
          performedBy: req.user?.id
        },
        { transaction }
      );
      return row;
    });
    res.status(200).json(view(nomination));
  } catch (error) {
    sendFailure(res, error, 'Could not update the nomination.');
  }
};
