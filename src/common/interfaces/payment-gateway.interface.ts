import type {
  CreatePayosPaymentLinkInput,
  CreatePayosPaymentLinkResponse,
  ExtendedPaymentLink,
  PaymentLink,
  Webhook,
  WebhookData,
} from '@/dtos/payment/payos.dto';

export const PAYMENT_GATEWAY_TIMEOUT_MS = 10_000;
export const PAYMENT_GATEWAY = Symbol('PAYMENT_GATEWAY');

export interface IPaymentGateway {
  createPaymentLink(
    input: CreatePayosPaymentLinkInput,
  ): Promise<CreatePayosPaymentLinkResponse>;
  retrievePaymentLink(orderCode: number): Promise<ExtendedPaymentLink>;
  cancelPaymentLink(
    orderCode: number,
    reason?: string,
  ): Promise<PaymentLink | null>;
  verifyWebhook(webhook: Webhook): Promise<WebhookData>;
}
