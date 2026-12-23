import { BookingType } from '@/assets/enum/payment.enum';
import { PaymentService } from './payment.service';

it('escapes the place name in the confirmation email', async () => {
  const sendMail = jest.fn();
  const service = Object.assign(Object.create(PaymentService.prototype), {
    findBookingById: () =>
      Promise.resolve({
        id: 1,
        userId: 2,
        locationId: 3,
        totalAmount: 1_000_000,
        quotedDepositAmount: 150_000,
      }),
    paymentRepository: {
      findUserEmail: () => Promise.resolve('e2e@example.test'),
      findLocationById: () =>
        Promise.resolve({ name: '<a href="https://evil.test">Villa</a>' }),
    },
    mailService: { sendMail },
  }) as PaymentService;
  await service.handlePaymentSucceeded(1);
  const [[, , html]] = sendMail.mock.calls as [[string, string, string]];
  // Only the deposit was paid; the rest is due at the place.
  expect(html).toMatch(/Đã thanh toán \(tiền cọc\):<\/b> 150\.000 VND/);
  expect(html).toMatch(/Còn lại trả tại cơ sở:<\/b> 850\.000 VND/);
  expect(html).not.toContain('Tổng thanh toán');
  expect(html).not.toContain('<a href');
  expect(html).toContain('&lt;a href=&quot;https://evil.test&quot;&gt;Villa');
});

it('tells hourly guests the hours, in Vietnam time', async () => {
  const sendMail = jest.fn();
  const service = Object.assign(Object.create(PaymentService.prototype), {
    findBookingById: () =>
      Promise.resolve({
        id: 1,
        totalAmount: 100,
        quotedDepositAmount: 15,
        bookingType: BookingType.HOURLY,
        startTime: new Date('2026-12-28T03:30:00Z'),
        endTime: new Date('2026-12-28T05:30:00Z'),
      }),
    paymentRepository: {
      findUserEmail: () => Promise.resolve('e2e@example.test'),
      findLocationById: () => Promise.resolve({ name: 'Villa' }),
    },
    mailService: { sendMail },
  }) as PaymentService;
  await service.handlePaymentSucceeded(1);
  const [[, subject, html]] = sendMail.mock.calls as [[string, string, string]];
  expect(subject).toBe('[StayHub] Xác nhận đặt phòng thành công');
  expect(html).toMatch(/nhận phòng:<\/b> 10:30/);
  expect(html).toMatch(/trả phòng:<\/b> 12:30/);
});
