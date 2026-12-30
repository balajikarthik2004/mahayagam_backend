import {
  Table,
  Column,
  Model,
  DataType,
  ForeignKey
} from 'sequelize-typescript';
import type { PaymentStatus } from '../statuses';
import { Booking } from './Booking';

/** The Razorpay order opened for a booking. One order per booking. */
@Table({ tableName: 'Payments' })
export class Payment extends Model {
  @ForeignKey(() => Booking)
  @Column({ type: DataType.INTEGER, allowNull: false, unique: true })
  declare bookingId: number;

  @Column({ type: DataType.STRING(60), allowNull: false, unique: true })
  declare orderId: string;

  /** Razorpay's id for the payment itself, for refunds and support. */
  @Column({ type: DataType.STRING(60), allowNull: true })
  declare paymentId: string | null;

  /** Paise. */
  @Column({ type: DataType.INTEGER, allowNull: false })
  declare amount: number;

  @Column({
    type: DataType.STRING(10),
    allowNull: false,
    defaultValue: 'created'
  })
  declare status: PaymentStatus;

  @Column({ type: DataType.DATE, allowNull: true })
  declare paidAt: Date | null;
}
