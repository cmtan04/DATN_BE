import { PaymentStatus } from '@/assets/enum/payment.enum';
import { PaymentService } from './payment.service';

it('keeps the database error behind a failed write', async () => {
  const cause = new Error('Lock wait timeout');
  const failing = () => Promise.reject(cause);
  const service = new PaymentService(
    {
      updatePayment: failing,
      createAndSaveRefundRequest: failing,
    } as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
  );
  await expect(
    service.updatePaymentStatus({ id: 1 }, PaymentStatus.UNPAID),
  ).rejects.toMatchObject({ status: 500, cause });
  await expect(service.createAndSaveRefundRequest({})).rejects.toMatchObject({
    status: 500,
    cause,
  });
});
