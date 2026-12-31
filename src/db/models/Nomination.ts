import { Table, Column, Model, DataType } from 'sequelize-typescript';
import type { NominationStatus, NominationType } from '../statuses';

/** A creator put forward for the OMG Spiritual Superstar Awards. */
@Table({ tableName: 'Nominations' })
export class Nomination extends Model {
  @Column({ type: DataType.STRING(10), allowNull: false })
  declare entryType: NominationType;

  /** The creator. */
  @Column({ type: DataType.STRING(80), allowNull: false })
  declare name: string;

  @Column({ type: DataType.STRING(120), allowNull: false })
  declare handle: string;

  @Column({ type: DataType.STRING(60), allowNull: false })
  declare category: string;

  @Column({ type: DataType.STRING(30), allowNull: true })
  declare followers: string | null;

  @Column({ type: DataType.STRING(80), allowNull: false })
  declare city: string;

  /** WhatsApp number of whoever sent the form: the creator, or the nominator. */
  @Column({ type: DataType.STRING(10), allowNull: false })
  declare phone: string;

  @Column({ type: DataType.STRING(254), allowNull: true })
  declare email: string | null;

  @Column({ type: DataType.STRING(500), allowNull: true })
  declare link: string | null;

  /** Only when someone else nominated the creator. */
  @Column({ type: DataType.STRING(80), allowNull: true })
  declare nominatorName: string | null;

  @Column({ type: DataType.STRING(12), allowNull: false, defaultValue: 'new' })
  declare status: NominationStatus;
}
