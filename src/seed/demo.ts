import { randomBytes } from 'node:crypto';
import * as bcrypt from 'bcrypt';
import { EntityManager, In, Like } from 'typeorm';
import {
  BookingStatus,
  BookingType,
  NoShowState,
  PaymentStatus,
  PayoutStatus,
  RefundStatus,
} from '@/assets/enum/payment.enum';
import { UserRole, UserStatus } from '@/assets/enum/user.enum';
import dataSource from '@/data-source';
import { TBBankTransfer } from '@/entities/bank_transfer.entity';
import { TBBooking } from '@/entities/booking.entity';
import { TBLocation } from '@/entities/location/location.entity';
import { TBLocationReview } from '@/entities/location/location_review.entity';
import {
  ReviewReportStatus,
  TBReviewReport,
} from '@/entities/location/review_report.entity';
import { TBNotification } from '@/entities/notifications.entity';
import { TBOwnerPayout } from '@/entities/owner_payout.entity';
import { TBPayment } from '@/entities/payment.entity';
import { TBRefundRequest } from '@/entities/refund_request.entity';
import { TBUserDefault } from '@/entities/user/user_default.entity';
import { TBUserProfile } from '@/entities/user/user_profile.entity';
import { LocationReviewRepository } from '@/repositories/location-review.repository';
import { splitCancellationFee } from '@/utils/refund.util';
import { assertLocalDatabase } from './assert-local-db';
import { planDemoBookings } from './demo-bookings';

/**
 * Demo bookings for the CMS charts. Everything belongs to guests under this
 * domain, which cannot receive mail; `--undo` finds the rows by it.
 *
 * No payment has a payOS code and no refund or payout is left ready to send,
 * so the scheduled jobs never move money for them.
 */
const DEMO_DOMAIN = '@demo.invalid';
const DAY = 86_400_000;

const GUESTS = [
  'Nguyễn Minh Anh',
  'Trần Đức Huy',
  'Lê Thu Hà',
  'Phạm Quang Vinh',
  'Hoàng Ngọc Mai',
  'Vũ Thành Nam',
  'Đặng Phương Linh',
  'Bùi Gia Bảo',
  'Đỗ Khánh Vy',
  'Ngô Tuấn Kiệt',
  'Dương Thảo Nhi',
  'Phan Hải Đăng',
];

const REVIEWS: Array<[number, string]> = [
  [5, 'Phòng sạch, nhân viên nhiệt tình. Sẽ quay lại.'],
  [4, 'Vị trí thuận tiện, phòng hơi nhỏ nhưng đủ dùng.'],
  [5, 'Không gian yên tĩnh, đúng như hình. Rất đáng tiền.'],
  [4, 'Nhận phòng nhanh, wifi ổn. Bữa sáng nên đa dạng hơn.'],
  [3, 'Phòng ổn nhưng cách âm chưa tốt.'],
  [5, 'Gia đình mình rất hài lòng, chủ nhà hỗ trợ chu đáo.'],
];

const CANCEL_REASONS = [
  'Thay đổi lịch trình',
  'Bận việc đột xuất',
  'Đã chọn chỗ ở khác',
];

/** Places keep their average rating in a column of their own. */
async function refreshRatings(manager: EntityManager): Promise<void> {
  const repository = new LocationReviewRepository(
    manager.getRepository(TBLocationReview),
    manager.getRepository(TBLocation),
  );
  const places = await manager.find(TBLocation, { select: { id: true } });
  for (const { id } of places)
    await repository.recalculateLocationAverageRating(id);
}

async function removeDemo(manager: EntityManager): Promise<number> {
  const guests = await manager.find(TBUserDefault, {
    where: { email: Like(`%${DEMO_DOMAIN}`) },
    withDeleted: true,
  });
  if (!guests.length) return 0;
  const userId = In(guests.map(({ id }) => id));
  const bookings = await manager.find(TBBooking, {
    where: { userId },
    withDeleted: true,
  });
  const bookingId = In(bookings.map(({ id }) => id));
  const [refunds, payouts, reviews] = await Promise.all([
    manager.find(TBRefundRequest, { where: { bookingId }, withDeleted: true }),
    manager.find(TBOwnerPayout, { where: { bookingId }, withDeleted: true }),
    manager.find(TBLocationReview, { where: { bookingId }, withDeleted: true }),
  ]);
  const transfers = await manager.count(TBBankTransfer, {
    where: { sourceId: In([...refunds, ...payouts].map(({ id }) => id)) },
  });
  if (transfers)
    throw new Error('Bank transfers may refer to demo rows. Check them first.');

  // Cancelling already gave the rooms back.
  for (const b of bookings.filter((x) => x.status !== BookingStatus.CANCELLED))
    await manager.query(
      `UPDATE tb_location_availability
       SET bookedCount = GREATEST(0, bookedCount - ?)
       WHERE locationId = ? AND date >= ? AND date < ?`,
      [b.roomNumber, b.locationId, b.startDate, b.endDate],
    );
  await manager.delete(TBReviewReport, {
    reviewId: In(reviews.map(({ id }) => id)),
  });
  await manager.delete(TBLocationReview, { bookingId });
  await manager.delete(TBOwnerPayout, { bookingId });
  await manager.delete(TBRefundRequest, { bookingId });
  await manager.delete(TBPayment, { bookingId });
  await manager.delete(TBNotification, { userId });
  await manager.delete(TBBooking, { userId });
  await manager.delete(TBUserDefault, { id: userId });
  await manager.delete(TBUserProfile, {
    id: In(guests.map(({ userProfileId }) => userProfileId)),
  });
  return bookings.length;
}

async function addGuests(manager: EntityManager, now: Date) {
  // Nobody signs in as a demo guest.
  const password = await bcrypt.hash(randomBytes(32).toString('hex'), 10);
  const guests: TBUserDefault[] = [];
  for (const [i, fullName] of GUESTS.entries()) {
    const createdAt = new Date(now.getTime() - (110 - i) * DAY);
    const profile = await manager.save(TBUserProfile, {
      fullName,
      phoneNumber: `09000000${String(i + 1).padStart(2, '0')}`,
      createdAt,
    });
    guests.push(
      await manager.save(TBUserDefault, {
        email: `khach${i + 1}${DEMO_DOMAIN}`,
        password,
        userRole: UserRole.USER,
        status: UserStatus.ACTIVE,
        isEmailVerified: true,
        userProfileId: profile.id,
        createdAt,
      }),
    );
  }
  return guests;
}

async function addDemo(manager: EntityManager): Promise<number> {
  const now = new Date();
  const admin = await manager.findOneByOrFail(TBUserDefault, {
    userRole: UserRole.ADMIN,
  });
  const locations = await manager.find(TBLocation, {
    where: { isActive: true, isLocked: false },
    order: { id: 'ASC' },
  });
  const owners = new Map(locations.map((l) => [l.id, l.ownerId]));
  const availability: Array<{ k: string; n: number }> = await manager.query(
    `SELECT CONCAT(locationId, ':', DATE_FORMAT(date, '%Y-%m-%d')) AS k,
       bookedCount AS n FROM tb_location_availability`,
  );
  const guests = await addGuests(manager, now);
  const plan = planDemoBookings(
    locations
      // Demo stays are nightly, and these places are only rented by the hour.
      .filter((l) => l.nightlyPrice != null || !Number(l.hourlyPrice))
      .map((l) => ({
        id: l.id,
        price: Number(l.nightlyPrice ?? l.price),
        quantity: Number(l.quantity),
      })),
    guests.length,
    now,
    new Map(availability.map(({ k, n }) => [k, Number(n)])),
  );

  let reviewCount = 0;
  let openRefunds = 0;
  for (const [i, item] of plan.entries()) {
    const { place, status, createdAt, cancelledAt, deposit } = item;
    const ownerId = owners.get(place.id)!;
    const userId = guests[item.guest].id;
    const bookingCode = `DEMO${String(i + 1).padStart(6, '0')}`;
    const paidAt = new Date(createdAt.getTime() + 5 * 60_000);
    const stayed = [BookingStatus.COMPLETED, BookingStatus.CHECKED_IN];
    const noShowAt =
      status === BookingStatus.NO_SHOW
        ? new Date(item.startTime.getTime() + 8 * 3_600_000)
        : null;
    const booking = await manager.save(
      manager.create(TBBooking, {
        userId,
        locationId: place.id,
        bookingCode,
        bookingType: BookingType.NIGHTLY,
        startDate: item.nights[0] as unknown as Date,
        endDate: item.endTime.toISOString().slice(0, 10) as unknown as Date,
        startTime: item.startTime,
        endTime: item.endTime,
        roomNumber: item.rooms,
        status,
        quotedDepositAmount: deposit,
        totalAmount: item.totalAmount,
        checkedInAt: stayed.includes(status) ? item.startTime : null,
        checkedOutAt: status === BookingStatus.COMPLETED ? item.endTime : null,
        cancelledAt,
        cancelledBy: cancelledAt ? userId : null,
        cancelReason: cancelledAt ? CANCEL_REASONS[i % 3] : null,
        noShowState: noShowAt ? NoShowState.CLOSED : null,
        noShowAt,
        noShowBy: noShowAt ? ownerId : null,
        createdAt,
      }),
    );

    if (status !== BookingStatus.CANCELLED)
      for (const night of item.nights)
        await manager.query(
          `INSERT INTO tb_location_availability (locationId, date, bookedCount)
           VALUES (?, ?, ?)
           ON DUPLICATE KEY UPDATE bookedCount = bookedCount + ?`,
          [place.id, night, item.rooms, item.rooms],
        );

    const refundAmount = Math.round((deposit * item.refundPercentage) / 100);
    // A few refunds still wait for the guest's account: nothing can be sent.
    const isOpen = refundAmount > 0 && now.getTime() - +cancelledAt! < 12 * DAY;
    const refundOpen = isOpen && openRefunds++ < 2;
    const payment = await manager.save(TBPayment, {
      userId,
      bookingId: booking.id,
      amount: deposit,
      status: !refundAmount
        ? PaymentStatus.PAID
        : refundOpen
          ? PaymentStatus.REFUND_PENDING
          : PaymentStatus.REFUNDED,
      paidAt,
      linkClosedAt: paidAt,
      createdAt,
    });
    if (refundAmount)
      await manager.save(TBRefundRequest, {
        userId,
        bookingId: booking.id,
        paymentId: payment.id,
        totalAmount: deposit,
        refundAmount,
        cancellationFee: deposit - refundAmount,
        refundPercentage: item.refundPercentage,
        bankName: '',
        accountNumber: '',
        accountHolder: '',
        reason: booking.cancelReason ?? undefined,
        createdAt: cancelledAt!,
        ...(refundOpen
          ? { status: RefundStatus.NEEDS_BANK_INFO }
          : {
              status: RefundStatus.COMPLETED,
              bankName: 'Ngân hàng demo',
              accountNumber: '0000000000',
              accountHolder: 'TAI KHOAN DEMO',
              processedBy: admin.id,
              processedAt: new Date(
                Math.min(+cancelledAt! + 6 * 3_600_000, +now),
              ),
              transferReference: `DEMO-R-${bookingCode}`,
            }),
      });

    const closedAt = cancelledAt ?? noShowAt;
    const { ownerShare } = splitCancellationFee(deposit - refundAmount);
    if (closedAt && ownerShare > 0)
      await manager.save(TBOwnerPayout, {
        bookingId: booking.id,
        ownerId,
        amount: ownerShare,
        status: PayoutStatus.PAID,
        accountNumber: '0000000000',
        accountHolder: 'TAI KHOAN DEMO',
        transferReference: `DEMO-P-${bookingCode}`,
        paidBy: admin.id,
        paidAt: closedAt,
        history: [],
        createdAt: closedAt,
      });

    if (status !== BookingStatus.COMPLETED || i % 3 === 0) continue;
    const [rating, comment] = REVIEWS[reviewCount++ % REVIEWS.length];
    const reviewedAt = new Date(Math.min(+item.endTime + DAY / 4, +now));
    const replied = reviewCount % 2 === 0;
    const review = await manager.save(TBLocationReview, {
      userId,
      locationId: place.id,
      bookingId: booking.id,
      rating,
      comment,
      ownerReply: replied ? 'Cảm ơn bạn đã ở cùng chúng tôi!' : null,
      repliedAt: replied ? reviewedAt : null,
      createdAt: reviewedAt,
    });
    if (rating === 3 && reviewCount % 4 === 1)
      await manager.save(TBReviewReport, {
        reviewId: review.id,
        reporterId: ownerId,
        reason: 'Nhận xét không đúng với thực tế phòng.',
        status: ReviewReportStatus.PENDING,
        createdAt: reviewedAt,
      });
  }
  return plan.length;
}

async function main() {
  assertLocalDatabase();
  await dataSource.initialize();
  try {
    // One transaction: a failed run leaves the database as it was.
    await dataSource.transaction(async (manager) => {
      console.log(`✓ Removed ${await removeDemo(manager)} demo bookings.`);
      if (!process.argv.includes('--undo'))
        console.log(`✓ Added ${await addDemo(manager)} demo bookings.`);
      await refreshRatings(manager);
    });
  } finally {
    await dataSource.destroy();
  }
}

main().catch((error) => {
  console.error('❌ Demo data failed, nothing was changed:', error);
  process.exitCode = 1;
});
