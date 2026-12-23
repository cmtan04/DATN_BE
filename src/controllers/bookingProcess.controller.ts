import {
  Body,
  Controller,
  HttpCode,
  MessageEvent,
  ParseIntPipe,
  Post,
  Put,
  Query,
  Sse,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { SkipThrottle } from '@nestjs/throttler';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import {
  fromEvent,
  map,
  merge,
  mergeWith,
  NEVER,
  Observable,
  takeUntil,
  timer,
} from 'rxjs';
import {
  CheckoutPaymentRequestDto,
  CheckoutPaymentResponseDto,
  CancelBookingRequestDto,
  CancelBookingResponseDto,
  UpdateRefundAccountDto,
} from '@/dtos/booking-process.dto';
import { BookingProcessService } from '@/services/bookingProcess.service';
import { keepAlive } from '@/utils/sse.util';
import { CredentialThrottle } from '@/common/throttle.config';
import { User } from '@/common/decorators/user.decorator';
import { Audience } from '@/common/decorators/audience.decorator';
import { Public } from '@/common/decorators/public.decorator';
import { StreamAuthService } from '@/common/jwt/stream-auth.service';
import type { Webhook } from '@payos/node';
import { appError } from '@common/errors/app-error';

@Controller('transactions')
@ApiTags('Transactions')
export class BookingProcessController {
  constructor(
    private readonly bookingProcessService: BookingProcessService,
    private readonly eventEmitter: EventEmitter2,
    private readonly streamAuthService: StreamAuthService,
  ) {}

  @Post('checkout')
  @Audience('client')
  @ApiOperation({
    summary: 'Create a VietQR deposit link within the booking hold',
  })
  @ApiResponse({ status: 201, type: CheckoutPaymentResponseDto })
  @ApiResponse({
    status: 400,
    description: 'Booking cannot be paid or the hold expired',
  })
  @ApiResponse({
    status: 404,
    description: 'Booking not found for this customer',
  })
  @ApiResponse({
    status: 409,
    description: 'Payment link creation is already in progress',
  })
  @ApiResponse({ status: 502, description: 'Payment provider is unavailable' })
  public async createCheckout(
    @User('id') userId: number,
    @Body() payload: CheckoutPaymentRequestDto,
  ): Promise<CheckoutPaymentResponseDto> {
    return await this.bookingProcessService.createCheckout(userId, payload);
  }

  // PayOS callbacks are signed; dropping one would lose a payment.
  @SkipThrottle()
  @Post('webhook')
  @HttpCode(200)
  @ApiOperation({ summary: 'Process a signed PayOS callback idempotently' })
  @ApiResponse({ status: 200, description: 'Callback acknowledged' })
  @ApiResponse({ status: 400, description: 'Callback rejected' })
  @Public()
  public async handleWebhook(
    @Body() body: Webhook,
  ): Promise<{ message: string }> {
    return await this.bookingProcessService.handleWebhook(body);
  }

  @Post('cancel-booking')
  @Audience('client')
  @ApiOperation({
    summary: 'Cancel a booking and calculate any refund from the paid deposit',
  })
  @ApiResponse({ status: 201, type: CancelBookingResponseDto })
  @ApiResponse({
    status: 400,
    description:
      'Booking cannot be cancelled or required bank details are missing',
  })
  @ApiResponse({
    status: 404,
    description: 'Booking not found for this customer',
  })
  @ApiResponse({
    status: 502,
    description: 'Booking cancelled, PayOS link closure queued for retry',
  })
  public async cancelBooking(
    @User('id') userId: number,
    @Body() payload: CancelBookingRequestDto,
  ): Promise<CancelBookingResponseDto> {
    return await this.bookingProcessService.cancelBooking(payload, userId);
  }

  @Put('refund-account')
  @Audience('client')
  @CredentialThrottle()
  @ApiOperation({
    summary: 'Correct the refund account after an administrator asked for it',
  })
  @ApiResponse({ status: 200, description: 'Refund waits for approval again' })
  @ApiResponse({ status: 400, description: 'Bank account is not valid' })
  @ApiResponse({ status: 404, description: 'No refund for this customer' })
  @ApiResponse({ status: 409, description: 'No correction was requested' })
  public async updateRefundAccount(
    @User('id') userId: number,
    @Body() payload: UpdateRefundAccountDto,
  ) {
    return await this.bookingProcessService.updateRefundAccount(
      userId,
      payload,
    );
  }

  @Public()
  @Sse('stream')
  @ApiOperation({ summary: 'Stream payment updates to the payment owner' })
  @ApiResponse({
    status: 200,
    description: 'Payment status events',
    content: { 'text/event-stream': {} },
  })
  @ApiResponse({
    status: 403,
    description: 'Payment belongs to another customer',
  })
  public async streamPaymentStatus(
    @Query('paymentId', ParseIntPipe) paymentId: number,
    @Query('token') token?: string,
  ): Promise<Observable<MessageEvent>> {
    const session = await this.streamAuthService.verifyStreamToken(
      token,
      'client',
    );
    const ownerUserId =
      await this.bookingProcessService.getPaymentOwnerId(paymentId);
    if (ownerUserId === null || ownerUserId !== session.userId) {
      throw appError('PAYMENT_STREAM_FORBIDDEN');
    }

    const revocation$ = this.streamAuthService.createRevocationSignal(
      session.userId,
      session.jti,
    );

    const expired$ = session.expiresAt
      ? timer(new Date(session.expiresAt))
      : NEVER;

    return fromEvent(this.eventEmitter, `payment.${paymentId}`).pipe(
      map((data) => ({ data }) as MessageEvent),
      mergeWith(keepAlive()),
      takeUntil(merge(revocation$, expired$)),
    );
  }
}
