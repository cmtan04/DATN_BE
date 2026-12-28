export const PAYOUT_GATEWAY = Symbol('PAYOUT_GATEWAY');

export interface PayoutRequest {
  referenceId: string;
  idempotencyKey: string;
  amount: number;
  description: string;
  bankBin: string;
  accountNumber: string;
}

export type PayoutState = 'PENDING' | 'SUCCEEDED' | 'FAILED';

export interface PayoutTransactionResult {
  state: PayoutState;
  amount: number;
  bankBin: string;
  accountNumber: string;
  recipientName: string | null;
  bankReference: string | null;
  errorMessage: string | null;
}

export interface PayoutResult {
  id: string;
  referenceId: string;
  /** Used only while there is no bank transaction yet. */
  state: PayoutState;
  transactions: PayoutTransactionResult[];
}

/** The gateway clearly refused: no money moved for this request. */
export class PayoutRejectedError extends Error {}

/** Anything else. The request may or may not have been accepted. */
export class PayoutUnknownError extends Error {
  constructor(
    message: string,
    public readonly rateLimited = false,
  ) {
    super(message);
  }
}

export interface IPayoutGateway {
  /** Stable, non-secret id of the configured channel; null when keys are missing. */
  readonly channel: string | null;
  /** Throws PayoutRejectedError or PayoutUnknownError. */
  create(request: PayoutRequest): Promise<PayoutResult>;
  /** Throws PayoutUnknownError; an empty list means the lookup itself worked. */
  findByReference(referenceId: string): Promise<PayoutResult[]>;
  /** Throws PayoutUnknownError. */
  get(id: string): Promise<PayoutResult>;
  /** Throws PayoutUnknownError. */
  getBalance(): Promise<{ balance: number; accountNumber: string }>;
}
