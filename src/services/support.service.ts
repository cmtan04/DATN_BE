import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SupportContactDto } from '@/dtos/support-contact.dto';
import { MailService } from './mail.service';
import { escapeHtml } from './transaction-email.service';

export const DEFAULT_SUPPORT_EMAIL = 'caotancaotan2206@gmail.com';

@Injectable()
export class SupportService {
  constructor(
    private readonly mailService: MailService,
    private readonly config: ConfigService,
  ) {}

  public async submitContact(
    payload: SupportContactDto,
  ): Promise<{ success: true; message: string }> {
    const recipient =
      this.config.get<string>('SUPPORT_EMAIL')?.trim() || DEFAULT_SUPPORT_EMAIL;
    const cleanTopic = payload.topic.replace(/[\r\n]+/g, ' ').trim();
    const cleanName = payload.fullName.replace(/[\r\n]+/g, ' ').trim();
    const subject = `[StayHub Support] [${cleanTopic}] ${cleanName}`;
    const submittedAt = new Date().toLocaleString('vi-VN', {
      timeZone: 'Asia/Ho_Chi_Minh',
    });

    const html = `
      <div style="font-family: Arial, sans-serif; color: #18181b; line-height: 1.6; max-width: 640px;">
        <h2 style="margin: 0 0 16px; color: #09090b;">Yêu cầu hỗ trợ mới từ StayHub</h2>
        <table style="width: 100%; border-collapse: collapse; margin-bottom: 16px;">
          <tr>
            <td style="padding: 8px; border: 1px solid #e4e4e7; font-weight: 600; width: 160px;">Người gửi</td>
            <td style="padding: 8px; border: 1px solid #e4e4e7;">${escapeHtml(payload.fullName)}</td>
          </tr>
          <tr>
            <td style="padding: 8px; border: 1px solid #e4e4e7; font-weight: 600;">Email</td>
            <td style="padding: 8px; border: 1px solid #e4e4e7;">${escapeHtml(payload.email)}</td>
          </tr>
          <tr>
            <td style="padding: 8px; border: 1px solid #e4e4e7; font-weight: 600;">Số điện thoại</td>
            <td style="padding: 8px; border: 1px solid #e4e4e7;">${escapeHtml(payload.phoneNumber || 'Không cung cấp')}</td>
          </tr>
          <tr>
            <td style="padding: 8px; border: 1px solid #e4e4e7; font-weight: 600;">Mã đặt phòng</td>
            <td style="padding: 8px; border: 1px solid #e4e4e7;">${escapeHtml(payload.bookingCode || 'Không cung cấp')}</td>
          </tr>
          <tr>
            <td style="padding: 8px; border: 1px solid #e4e4e7; font-weight: 600;">Chủ đề</td>
            <td style="padding: 8px; border: 1px solid #e4e4e7;">${escapeHtml(payload.topic)}</td>
          </tr>
          <tr>
            <td style="padding: 8px; border: 1px solid #e4e4e7; font-weight: 600;">Thời gian gửi</td>
            <td style="padding: 8px; border: 1px solid #e4e4e7;">${escapeHtml(submittedAt)}</td>
          </tr>
        </table>
        <div style="padding: 12px 16px; border-left: 3px solid #e11d48; background: #fafafa;">
          <div style="font-weight: 600; margin-bottom: 6px;">Nội dung</div>
          <div>${escapeHtml(payload.message).replaceAll('\n', '<br/>')}</div>
        </div>
      </div>
    `;

    await this.mailService.sendMail(recipient, subject, html, payload.email);
    return {
      success: true,
      message:
        'Đã gửi yêu cầu hỗ trợ thành công. Chúng tôi sẽ phản hồi sớm nhất qua email.',
    };
  }
}
