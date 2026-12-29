import { ConfigService } from '@nestjs/config';
import { MailService } from './mail.service';
import { DEFAULT_SUPPORT_EMAIL, SupportService } from './support.service';

describe('SupportService', () => {
  const sendMail = jest.fn<Promise<void>, [string, string, string, string?]>();
  const mailService = { sendMail } as unknown as MailService;

  beforeEach(() => {
    jest.resetAllMocks();
    sendMail.mockResolvedValue(undefined);
  });

  it('sends to the default support inbox with replyTo set to sender email', async () => {
    const service = new SupportService(mailService, new ConfigService({}));
    const result = await service.submitContact({
      fullName: 'Nguyễn Minh Ánh',
      email: 'anh@example.com',
      phoneNumber: '0912345678',
      bookingCode: 'D3VS750HJP',
      topic: 'Thanh toán & VietQR',
      message: 'Tôi đã chuyển khoản nhưng chưa cập nhật trạng thái đơn.',
    });

    expect(result.success).toBe(true);
    expect(sendMail).toHaveBeenCalledTimes(1);
    const [to, subject, html, replyTo] = sendMail.mock.calls[0];
    expect(to).toBe(DEFAULT_SUPPORT_EMAIL);
    expect(replyTo).toBe('anh@example.com');
    expect(subject).toBe(
      '[StayHub Support] [Thanh toán & VietQR] Nguyễn Minh Ánh',
    );
    expect(html).toContain('D3VS750HJP');
    expect(html).toContain('0912345678');
  });

  it('uses SUPPORT_EMAIL config override when set', async () => {
    const service = new SupportService(
      mailService,
      new ConfigService({ SUPPORT_EMAIL: '  team@stayhub.vn  ' }),
    );
    await service.submitContact({
      fullName: 'Khách',
      email: 'guest@example.com',
      topic: 'Hỗ trợ khác',
      message: 'Cần hỗ trợ kiểm tra thông tin đặt phòng.',
    });

    expect(sendMail.mock.calls[0][0]).toBe('team@stayhub.vn');
  });

  it('escapes HTML tags in body and strips CRLF from subject', async () => {
    const service = new SupportService(mailService, new ConfigService({}));
    await service.submitContact({
      fullName: 'A\r\nBcc:evil@x.com',
      email: 'guest@example.com',
      topic: 'Báo lỗi\nkhác',
      message: '<script>alert("xss")</script>\nDòng 2',
    });

    const [, subject, html] = sendMail.mock.calls[0];
    expect(subject).not.toMatch(/[\r\n]/);
    expect(html).not.toContain('<script>');
    expect(html).toContain(
      '&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;',
    );
    expect(html).toContain('<br/>Dòng 2');
  });
});
