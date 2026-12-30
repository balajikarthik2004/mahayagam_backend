import { Table, Column, Model, DataType } from 'sequelize-typescript';
import type { StaffRole } from '../statuses';

/** A staff account. Visitors who book have no account. */
@Table({ tableName: 'Users' })
export class User extends Model {
  @Column({ type: DataType.STRING(100), allowNull: false })
  declare name: string;

  @Column({ type: DataType.STRING(254), allowNull: false, unique: true })
  declare email: string;

  /** bcrypt hash. */
  @Column({ type: DataType.STRING(100), allowNull: false })
  declare password: string;

  @Column({ type: DataType.STRING(10), allowNull: false })
  declare role: StaffRole;

  @Column({ type: DataType.BOOLEAN, allowNull: false, defaultValue: true })
  declare active: boolean;

  @Column({ type: DataType.DATE, allowNull: true })
  declare lastLogin: Date | null;
}
