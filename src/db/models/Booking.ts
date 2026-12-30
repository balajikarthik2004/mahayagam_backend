import {
  Table,
  Column,
  Model,
  DataType,
  HasMany,
  HasOne
} from 'sequelize-typescript';
import type { PassId } from 'catalogue';
import type { BookingStatus } from '../statuses';
import { Payment } from './Payment';
import { WhatsAppMessage } from './WhatsAppMessage';

/**
 * One booking: which pass, for how many people, and who made it.
 *
 * `id` is internal. `reference` is the unguessable UUID the visitor is given and
 * the only handle used outside this service. Money is in paise, as integers.
 */
@Table({ tableName: 'Bookings' })
export class Booking extends Model {
  @Column({ type: DataType.UUID, allowNull: false, unique: true })
  declare reference: string;

  /** Made by the browser for each attempt. Unique, so a retry cannot book twice. */
  @Column({ type: DataType.UUID, allowNull: false, unique: true })
  declare requestKey: string;

  /** Fingerprint of what was booked: the same key with other details is refused. */
  @Column({ type: DataType.STRING(64), allowNull: false })
  declare digest: string;

  @Column({ type: DataType.STRING(20), allowNull: false })
  declare pass: PassId;

  /** Name and price are copied, so a later price change cannot rewrite history. */
  @Column({ type: DataType.STRING(60), allowNull: false })
  declare passName: string;

  @Column({ type: DataType.INTEGER, allowNull: false })
  declare unitPrice: number;

  @Column({ type: DataType.INTEGER, allowNull: false })
  declare quantity: number;

  @Column({ type: DataType.INTEGER, allowNull: false })
  declare total: number;

  @Column({
    type: DataType.STRING(10),
    allowNull: false,
    defaultValue: 'pending'
  })
  declare status: BookingStatus;

  @Column({ type: DataType.STRING(80), allowNull: false })
  declare name: string;

  /** Ten digits, an Indian mobile. The pass goes to it on WhatsApp. */
  @Column({ type: DataType.STRING(10), allowNull: false })
  declare phone: string;

  @Column({ type: DataType.DATE, allowNull: true })
  declare confirmedAt: Date | null;

  /** How many of the group have come in. A group may arrive in parts. */
  @Column({ type: DataType.INTEGER, allowNull: false, defaultValue: 0 })
  declare checkedIn: number;

  @Column({ type: DataType.DATE, allowNull: true })
  declare lastCheckedInAt: Date | null;

  @HasOne(() => Payment)
  declare payment?: Payment | null;

  @HasMany(() => WhatsAppMessage)
  declare messages?: WhatsAppMessage[];
}
