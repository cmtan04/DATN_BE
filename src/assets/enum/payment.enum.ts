export enum BookingType {
  HOURLY = 'HOURLY',
  NIGHTLY = 'NIGHTLY',
}

export enum BookingStatus {
  CREATED = 0,
  PENDING_PAYMENT = 1,
  CONFIRMED = 2,
  CANCELLED = 3,
  COMPLETED = 4,
  CHECKED_IN = 5,
  /** The guest never came; see NoShowState for how far this is settled. */
  NO_SHOW = 6,
}

export enum NoShowState {
  /** The guest may still say they did come. */
  WAITING_GUEST = 'WAITING_GUEST',
  DISPUTED = 'DISPUTED',
  CLOSED = 'CLOSED',
}

export enum PaymentStatus {
  UNPAID = 0,
  PAID = 1,
  FAILED = 2,
  CANCELLED = 3,
  EXPIRED = 4,
  REFUND_PENDING = 5,
  REFUNDED = 6,
}

export enum RefundStatus {
  PENDING = 'PENDING',
  /** An automatic transfer is running. */
  PROCESSING = 'PROCESSING',
  /** An admin is paying by hand. */
  MANUAL = 'MANUAL',
  FAILED = 'FAILED',
  NEEDS_BANK_INFO = 'NEEDS_BANK_INFO',
  COMPLETED = 'COMPLETED',
  REJECTED = 'REJECTED',
  CANCELLED = 'CANCELLED',
}

export enum PayoutStatus {
  PENDING = 'PENDING',
  PROCESSING = 'PROCESSING',
  FAILED = 'FAILED',
  PAID = 'PAID',
}

export enum BankTransferKind {
  REFUND = 'REFUND',
  OWNER_PAYOUT = 'OWNER_PAYOUT',
}

export enum BankTransferStatus {
  QUEUED = 'QUEUED',
  /** The gateway may already have it: never assume it was not sent. */
  SENDING = 'SENDING',
  SENT = 'SENT',
  SUCCEEDED = 'SUCCEEDED',
  FAILED = 'FAILED',
}

export enum PaymentMethod {
  COD = 'cod',
  MOMO = 'momo',
  PAYOS = 'payos',
}

export enum PaymentTranscriptStatus {
  SUCCESS = 0,
  CANCEL = -1,
}
