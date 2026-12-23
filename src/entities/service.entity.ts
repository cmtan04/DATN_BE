import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

@Entity('tb_service')
export class TBService {
  @PrimaryGeneratedColumn({
    type: 'int',
    comment: 'ID dịch vụ',
  })
  id: number;

  @Column({
    type: 'varchar',
    length: 255,
    comment: 'Tên dịch vụ',
  })
  name: string;

  @Column({
    type: 'varchar',
    length: 30,
    nullable: true,
    comment: 'Mã biểu tượng trên CMS',
  })
  icon?: string | null;

  @Column({
    type: 'boolean',
    nullable: false,
    default: true,
    comment: 'Đang được sử dụng',
  })
  isActive: boolean;
}
