import { TransactionEmailService } from './transaction-email.service';

describe('TransactionEmailService', () => {
  const findOne = jest.fn();
  const sendMail = jest.fn();
  const service = new TransactionEmailService(
    { manager: { findOne } } as never,
    { sendMail } as never,
    {} as never,
  );
  const email = { userId: 5, subject: 'S', lines: ['<b>"x"</b> & y', 'z'] };

  beforeEach(() => {
    jest.resetAllMocks();
    findOne.mockResolvedValue({ id: 5, email: 'e2e-a@example.test' });
  });

  it('escapes user-supplied text', async () => {
    await service.send(email);
    expect(sendMail).toHaveBeenCalledWith(
      'e2e-a@example.test',
      'S',
      '<p>&lt;b&gt;&quot;x&quot;&lt;/b&gt; &amp; y</p><p>z</p>',
    );
  });

  it('never throws when delivery fails', async () => {
    sendMail.mockRejectedValue(new Error('smtp'));
    await expect(service.send(email)).resolves.toBeUndefined();
  });
});
