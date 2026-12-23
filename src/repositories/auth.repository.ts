import { TBUserDefault } from '@/entities/user/user_default.entity';
import { TBUserProfile } from '@/entities/user/user_profile.entity';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Transactional } from 'typeorm-transactional';
import { isDuplicateKey } from '@/utils/db-error.util';
import { appError } from '@common/errors/app-error';

@Injectable()
export class AuthRepository {
  constructor(
    @InjectRepository(TBUserDefault)
    private readonly user: Repository<TBUserDefault>,

    @InjectRepository(TBUserProfile)
    private readonly userProfile: Repository<TBUserProfile>,
  ) {}

  public findByEmail = async (email: string): Promise<TBUserDefault | null> => {
    const user = await this.user.findOne({ where: { email } });
    // MySQL also returns look-alikes such as "á" for "a".
    return user?.email.toLowerCase() === email.toLowerCase() ? user : null;
  };

  public findById = async (id: number): Promise<TBUserDefault | null> => {
    return await this.user.findOne({ where: { id } });
  };

  @Transactional()
  public async createUser(
    userData: Partial<TBUserDefault>,
    profileData: Partial<TBUserProfile>,
  ): Promise<TBUserDefault> {
    const userProfile = this.userProfile.create(profileData);
    const savedUserProfile = await this.userProfile.save(userProfile);

    const user = this.user.create({
      ...userData,
      userProfileId: savedUserProfile.id,
    });

    try {
      return await this.user.save(user);
    } catch (error) {
      if (!isDuplicateKey(error)) throw error;
      throw appError('AUTH_EMAIL_TAKEN');
    }
  }

  public findCurrentPassword = async (
    userId: number,
  ): Promise<string | null> => {
    const user = await this.user.findOne({
      where: { id: userId },
      select: ['password'],
    });

    return user ? user.password : null;
  };

  public changePassword = async (
    userId: number,
    newPassword: string,
    /** For a password set with a mailed code: that proves the email too. */
    emailProven = false,
  ): Promise<void> => {
    // Bumping the version revokes every access and refresh token issued before.
    await this.user.update(
      { id: userId },
      {
        password: newPassword,
        tokenVersion: () => 'tokenVersion + 1',
        ...(emailProven && { isEmailVerified: true }),
      },
    );
  };

  /** False when the account was verified in the meantime. */
  public updateUnverifiedUser = async (
    userId: number,
    profileId: number | undefined,
    userData: Partial<TBUserDefault>,
    profileData: Partial<TBUserProfile>,
  ): Promise<boolean> => {
    const { affected } = await this.user.update(
      { id: userId, isEmailVerified: false },
      userData,
    );
    if (!affected) return false;
    if (profileId) {
      await this.userProfile.update({ id: profileId }, profileData);
    }
    return true;
  };

  public markEmailVerified = async (email: string): Promise<void> => {
    await this.user.update({ email }, { isEmailVerified: true });
  };

  async pingDatabase(): Promise<void> {
    await this.user.query('SELECT 1');
  }
}
