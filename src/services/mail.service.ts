import { Injectable } from '@nestjs/common';
import * as nodemailer from 'nodemailer';
import 'dotenv/config';
import { appError } from '@common/errors/app-error';

@Injectable()
export class MailService {
  private readonly transporter: nodemailer.Transporter;

  constructor() {
    this.transporter = nodemailer.createTransport({
      host: 'smtp.gmail.com',
      port: 465,
      secure: true,
      pool: true,
      maxConnections: 5,
      maxMessages: 100,
      connectionTimeout: 15000,
      socketTimeout: 30000,
      auth: {
        user: process.env.NODEMAILER_USER,
        pass: process.env.NODEMAILER_PASS,
      },
    });
  }

  public async sendMail(
    to: string,
    subject: string,
    html: string,
    replyTo?: string,
  ): Promise<void> {
    const mailOptions = {
      from: `"Hệ thống" <${process.env.NODEMAILER_USER}>`,
      to,
      subject,
      html,
      ...(replyTo ? { replyTo } : {}),
    };

    try {
      await this.transporter.sendMail(mailOptions);
    } catch (error) {
      console.error('Lỗi sendMail:', error);
      throw appError('MAIL_SEND_FAILED');
    }
  }
}
