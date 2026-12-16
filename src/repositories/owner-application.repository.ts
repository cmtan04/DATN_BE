import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { TBOwnerApplication } from '@/entities/user/owner_application.entity';
import { OwnerApplicationStatus } from '@/assets/enum/user.enum';

export interface CreateOwnerApplicationData {
  userId: number;
  businessName: string;
  businessAddress: string;
  identityDocUrl?: string | null;
  description?: string | null;
}

@Injectable()
export class OwnerApplicationRepository {
  constructor(
    @InjectRepository(TBOwnerApplication)
    private readonly ownerAppRepository: Repository<TBOwnerApplication>,
  ) {}

  public async findActiveByUserId(
    userId: number,
  ): Promise<TBOwnerApplication | null> {
    return await this.ownerAppRepository.findOne({
      where: [
        { userId, status: OwnerApplicationStatus.PENDING },
        { userId, status: OwnerApplicationStatus.APPROVED },
      ],
      order: { id: 'DESC' },
    });
  }

  public async createAndSave(
    data: CreateOwnerApplicationData,
  ): Promise<TBOwnerApplication> {
    const entity = this.ownerAppRepository.create({
      ...data,
      status: OwnerApplicationStatus.PENDING,
    });
    return await this.ownerAppRepository.save(entity);
  }
}
