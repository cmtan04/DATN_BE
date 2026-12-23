import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { BookingStatus } from '@assets/enum/payment.enum';
import { NotificationType } from '@/assets/enum/notification.enum';
import { UserRole, UserStatus } from '@/assets/enum/user.enum';
import { NotificationWriter } from '@/services/notification-writer.service';
import { LocationReviewService } from './location-review.service';
import { LocationReviewRepository } from '@/repositories/location-review.repository';
import { TBBooking } from '@/entities/booking.entity';
import { TBLocation } from '@/entities/location/location.entity';
import { TBLocationReview } from '@/entities/location/location_review.entity';
import {
  ReviewReportStatus,
  TBReviewReport,
} from '@/entities/location/review_report.entity';
import { TBUserDefault } from '@/entities/user/user_default.entity';
import { Repository } from 'typeorm';

jest.mock('typeorm-transactional', () => ({
  IsolationLevel: { READ_COMMITTED: 'READ COMMITTED' },
  Transactional: () => () => undefined,
}));

describe('LocationReviewService', () => {
  let service: LocationReviewService;
  let reviewRepo: jest.Mocked<LocationReviewRepository>;
  let bookingRepo: jest.Mocked<Repository<TBBooking>>;
  let locationRepo: jest.Mocked<Repository<TBLocation>>;
  let reviewReportRepo: jest.Mocked<Repository<TBReviewReport>>;
  let userRepo: jest.Mocked<Repository<TBUserDefault>>;
  let notificationWriter: jest.Mocked<NotificationWriter>;

  beforeEach(() => {
    reviewRepo = {
      findById: jest.fn(),
      findByBookingId: jest.fn(),
      createAndSave: jest.fn(),
      save: jest.fn(),
      recalculateLocationAverageRating: jest.fn(),
      getVisibleReviewsByLocation: jest.fn(),
    } as unknown as jest.Mocked<LocationReviewRepository>;

    bookingRepo = {
      findOne: jest.fn(),
    } as unknown as jest.Mocked<Repository<TBBooking>>;

    locationRepo = {
      findOne: jest.fn(),
    } as unknown as jest.Mocked<Repository<TBLocation>>;

    reviewReportRepo = {
      findOne: jest.fn(),
      create: jest.fn((v) => v as TBReviewReport),
      save: jest.fn(),
    } as unknown as jest.Mocked<Repository<TBReviewReport>>;

    userRepo = {
      find: jest.fn().mockResolvedValue([]),
    } as unknown as jest.Mocked<Repository<TBUserDefault>>;

    notificationWriter = {
      stage: jest.fn().mockResolvedValue(undefined),
    } as unknown as jest.Mocked<NotificationWriter>;

    service = new LocationReviewService(
      reviewRepo,
      bookingRepo,
      locationRepo,
      reviewReportRepo,
      userRepo,
      notificationWriter,
    );
  });

  describe('createReview', () => {
    it('creates review for COMPLETED booking, recalculates averageRating, and notifies owner', async () => {
      bookingRepo.findOne.mockResolvedValue({
        id: 10,
        userId: 5,
        locationId: 20,
        status: BookingStatus.COMPLETED,
      } as TBBooking);
      locationRepo.findOne.mockResolvedValue({
        id: 20,
        ownerId: 99,
        name: 'Test Villa',
      } as TBLocation);
      reviewRepo.findByBookingId.mockResolvedValue(null);
      const created = {
        id: 1,
        userId: 5,
        locationId: 20,
        bookingId: 10,
        rating: 5,
        comment: 'Tot',
        ownerReply: null,
        repliedAt: null,
        isHidden: false,
      } as TBLocationReview;
      reviewRepo.createAndSave.mockResolvedValue(created);
      reviewRepo.recalculateLocationAverageRating.mockResolvedValue(5);

      const result = await service.createReview(5, {
        bookingId: 10,
        rating: 5,
        comment: 'Tot',
      });

      expect(result).toEqual(created);
      expect(reviewRepo.recalculateLocationAverageRating).toHaveBeenCalledWith(
        20,
      );
      expect(notificationWriter.stage).toHaveBeenCalledWith([
        expect.objectContaining({
          userId: 99,
          type: NotificationType.REVIEW_CREATED,
        }),
      ]);
    });

    it('blocks owner from reviewing own location', async () => {
      bookingRepo.findOne.mockResolvedValue({
        id: 10,
        userId: 7,
        locationId: 20,
        status: BookingStatus.COMPLETED,
      } as TBBooking);
      locationRepo.findOne.mockResolvedValue({
        id: 20,
        ownerId: 7,
        name: 'Own Villa',
      } as TBLocation);

      await expect(
        service.createReview(7, { bookingId: 10, rating: 5 }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('throws NotFoundException when booking does not exist', async () => {
      bookingRepo.findOne.mockResolvedValue(null);
      await expect(
        service.createReview(5, { bookingId: 99, rating: 4 }),
      ).rejects.toThrow(NotFoundException);
    });

    it('throws ForbiddenException when booking belongs to another user', async () => {
      bookingRepo.findOne.mockResolvedValue({
        id: 10,
        userId: 999,
        locationId: 20,
        status: BookingStatus.COMPLETED,
      } as TBBooking);
      await expect(
        service.createReview(5, { bookingId: 10, rating: 4 }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('throws BadRequestException when booking is not COMPLETED', async () => {
      bookingRepo.findOne.mockResolvedValue({
        id: 10,
        userId: 5,
        locationId: 20,
        status: BookingStatus.CONFIRMED,
      } as TBBooking);
      await expect(
        service.createReview(5, { bookingId: 10, rating: 4 }),
      ).rejects.toThrow(BadRequestException);
    });

    it('throws ConflictException when booking was already reviewed', async () => {
      bookingRepo.findOne.mockResolvedValue({
        id: 10,
        userId: 5,
        locationId: 20,
        status: BookingStatus.COMPLETED,
      } as TBBooking);
      locationRepo.findOne.mockResolvedValue({
        id: 20,
        ownerId: 99,
      } as TBLocation);
      reviewRepo.findByBookingId.mockResolvedValue({
        id: 1,
      } as TBLocationReview);
      await expect(
        service.createReview(5, { bookingId: 10, rating: 4 }),
      ).rejects.toThrow(ConflictException);
    });
  });

  describe('replyReview', () => {
    it('allows location owner to reply and sets repliedAt', async () => {
      const review = { id: 1, locationId: 20, userId: 5 } as TBLocationReview;
      reviewRepo.findById.mockResolvedValue(review);
      locationRepo.findOne.mockResolvedValue({
        id: 20,
        ownerId: 7,
      } as TBLocation);
      reviewRepo.save.mockImplementation((r) => Promise.resolve(r));

      const res = await service.replyReview(7, 1, { ownerReply: 'Cam on!' });
      expect(res.ownerReply).toBe('Cam on!');
      expect(res.repliedAt).toBeInstanceOf(Date);
      // Clients open the place from the notification.
      expect(notificationWriter.stage).toHaveBeenCalledWith([
        expect.objectContaining({
          userId: 5,
          type: NotificationType.REVIEW_REPLIED,
          locationId: 20,
        }),
      ]);
    });

    it('throws ForbiddenException when user is not location owner', async () => {
      reviewRepo.findById.mockResolvedValue({
        id: 1,
        locationId: 20,
      } as TBLocationReview);
      locationRepo.findOne.mockResolvedValue({
        id: 20,
        ownerId: 99,
      } as TBLocation);

      await expect(
        service.replyReview(7, 1, { ownerReply: 'Cam on!' }),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('reportReview', () => {
    it('creates PENDING report and notifies active admins', async () => {
      reviewRepo.findById.mockResolvedValue({
        id: 1,
        locationId: 20,
      } as TBLocationReview);
      reviewReportRepo.findOne.mockResolvedValue(null);
      reviewReportRepo.save.mockImplementation((r) =>
        Promise.resolve({ ...(r as TBReviewReport), id: 42 }),
      );
      userRepo.find.mockResolvedValue([{ id: 100 } as TBUserDefault]);

      const res = await service.reportReview(7, 1, { reason: 'Spam review' });
      expect(res.status).toBe(ReviewReportStatus.PENDING);
      expect(userRepo.find).toHaveBeenCalledWith({
        where: { userRole: UserRole.ADMIN, status: UserStatus.ACTIVE },
        select: ['id'],
      });
      expect(notificationWriter.stage).toHaveBeenCalledWith([
        expect.objectContaining({
          userId: 100,
          type: NotificationType.REVIEW_REPORTED,
        }),
      ]);
    });

    it('throws NotFoundException when review does not exist', async () => {
      reviewRepo.findById.mockResolvedValue(null);
      await expect(
        service.reportReview(7, 999, { reason: 'Spam' }),
      ).rejects.toThrow(NotFoundException);
    });

    it('throws ConflictException on duplicate report by same user', async () => {
      reviewRepo.findById.mockResolvedValue({ id: 1 } as TBLocationReview);
      reviewReportRepo.findOne.mockResolvedValue({ id: 10 } as TBReviewReport);
      await expect(
        service.reportReview(7, 1, { reason: 'Spam again' }),
      ).rejects.toThrow(ConflictException);
    });
  });

  describe('getLocationReviews', () => {
    it('forwards rating and hasReply filters and returns ratingBreakdown', async () => {
      locationRepo.findOne.mockResolvedValue({
        id: 20,
        averageRating: 4.5,
      } as TBLocation);
      const breakdown = { 1: 0, 2: 0, 3: 1, 4: 1, 5: 2 };
      reviewRepo.getVisibleReviewsByLocation.mockResolvedValue({
        items: [],
        total: 0,
        ratingBreakdown: breakdown,
      });

      const res = await service.getLocationReviews(20, {
        page: 1,
        limit: 10,
        rating: 5,
        hasReply: true,
      });

      expect(reviewRepo.getVisibleReviewsByLocation).toHaveBeenCalledWith(
        20,
        1,
        10,
        5,
        true,
      );
      expect(res.ratingBreakdown).toEqual(breakdown);
    });
  });

  describe('updateVisibility', () => {
    it('updates isHidden and recalculates averageRating', async () => {
      const review = {
        id: 1,
        locationId: 20,
        isHidden: false,
      } as TBLocationReview;
      reviewRepo.findById.mockResolvedValue(review);
      reviewRepo.save.mockResolvedValue({
        ...review,
        isHidden: true,
      });
      reviewRepo.recalculateLocationAverageRating.mockResolvedValue(0);

      const res = await service.updateVisibility(1, { isHidden: true });
      expect(reviewRepo.findById).toHaveBeenCalledWith(1, true);
      expect(res.isHidden).toBe(true);
      expect(reviewRepo.recalculateLocationAverageRating).toHaveBeenCalledWith(
        20,
      );
    });
  });
});
