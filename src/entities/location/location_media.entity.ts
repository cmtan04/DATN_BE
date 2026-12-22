import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../base.entity';

@Entity('tb_location_media')
@Index('IDX_LOCATION_MEDIA_LOCATION_ORDER', ['locationId', 'displayOrder'])
export class TBLocationMedia extends BaseEntity {
  @Column({
    type: 'varchar',
    length: 50,
    nullable: false,
    comment: 'Loai media',
  })
  type: string;

  @Column({
    type: 'varchar',
    length: 500,
    nullable: false,
    comment: 'URL cua media',
  })
  url: string;

  @Column({ type: 'int', nullable: false, comment: 'Thu tu hien thi' })
  displayOrder: number;

  @Column({ type: 'int', nullable: false, comment: 'Id cua location' })
  locationId: number;
}
