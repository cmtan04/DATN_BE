import { Column, Entity } from 'typeorm';
import { BaseEntity } from '../base.entity';

@Entity('tb_location_type')
export class TBLocationType extends BaseEntity {
  @Column({
    type: 'varchar',
    length: 127,
    nullable: false,
    comment: 'Tên loại địa điểm',
  })
  name: string;

  @Column({
    type: 'varchar',
    length: 15,
    nullable: false,
    comment: 'Mã loại địa điểm',
  })
  code: string;

  @Column({
    type: 'varchar',
    length: 127,
    nullable: false,
    comment: 'Đơn vị phòng',
  })
  typeUnit: string;

  @Column({
    type: 'boolean',
    nullable: false,
    default: false,
    comment: 'Có thể có nhiều phòng',
  })
  canHaveMultiRoom: boolean;

  @Column({
    type: 'boolean',
    nullable: false,
    default: true,
    comment: 'Còn chọn được cho địa điểm mới',
  })
  isActive: boolean;
}
