import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { BookingStatus } from '@assets/enum/payment.enum';
import { NotificationWriter } from '@/services/notification-writer.service';
import { LocationReviewService } from './location-review.service';
import { LocationReviewRepository } from '@/repositories/location-review.repository';
import { TBBooking } from '@/entities/booking.entity';
import { TBLocation } from '@/entities/location/location.entity';
import { TBLocationReview } from '@/entities/location/location_review.entity';
import { Repository } from 'typeorm';

jest.mock('typeorm-transactional', () => ({
  Transactional: () => () => undefined,
}));

describe('LocationReviewService', () => {
  let service: LocationReviewService;
  let reviewRepo: jest.Mocked<LocationReviewRepository>;
  let bookingRepo: jest.Mocked<Repository<TBBooking>>;
  let locationRepo: jest.Mocked<Repository<TBLocation>>;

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

    service = new LocationReviewService(reviewRepo, bookingRepo, locationRepo, {
      stage: jest.fn(),
    } as unknown as NotificationWriter);
  });

  describe('createReview', () => {
    it('creates review for COMPLETED booking and recalculates averageRating', async () => {
      bookingRepo.findOne.mockResolvedValue({
        id: 10,
        userId: 5,
        locationId: 20,
        status: BookingStatus.COMPLETED,
      } as TBBooking);
      reviewRepo.findByBookingId.mockResolvedValue(null);
      const created = {
        id: 1,
        userId: 5,
        locationId: 20,
        bookingId: 10,
        rating: 5,
        comment: 'Tot',
        ownerReply: null,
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
      reviewRepo.findByBookingId.mockResolvedValue({
        id: 1,
      } as TBLocationReview);
      await expect(
        service.createReview(5, { bookingId: 10, rating: 4 }),
      ).rejects.toThrow(ConflictException);
    });
  });

  describe('replyReview', () => {
    it('allows location owner to reply', async () => {
      const review = { id: 1, locationId: 20 } as TBLocationReview;
      reviewRepo.findById.mockResolvedValue(review);
      locationRepo.findOne.mockResolvedValue({
        id: 20,
        ownerId: 7,
      } as TBLocation);
      reviewRepo.save.mockResolvedValue({
        ...review,
        ownerReply: 'Cam on!',
      });

      const res = await service.replyReview(7, 1, { ownerReply: 'Cam on!' });
      expect(res.ownerReply).toBe('Cam on!');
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
      expect(res.isHidden).toBe(true);
      expect(reviewRepo.recalculateLocationAverageRating).toHaveBeenCalledWith(
        20,
      );
    });
  });
});
