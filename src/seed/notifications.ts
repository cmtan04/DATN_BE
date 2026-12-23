import { EntityManager, In, Like } from 'typeorm';
import { NotificationType } from '@/assets/enum/notification.enum';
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
import { TBBooking } from '@/entities/booking.entity';
import { TBLocation } from '@/entities/location/location.entity';
import { TBLocationQuestion } from '@/entities/location/location_question.entity';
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
import { NotificationWriter } from '@/services/notification-writer.service';
import { completedNotice } from '@/utils/booking-closure.util';
import { splitCancellationFee } from '@/utils/refund.util';
import { assertLocalDatabase } from './assert-local-db';
import { refreshRatings, removeBookings } from './seed-cleanup';

/**
 * Replaces EVERY notification with a fresh set to click through: each kind, for
 * each account people sign in with, pointing at bookings that really exist.
 *
 * The bookings are made here and found again by their code. None has a payOS
 * code and no payout is left to send. One refund per guest waits for a bank
 * account, because that notice needs it.
 */
const CODE_PREFIX = 'NOTI';
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const QUESTION = 'Chỗ nghỉ có chỗ để xe máy qua đêm không ạ?';
const ANSWER = 'Có bạn nhé, chỗ để xe miễn phí và có người trông.';
const REASON = 'Phòng cần sửa chữa gấp';

type Notice = Pick<
  TBNotification,
  'userId' | 'type' | 'title' | 'message' | 'eventKey' | 'audience'
> &
  Partial<Pick<TBNotification, 'bookingCode' | 'locationId'>>;

async function removeSeeded(manager: EntityManager): Promise<void> {
  const bookings = await manager.find(TBBooking, {
    where: { bookingCode: Like(`${CODE_PREFIX}%`) },
    withDeleted: true,
  });
  await removeBookings(manager, bookings);
  await manager.delete(TBLocationQuestion, {
    content: QUESTION,
    answer: ANSWER,
  });
}

/** Everything one guest is told about, and what the owner of the place is. */
async function addGuest(
  manager: EntityManager,
  guest: TBUserDefault,
  place: TBLocation,
  admins: TBUserDefault[],
  now: number,
): Promise<Notice[]> {
  const writer = new NotificationWriter(null!, null!, null!);
  const { id: userId } = guest;
  const { ownerId } = place;
  const today = Math.floor((now + 7 * HOUR) / DAY) * DAY - 7 * HOUR;
  const total = Number(place.nightlyPrice ?? place.price);
  const deposit = Math.round(total * 0.15);
  let count = 0;

  const book = async (
    day: number,
    status: BookingStatus,
    paymentStatus: PaymentStatus,
    extra: Partial<TBBooking> = {},
  ) => {
    const startTime = new Date(today + day * DAY + 14 * HOUR);
    const endTime = new Date(today + (day + 1) * DAY + 12 * HOUR);
    const createdAt = new Date(Math.min(+startTime, now) - 3 * DAY);
    const startDate = startTime.toISOString().slice(0, 10);
    const booking = await manager.save(
      manager.create(TBBooking, {
        userId,
        locationId: place.id,
        bookingCode: `${CODE_PREFIX}${String(userId).padStart(5, '0')}${++count}`,
        bookingType: BookingType.NIGHTLY,
        startDate: startDate as unknown as Date,
        endDate: endTime.toISOString().slice(0, 10) as unknown as Date,
        startTime,
        endTime,
        roomNumber: 1,
        status,
        quotedDepositAmount: deposit,
        totalAmount: total,
        createdAt,
        ...extra,
      }),
    );
    if (status !== BookingStatus.CANCELLED)
      await manager.query(
        `INSERT INTO tb_location_availability (locationId, date, bookedCount)
         VALUES (?, ?, 1) ON DUPLICATE KEY UPDATE bookedCount = bookedCount + 1`,
        [place.id, startDate],
      );
    const payment = await manager.save(TBPayment, {
      userId,
      bookingId: booking.id,
      amount: deposit,
      status: paymentStatus,
      paidAt: paymentStatus === PaymentStatus.EXPIRED ? null : createdAt,
      linkClosedAt: createdAt,
      createdAt,
    });
    return { booking, payment };
  };
  const refund = (
    { booking, payment }: Awaited<ReturnType<typeof book>>,
    extra: Partial<TBRefundRequest>,
  ) =>
    manager.save(TBRefundRequest, {
      userId,
      bookingId: booking.id,
      paymentId: payment.id,
      totalAmount: deposit,
      refundAmount: deposit,
      cancellationFee: 0,
      refundPercentage: 100,
      bankName: '',
      accountNumber: '',
      accountHolder: '',
      reason: booking.cancelReason ?? undefined,
      ...extra,
    });

  const { CONFIRMED, COMPLETED, CANCELLED, NO_SHOW } = BookingStatus;
  const cancelledAt = new Date(now - DAY);
  const upcoming = await book(5, CONFIRMED, PaymentStatus.PAID);
  const stayed = await book(-4, COMPLETED, PaymentStatus.PAID, {
    checkedInAt: new Date(today - 4 * DAY + 14 * HOUR),
    checkedOutAt: new Date(today - 3 * DAY + 12 * HOUR),
  });
  const cancelled = await book(8, CANCELLED, PaymentStatus.REFUNDED, {
    cancelledAt,
    cancelledBy: userId,
    cancelReason: 'Thay đổi lịch trình',
  });
  const closed = await book(9, CANCELLED, PaymentStatus.REFUND_PENDING, {
    cancelledAt,
    cancelledBy: admins[0].id,
    cancelReason: REASON,
  });
  const missed = await book(-6, NO_SHOW, PaymentStatus.PAID, {
    noShowState: NoShowState.CLOSED,
    noShowAt: new Date(today - 5 * DAY + 13 * HOUR),
    noShowBy: ownerId,
    noShowDecidedBy: admins[0].id,
    noShowDecisionNote: 'Không có dữ liệu nhận phòng',
  });
  const expired = await book(10, CANCELLED, PaymentStatus.EXPIRED, {
    cancelledAt,
    cancelReason: 'Hết thời gian giữ chỗ',
  });

  const refunded = await refund(cancelled, {
    status: RefundStatus.COMPLETED,
    bankName: 'Ngân hàng demo',
    accountNumber: '0000000000',
    accountHolder: 'TAI KHOAN DEMO',
    processedBy: admins[0].id,
    processedAt: cancelledAt,
    transferReference: `DEMO-R-${cancelled.booking.bookingCode}`,
  });
  await refund(closed, { status: RefundStatus.NEEDS_BANK_INFO });
  const { ownerShare } = splitCancellationFee(deposit);
  const payout = await manager.save(TBOwnerPayout, {
    bookingId: missed.booking.id,
    ownerId,
    amount: ownerShare,
    status: PayoutStatus.PAID,
    accountNumber: '0000000000',
    accountHolder: 'TAI KHOAN DEMO',
    transferReference: `DEMO-P-${missed.booking.bookingCode}`,
    paidBy: admins[0].id,
    paidAt: cancelledAt,
    history: [],
  });
  const review = await manager.save(TBLocationReview, {
    userId,
    locationId: place.id,
    bookingId: stayed.booking.id,
    rating: 4,
    comment: 'Phòng sạch, đúng như hình. Cách âm chưa tốt lắm.',
    ownerReply: 'Cảm ơn bạn đã ở cùng chúng tôi!',
    repliedAt: new Date(now - DAY),
  });
  const report = await manager.save(TBReviewReport, {
    reviewId: review.id,
    reporterId: ownerId,
    reason: 'Nhận xét không đúng với thực tế phòng.',
    status: ReviewReportStatus.PENDING,
  });
  const question = await manager.save(TBLocationQuestion, {
    locationId: place.id,
    userId,
    content: QUESTION,
    answer: ANSWER,
    answeredAt: new Date(now - DAY),
  });

  const toGuest = (
    type: NotificationType,
    eventKey: string,
    title: string,
    message: string,
    target: Partial<Notice>,
  ): Notice => ({
    userId,
    type,
    eventKey,
    title,
    message,
    audience: 'client',
    ...target,
  });
  const toOwner = (
    type: NotificationType,
    eventKey: string,
    title: string,
    message: string,
  ): Notice => ({
    userId: ownerId,
    type,
    eventKey,
    title,
    message,
    audience: 'cms',
  });
  const toAdmins = (
    type: NotificationType,
    eventKey: string,
    title: string,
    message: string,
  ): Notice[] =>
    admins.map(({ id }) => ({
      userId: id,
      type,
      eventKey,
      title,
      message,
      audience: 'cms',
    }));
  const about = ({ booking }: typeof upcoming) => ({
    bookingCode: booking.bookingCode,
  });
  const key = ({ booking }: typeof upcoming, step: string) =>
    `booking:${booking.id}:${step}`;
  const code = (b: typeof upcoming) => b.booking.bookingCode;
  const verdict = `Quản trị viên kết luận khách không đến với đơn ${code(missed)}. Lý do: ${missed.booking.noShowDecisionNote}`;

  return [
    toGuest(
      NotificationType.PAYMENT_SUCCEEDED,
      key(upcoming, 'paid'),
      'Thanh toán thành công',
      'Đặt phòng của bạn đã được xác nhận.',
      about(upcoming),
    ),
    toOwner(
      NotificationType.PAYMENT_SUCCEEDED,
      key(upcoming, 'paid'),
      'Có đơn đặt phòng mới đã trả cọc',
      `Đơn ${code(upcoming)} đã trả cọc và được xác nhận.`,
    ),
    ...toAdmins(
      NotificationType.GENERAL,
      key(upcoming, 'reconcile'),
      'Thanh toán cần đối soát',
      `Đơn ${code(upcoming)}: PayOS báo đã nhận ${deposit} VND, tiền cọc là ${deposit} VND. Đơn đã được thanh toán trước đó.`,
    ),
    ...(await writer.bookingNotifications(
      NotificationType.BOOKING_CREATED,
      upcoming.booking,
      manager,
    )),
    toGuest(
      NotificationType.QUESTION_ANSWERED,
      `question:${question.id}:answered`,
      'Câu hỏi đã được trả lời',
      `Chủ cơ sở "${place.name}" đã trả lời câu hỏi của bạn.`,
      { locationId: place.id },
    ),
    toOwner(
      NotificationType.QUESTION_CREATED,
      `question:${question.id}:created`,
      'Có câu hỏi mới',
      `Khách vừa đặt câu hỏi về "${place.name}".`,
    ),
    toGuest(
      NotificationType.REVIEW_REPLIED,
      `review:${review.id}:first-reply`,
      'Đánh giá có phản hồi',
      'Chủ cơ sở đã phản hồi đánh giá của bạn.',
      { locationId: place.id },
    ),
    toOwner(
      NotificationType.REVIEW_CREATED,
      `review:${review.id}:created`,
      'Có đánh giá mới',
      `Địa điểm "${place.name}" vừa nhận được đánh giá ${review.rating} sao.`,
    ),
    ...toAdmins(
      NotificationType.REVIEW_REPORTED,
      `review-report:${report.id}`,
      'Có báo cáo đánh giá vi phạm mới',
      `Đánh giá #${review.id} vừa bị báo cáo với lý do: ${report.reason}`,
    ),
    toGuest(
      NotificationType.REFUND_BANK_INFO_REQUIRED,
      key(closed, 'cancelled'),
      'Đơn đặt phòng đã bị hủy',
      `Quản trị viên đã hủy đơn ${code(closed)}. Lý do: ${REASON}. Bạn được hoàn lại toàn bộ ${deposit} VND tiền cọc. Vui lòng mở lịch sử đặt phòng và nhập tài khoản nhận tiền.`,
      about(closed),
    ),
    toOwner(
      NotificationType.BOOKING_CANCELLED,
      key(closed, 'cancelled'),
      'Đơn đặt phòng đã bị hủy',
      `Quản trị viên đã hủy đơn ${code(closed)} và hoàn cọc cho khách. Lý do: ${REASON}.`,
    ),
    toGuest(
      NotificationType.REFUND_DECIDED,
      `refund:${refunded.id}:COMPLETED`,
      'Yêu cầu hoàn tiền đã hoàn tất',
      `Yêu cầu hoàn tiền #${refunded.id} (${deposit} VND) đã được chuyển khoản.`,
      about(cancelled),
    ),
    ...toAdmins(
      NotificationType.REFUND_REQUESTED,
      `refund-request:${refunded.id}:pending`,
      'Có yêu cầu hoàn tiền',
      'Một yêu cầu hoàn tiền đang chờ xử lý.',
    ),
    ...(await writer.bookingNotifications(
      NotificationType.BOOKING_CANCELLED,
      cancelled.booking,
      manager,
      true,
    )),
    ...(await writer.bookingNotifications(
      NotificationType.HOLD_EXPIRED,
      expired.booking,
      manager,
    )),
    {
      ...completedNotice(stayed.booking, place.name),
      audience: 'client' as const,
    },
    toGuest(
      NotificationType.BOOKING_CHECKED_IN,
      key(stayed, 'checked-in'),
      'Nhận phòng thành công',
      `Bạn đã nhận phòng tại ${place.name} (đơn ${code(stayed)}).`,
      about(stayed),
    ),
    toGuest(
      NotificationType.NO_SHOW_DECIDED,
      key(missed, 'no-show-decided'),
      'Đã có kết luận về đơn đặt phòng',
      verdict,
      about(missed),
    ),
    toOwner(
      NotificationType.NO_SHOW_DECIDED,
      key(missed, 'no-show-decided'),
      'Đã có kết luận về đơn đặt phòng',
      verdict,
    ),
    ...toAdmins(
      NotificationType.NO_SHOW_DISPUTED,
      key(missed, 'no-show-disputed'),
      'Khách báo đã đến ở',
      `Đơn ${code(missed)} bị ghi nhận là khách không đến nhưng khách báo đã đến. Vui lòng xem và kết luận.`,
    ),
    toOwner(
      NotificationType.OWNER_PAYOUT,
      `payout:${payout.id}:created`,
      'Bạn được chia tiền cọc khách không đến',
      `Đơn ${code(missed)} tại ${place.name} đã chốt là khách không đến. Bạn sẽ nhận ${ownerShare} VND.`,
    ),
    toGuest(
      NotificationType.BOOKING_NO_SHOW,
      key(missed, 'no-show'),
      'Đơn được ghi nhận là khách không đến',
      `Chủ cơ sở báo bạn không đến ở ${place.name} (đơn ${code(missed)}).`,
      about(missed),
    ),
    ...(Number(guest.userRole) === Number(UserRole.USER)
      ? [
          toGuest(
            NotificationType.OWNER_APPLICATION_DECIDED,
            'owner-application:seed:decided',
            'Hồ sơ Chủ cơ sở bị từ chối',
            'Hồ sơ của bạn chưa được phê duyệt. Lý do: Ảnh giấy tờ bị mờ',
            {},
          ),
        ]
      : []),
  ];
}

/** Kinds that name no booking. Nothing is locked, applied for or transferred. */
function otherCmsNotices(
  places: TBLocation[],
  admins: TBUserDefault[],
): Notice[] {
  const cms = (
    userId: number,
    type: NotificationType,
    eventKey: string,
    title: string,
    message: string,
  ): Notice => ({
    userId,
    type,
    eventKey: `seed:${eventKey}`,
    title,
    message,
    audience: 'cms',
  });
  return [
    ...places.flatMap(({ ownerId, name }) => [
      cms(
        ownerId,
        NotificationType.LOCATION_UNLOCK_REJECTED,
        'unlock-rejected',
        'Yêu cầu mở khóa bị từ chối',
        `Địa điểm "${name}" vẫn bị khóa. Lý do: Chưa bổ sung giấy phép kinh doanh`,
      ),
      cms(
        ownerId,
        NotificationType.GENERAL,
        'locked',
        'Địa điểm đã bị khóa',
        `Địa điểm "${name}" bị khóa. Lý do: Thiếu giấy phép kinh doanh`,
      ),
      cms(
        ownerId,
        NotificationType.GENERAL,
        'unlocked',
        'Địa điểm đã được mở khóa',
        `Địa điểm "${name}" đã được mở khóa bởi quản trị viên. Bạn có thể bật hoạt động lại.`,
      ),
      cms(
        ownerId,
        NotificationType.BANK_ACCOUNT_CHANGED,
        'bank-account',
        'Tài khoản nhận tiền đã thay đổi',
        'Tài khoản nhận tiền mới: Ngân hàng demo ******0000.',
      ),
    ]),
    ...admins.flatMap(({ id }) => [
      cms(
        id,
        NotificationType.OWNER_APPLICATION_SUBMITTED,
        'owner-application',
        'Yêu cầu đăng ký Chủ cơ sở mới',
        'Một hồ sơ đăng ký làm Chủ cơ sở đang chờ duyệt.',
      ),
      cms(
        id,
        NotificationType.LOCATION_UNLOCK_REQUESTED,
        'unlock-request',
        'Yêu cầu mở khóa địa điểm',
        `Chủ cơ sở xin mở khóa "${places[0].name}".`,
      ),
      ...['hoàn cọc', 'chi cho chủ cơ sở'].map((source, i) =>
        cms(
          id,
          NotificationType.TRANSFER_ALERT,
          `transfer-${i}`,
          'Chuyển tiền thất bại',
          `Khoản ${source} #1, mã lệnh DEMO-${i + 1}. Lý do: Sai số tài khoản. Bạn có thể duyệt lại hoặc chuyển tay.`,
        ),
      ),
      cms(
        id,
        NotificationType.BANK_ACCOUNT_CHANGED,
        'bank-account',
        'Chủ cơ sở vừa đổi tài khoản nhận tiền',
        'Khoản chi trả #1 đang chuyển theo tài khoản cũ. Nếu đã chuyển tiền, hãy xác nhận bình thường. Nếu chưa chuyển, hãy trả khoản về hàng chờ rồi bắt đầu lại.',
      ),
    ]),
  ];
}

async function addSeeded(manager: EntityManager): Promise<number> {
  const now = Date.now();
  const users = await manager.find(TBUserDefault, {
    where: { status: UserStatus.ACTIVE, isEmailVerified: true },
    order: { id: 'ASC' },
  });
  const admins = users.filter((u) => Number(u.userRole) === 0);
  // Nobody signs in as a guest of demo.ts.
  const guests = users.filter(
    (u) => Number(u.userRole) !== 0 && !u.email.endsWith('@demo.invalid'),
  );
  const locations = await manager.find(TBLocation, {
    where: {
      isActive: true,
      isLocked: false,
      ownerId: In(guests.map(({ id }) => id)),
    },
    order: { quantity: 'DESC', id: 'ASC' },
  });
  // The biggest nightly place of each owner, so these stays never fill it up.
  const places = [
    ...new Map(
      locations
        .filter((l) => l.nightlyPrice != null || !Number(l.hourlyPrice))
        .reverse()
        .map((l) => [l.ownerId, l]),
    ).values(),
  ];
  if (!admins.length || !places.length)
    throw new Error('No admin or no place to book. Run seed:run first.');

  const notices: Notice[] = otherCmsNotices(places, admins);
  for (const [i, guest] of guests.entries()) {
    const choices = places.filter(({ ownerId }) => ownerId !== guest.id);
    if (!choices.length) continue;
    const place = choices[i % choices.length];
    notices.unshift(...(await addGuest(manager, guest, place, admins, now)));
  }
  // Newest first, half an hour apart, and every third one already read.
  const seen = new Map<number, number>();
  await manager.insert(
    TBNotification,
    notices.map((notice) => {
      const nth = seen.get(notice.userId) ?? 0;
      seen.set(notice.userId, nth + 1);
      const createdAt = new Date(now - (nth * HOUR) / 2);
      return { ...notice, isRead: nth % 3 === 2, createdAt };
    }),
  );
  return notices.length;
}

async function main() {
  assertLocalDatabase();
  await dataSource.initialize();
  try {
    // One transaction: a failed run leaves the database as it was.
    await dataSource.transaction(async (manager) => {
      const { affected } = await manager
        .createQueryBuilder()
        .delete()
        .from(TBNotification)
        .execute();
      console.log(`✓ Removed all ${affected} notifications.`);
      await removeSeeded(manager);
      if (!process.argv.includes('--undo'))
        console.log(`✓ Added ${await addSeeded(manager)} notifications.`);
      await refreshRatings(manager);
    });
  } finally {
    await dataSource.destroy();
  }
}

main().catch((error) => {
  console.error('❌ Notifications failed, nothing was changed:', error);
  process.exitCode = 1;
});
