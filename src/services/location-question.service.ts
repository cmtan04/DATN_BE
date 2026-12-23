import { Injectable } from '@nestjs/common';
import { IsolationLevel, Transactional } from 'typeorm-transactional';
import { NotificationType } from '@/assets/enum/notification.enum';
import {
  AnswerLocationQuestionRequestDto,
  CreateLocationQuestionRequestDto,
  GetAdminQuestionsQueryDto,
  GetLocationQuestionsQueryDto,
  GetOwnerQuestionsQueryDto,
  ManagedQuestionDto,
  ManagedQuestionsResponseDto,
  OwnerQuestionsResponseDto,
  PublicQuestionDto,
  PublicQuestionsResponseDto,
} from '@/dtos/location-question.dto';
import {
  LocationQuestionRepository,
  QuestionRow,
} from '@/repositories/location-question.repository';
import { LocationRepository } from '@/repositories/location.repository';
import { NotificationWriter } from '@/services/notification-writer.service';
import { findContactInfo } from '@/utils/contact-filter.util';
import { appError } from '@common/errors/app-error';

/** Questions of one person to one location that may wait for an answer. */
const MAX_WAITING = 3;

const toQuestion = (row: QuestionRow) => ({
  id: Number(row.id),
  content: row.content,
  answer: row.answer,
  answeredAt: row.answeredAt,
  createdAt: row.createdAt,
  asker: { fullName: row.fullName, avatarUrl: row.avatarUrl },
});

const toPublic = (row: QuestionRow, userId?: number): PublicQuestionDto => ({
  ...toQuestion(row),
  isMine: Number(row.userId) === userId,
});

const toManaged = (row: QuestionRow): ManagedQuestionDto => ({
  ...toQuestion(row),
  locationId: Number(row.locationId),
  locationName: row.locationName,
  isHidden: Boolean(row.isHidden),
});

const assertNoContactInfo = (text: string): void => {
  const found = findContactInfo(text);
  if (found) throw appError('QUESTION_CONTAINS_CONTACT', { found });
};

@Injectable()
export class LocationQuestionService {
  constructor(
    private readonly questions: LocationQuestionRepository,
    private readonly locations: LocationRepository,
    private readonly notifications: NotificationWriter,
  ) {}

  public async getPublicQuestions(
    locationId: number,
    userId: number | undefined,
    query: GetLocationQuestionsQueryDto,
  ): Promise<PublicQuestionsResponseDto> {
    await this.assertLocationIsPublic(locationId);
    const { rows, meta } = await this.questions.findPublic(
      locationId,
      userId,
      query,
    );
    return { data: rows.map((row) => toPublic(row, userId)), meta };
  }

  @Transactional({ isolationLevel: IsolationLevel.READ_COMMITTED })
  public async ask(
    userId: number,
    { locationId, content }: CreateLocationQuestionRequestDto,
  ): Promise<PublicQuestionDto> {
    assertNoContactInfo(content);
    await this.assertLocationIsPublic(locationId);
    const location = await this.questions.findLocation(locationId);
    if (location?.ownerId === userId) throw appError('QUESTION_OWN_LOCATION');
    const waiting = await this.questions.lockAskerAndCountWaiting(
      userId,
      locationId,
    );
    if (waiting >= MAX_WAITING)
      throw appError('QUESTION_TOO_MANY_WAITING', { max: MAX_WAITING });
    const { id } = await this.questions.save({ userId, locationId, content });
    if (location)
      await this.notifications.stage([
        {
          userId: location.ownerId,
          type: NotificationType.QUESTION_CREATED,
          audience: 'cms',
          eventKey: `question:${id}:created`,
          title: 'Có câu hỏi mới',
          message: `Khách vừa đặt câu hỏi về "${location.name}".`,
        },
      ]);
    return toPublic(await this.questions.findRow(id), userId);
  }

  public async getOwnerQuestions(
    ownerId: number,
    query: GetOwnerQuestionsQueryDto,
  ): Promise<OwnerQuestionsResponseDto> {
    const [{ rows, meta }, unansweredCount] = await Promise.all([
      this.questions.findOfOwner(ownerId, query),
      this.questions.countUnanswered(ownerId),
    ]);
    return { data: rows.map(toManaged), meta, unansweredCount };
  }

  @Transactional({ isolationLevel: IsolationLevel.READ_COMMITTED })
  public async answer(
    ownerId: number,
    id: number,
    { answer }: AnswerLocationQuestionRequestDto,
  ): Promise<ManagedQuestionDto> {
    assertNoContactInfo(answer);
    const question = await this.findForUpdate(id);
    const location = await this.questions.findLocation(question.locationId);
    if (location?.ownerId !== ownerId)
      throw appError('QUESTION_ANSWER_FORBIDDEN');
    if (question.isHidden) throw appError('QUESTION_HIDDEN');
    const isFirst = !question.answeredAt;
    question.answer = answer;
    question.answeredAt ??= new Date();
    await this.questions.save(question);
    if (isFirst)
      await this.notifications.stage(
        [
          {
            userId: question.userId,
            type: NotificationType.QUESTION_ANSWERED,
            audience: 'client',
            eventKey: `question:${id}:answered`,
            title: 'Câu hỏi đã được trả lời',
            message: `Chủ cơ sở "${location.name}" đã trả lời câu hỏi của bạn.`,
            locationId: question.locationId,
          },
        ],
        question.userId,
      );
    return toManaged(await this.questions.findRow(id));
  }

  public async getAdminQuestions(
    query: GetAdminQuestionsQueryDto,
  ): Promise<ManagedQuestionsResponseDto> {
    const { rows, meta } = await this.questions.findForAdmin(query);
    return { data: rows.map(toManaged), meta };
  }

  @Transactional({ isolationLevel: IsolationLevel.READ_COMMITTED })
  public async setHidden(
    id: number,
    isHidden: boolean,
  ): Promise<ManagedQuestionDto> {
    const question = await this.findForUpdate(id);
    question.isHidden = isHidden;
    await this.questions.save(question);
    return toManaged(await this.questions.findRow(id));
  }

  private async findForUpdate(id: number) {
    const question = await this.questions.findForUpdate(id);
    if (!question) throw appError('QUESTION_NOT_FOUND');
    return question;
  }

  private async assertLocationIsPublic(id: number): Promise<void> {
    if (!(await this.locations.isPublicLocationAvailable(id)))
      throw appError('LOCATION_NOT_FOUND');
  }
}
