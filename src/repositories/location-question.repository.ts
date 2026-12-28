import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Repository, SelectQueryBuilder } from 'typeorm';
import {
  GetAdminQuestionsQueryDto,
  GetLocationQuestionsQueryDto,
  GetOwnerQuestionsQueryDto,
} from '@/dtos/location-question.dto';
import { TBLocation } from '@/entities/location/location.entity';
import { TBLocationQuestion } from '@/entities/location/location_question.entity';
import { TBUserDefault } from '@/entities/user/user_default.entity';
import { TBUserProfile } from '@/entities/user/user_profile.entity';
import { ANY_CASE, contains } from '@/utils/search.util';

export interface QuestionRow {
  id: number;
  userId: number;
  locationId: number;
  locationName: string | null;
  content: string;
  answer: string | null;
  answeredAt: Date | null;
  isHidden: number;
  createdAt: Date;
  fullName: string | null;
  avatarUrl: string | null;
}

@Injectable()
export class LocationQuestionRepository {
  constructor(
    @InjectRepository(TBLocationQuestion)
    private readonly questions: Repository<TBLocationQuestion>,
  ) {}

  public findLocation(id: number): Promise<TBLocation | null> {
    return this.questions.manager.findOne(TBLocation, {
      select: { id: true, ownerId: true, name: true },
      where: { id },
      // Owners may still answer questions of a closed place.
      withDeleted: true,
    });
  }

  /** Makes questions of one person take turns, then counts the waiting ones. */
  public async lockAskerAndCountWaiting(
    userId: number,
    locationId: number,
  ): Promise<number> {
    await this.questions.manager.findOne(TBUserDefault, {
      select: { id: true },
      where: { id: userId },
      lock: { mode: 'pessimistic_write' },
    });
    return this.questions.countBy({
      userId,
      locationId,
      isHidden: false,
      answeredAt: IsNull(),
    });
  }

  /** Locked: save() would otherwise undo what someone else just committed. */
  public findForUpdate(id: number): Promise<TBLocationQuestion | null> {
    return this.questions.findOne({
      where: { id },
      lock: { mode: 'pessimistic_write' },
    });
  }

  public save(
    question: Partial<TBLocationQuestion>,
  ): Promise<Partial<TBLocationQuestion> & TBLocationQuestion> {
    return this.questions.save(question);
  }

  public async findRow(id: number): Promise<QuestionRow> {
    const [row] = await this.select(
      this.query().andWhere('q.id = :id', { id }),
    );
    return row;
  }

  public findPublic(
    locationId: number,
    userId: number | undefined,
    query: GetLocationQuestionsQueryDto,
  ) {
    return this.paginate(
      this.query().andWhere(
        `q.locationId = :locationId AND q.isHidden = 0
         AND (q.answeredAt IS NOT NULL OR q.userId = :userId)`,
        { locationId, userId: userId ?? 0 },
      ),
      query,
    );
  }

  public findOfOwner(ownerId: number, query: GetOwnerQuestionsQueryDto) {
    const qb = this.ofOwner(ownerId);
    if (query.locationId !== undefined)
      qb.andWhere('q.locationId = :locationId', query);
    if (query.answered !== undefined)
      qb.andWhere(`q.answeredAt IS ${query.answered ? 'NOT NULL' : 'NULL'}`);
    return this.paginate(qb, query);
  }

  public countUnanswered(ownerId: number): Promise<number> {
    return this.ofOwner(ownerId)
      .andWhere('q.answeredAt IS NULL AND q.isHidden = 0')
      .getCount();
  }

  public findForAdmin(query: GetAdminQuestionsQueryDto) {
    const qb = this.query();
    if (query.isHidden !== undefined)
      qb.andWhere('q.isHidden = :isHidden', query);
    if (query.search)
      qb.andWhere(
        `(q.content LIKE :kw ${ANY_CASE} OR q.answer LIKE :kw ${ANY_CASE}
          OR l.name LIKE :kw ${ANY_CASE})`,
        { kw: contains(query.search) },
      );
    return this.paginate(qb, query);
  }

  private ofOwner(ownerId: number) {
    return this.query().andWhere(
      'l.ownerId = :ownerId AND l.deletedAt IS NULL',
      { ownerId },
    );
  }

  private query() {
    return this.questions
      .createQueryBuilder('q')
      .leftJoin(TBLocation, 'l', 'l.id = q.locationId')
      .leftJoin(TBUserDefault, 'u', 'u.id = q.userId AND u.deletedAt IS NULL')
      .leftJoin(
        TBUserProfile,
        'up',
        'up.id = u.userProfileId AND up.deletedAt IS NULL',
      )
      .where('q.deletedAt IS NULL');
  }

  private select(
    qb: SelectQueryBuilder<TBLocationQuestion>,
  ): Promise<QuestionRow[]> {
    return qb
      .select([
        'q.id AS id',
        'q.userId AS userId',
        'q.locationId AS locationId',
        'l.name AS locationName',
        'q.content AS content',
        'q.answer AS answer',
        'q.answeredAt AS answeredAt',
        'q.isHidden AS isHidden',
        'q.createdAt AS createdAt',
        'up.fullName AS fullName',
        'up.avatarUrl AS avatarUrl',
      ])
      .getRawMany<QuestionRow>();
  }

  private async paginate(
    qb: SelectQueryBuilder<TBLocationQuestion>,
    { page = 1, limit = 10 }: GetLocationQuestionsQueryDto,
  ) {
    const total = await qb.getCount();
    const rows = await this.select(
      qb
        .orderBy('q.createdAt', 'DESC')
        .addOrderBy('q.id', 'DESC')
        .offset((page - 1) * limit)
        .limit(limit),
    );
    return {
      rows,
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) || 1 },
    };
  }
}
