import {
  Table,
  Column,
  Model,
  DataType,
  ForeignKey
} from 'sequelize-typescript';
import type { MessageStatus } from '../statuses';
import { Booking } from './Booking';
import { User } from './User';

/** One attempt to send a pass on WhatsApp, and how it went. */
@Table({ tableName: 'WhatsAppMessages' })
export class WhatsAppMessage extends Model {
  @ForeignKey(() => Booking)
  @Column({ type: DataType.INTEGER, allowNull: false })
  declare bookingId: number;

  @Column({ type: DataType.STRING(120), allowNull: false })
  declare template: string;

  @Column({
    type: DataType.STRING(10),
    allowNull: false,
    defaultValue: 'sending'
  })
  declare status: MessageStatus;

  /** MSG91's id for the message, to look it up in their logs. */
  @Column({ type: DataType.STRING(120), allowNull: true })
  declare requestId: string | null;

  @Column({ type: DataType.STRING(400), allowNull: true })
  declare error: string | null;

  /** The staff account that asked for it; null when it was sent automatically. */
  @ForeignKey(() => User)
  @Column({ type: DataType.INTEGER, allowNull: true })
  declare sentBy: number | null;
}
