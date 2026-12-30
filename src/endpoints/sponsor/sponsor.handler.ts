import type { EndpointAuthType, EndpointHandler } from 'node-server-engine';
import { Audit, SponsorEnquiry, withTransaction, type SponsorStatus } from 'db';
import { emailSponsorEnquiry } from 'notifications';
import { HttpError, sendFailure } from 'utils';

const DEFAULT_PAGE_SIZE = 25;

const view = (enquiry: SponsorEnquiry) => ({
  id: enquiry.id as number,
  tier: enquiry.tier,
  brand: enquiry.brand,
  email: enquiry.email,
  status: enquiry.status,
  createdAt: enquiry.createdAt as Date
});

/** Saves a sponsor enquiry. Asking twice for the same thing keeps one. */
export const createSponsorHandler: EndpointHandler<
  EndpointAuthType.NONE
> = async (req, res) => {
  try {
    const { tier, brand, email } = req.body as Record<string, string>;
    const [enquiry, created] = await SponsorEnquiry.findOrCreate({
      where: { tier, brand, email }
    });
    // Not waited for: the visitor's answer does not depend on our mail server.
    if (created) void emailSponsorEnquiry(enquiry);
    res.status(created ? 201 : 200).json({ received: true });
  } catch (error) {
    sendFailure(res, error, 'Could not send your request. Please try again.');
  }
};

/** Lists enquiries for the office, newest first. */
export const listSponsorsHandler: EndpointHandler<
  EndpointAuthType.JWT
> = async (req, res) => {
  try {
    const {
      status,
      page = 1,
      pageSize = DEFAULT_PAGE_SIZE
    } = req.query as unknown as {
      status?: SponsorStatus;
      page?: number;
      pageSize?: number;
    };
    const { rows, count } = await SponsorEnquiry.findAndCountAll({
      where: status ? { status } : {},
      order: [['id', 'DESC']],
      limit: pageSize,
      offset: (page - 1) * pageSize
    });
    res
      .status(200)
      .json({ enquiries: rows.map(view), page, pageSize, total: count });
  } catch (error) {
    sendFailure(res, error, 'Could not load the enquiries.');
  }
};

/** Marks an enquiry as contacted or closed. */
export const updateSponsorHandler: EndpointHandler<
  EndpointAuthType.JWT
> = async (req, res) => {
  try {
    const id = Number(req.params.id);
    const { status } = req.body as { status: SponsorStatus };
    const enquiry = await withTransaction(async (transaction) => {
      const row = await SponsorEnquiry.findByPk(id, {
        transaction,
        lock: transaction.LOCK.UPDATE
      });
      if (!row) throw new HttpError(404, 'Enquiry not found');
      const previous = row.status;
      if (previous === status) return row;
      await row.update({ status }, { transaction });
      await Audit.create(
        {
          entityType: 'SponsorEnquiry',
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
    res.status(200).json(view(enquiry));
  } catch (error) {
    sendFailure(res, error, 'Could not update the enquiry.');
  }
};
