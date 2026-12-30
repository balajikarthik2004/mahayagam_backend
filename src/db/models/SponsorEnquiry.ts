import { Table, Column, Model, DataType } from 'sequelize-typescript';
import type { SponsorStatus } from '../statuses';

/** A brand that asked for the sponsor details. */
@Table({ tableName: 'SponsorEnquiries' })
export class SponsorEnquiry extends Model {
  @Column({ type: DataType.STRING(40), allowNull: false })
  declare tier: string;

  @Column({ type: DataType.STRING(120), allowNull: false })
  declare brand: string;

  @Column({ type: DataType.STRING(254), allowNull: false })
  declare email: string;

  @Column({ type: DataType.STRING(10), allowNull: false, defaultValue: 'new' })
  declare status: SponsorStatus;
}
