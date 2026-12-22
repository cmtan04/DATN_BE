import { PaymentService } from './payment.service';

it('escapes the place name in the confirmation email', async () => {
  const sendMail = jest.fn();
  const service = Object.assign(Object.create(PaymentService.prototype), {
    findBookingById: () =>
      Promise.resolve({ id: 1, userId: 2, locationId: 3, totalAmount: 1000 }),
    paymentRepository: {
      findUserEmail: () => Promise.resolve('e2e@example.test'),
      findLocationById: () =>
        Promise.resolve({ name: '<a href="https://evil.test">Villa</a>' }),
    },
    mailService: { sendMail },
  }) as PaymentService;
  await service.handlePaymentSucceeded(1);
  const [[, , html]] = sendMail.mock.calls as [[string, string, string]];
  expect(html).not.toContain('<a href');
  expect(html).toContain('&lt;a href=&quot;https://evil.test&quot;&gt;Villa');
});
