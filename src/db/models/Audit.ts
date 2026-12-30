import {
  Table,
  Column,
  Model,
  DataType,
  ForeignKey
} from 'sequelize-typescript';
import { User } from './User';

/** Who changed what, and every step of a payment. Rows are only ever added. */
@Table({ tableName: 'Audits', updatedAt: false })
export class Audit extends Model {
  @Column({ type: DataType.STRING(40), allowNull: false })
  declare entityType: string;

  @Column({ type: DataType.INTEGER, allowNull: false })
  declare entityId: number;

  @Column({ type: DataType.STRING(40), allowNull: false })
  declare action: string;

  @Column({ type: DataType.JSONB, allowNull: true })
  declare previousData: Record<string, unknown> | null;

  @Column({ type: DataType.JSONB, allowNull: true })
  declare newData: Record<string, unknown> | null;

  /** Null when a visitor or Razorpay caused it. */
  @ForeignKey(() => User)
  @Column({ type: DataType.INTEGER, allowNull: true })
  declare performedBy: number | null;
}
