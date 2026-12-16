import {
  Body,
  Controller,
  ForbiddenException,
  ParseIntPipe,
  Post,
  Query,
  Sse,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { ApiTags } from '@nestjs/swagger';
import { fromEvent, map, Observable, takeUntil } from 'rxjs';
import {
  CheckoutPaymentRequestDto,
  CheckoutPaymentResponseDto,
  CancelBookingRequestDto,
  CancelBookingResponseDto,
} from '@/dtos/booking-process.dto';
import { BookingProcessService } from '@/services/bookingProcess.service';
import { User } from '@/common/decorators/user.decorator';
import { Public } from '@/common/decorators/public.decorator';
import { StreamAuthService } from '@/common/jwt/stream-auth.service';
import type { Webhook } from '@payos/node';

@Controller('transactions')
@ApiTags('Transactions')
export class BookingProcessController {
  constructor(
    private readonly bookingProcessService: BookingProcessService,
    private readonly eventEmitter: EventEmitter2,
    private readonly streamAuthService: StreamAuthService,
  ) {}

  @Post('checkout')
  public async createCheckout(
    @User('id') userId: number,
    @Body() payload: CheckoutPaymentRequestDto,
  ): Promise<CheckoutPaymentResponseDto> {
    return await this.bookingProcessService.createCheckout(userId, payload);
  }

  @Post('webhook')
  @Public()
  public async handleWebhook(@Body() body: Webhook): Promise<any> {
    return await this.bookingProcessService.handleWebhook(body);
  }

  @Post('cancel-booking')
  public async cancelBooking(
    @User('id') userId: number,
    @Body() payload: CancelBookingRequestDto,
  ): Promise<CancelBookingResponseDto> {
    return await this.bookingProcessService.cancelBooking(payload, userId);
  }

  @Public()
  @Sse('stream')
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
      throw new ForbiddenException('Cannot access this payment stream');
    }

    const revocation$ = this.streamAuthService.createRevocationSignal(
      session.userId,
      session.jti,
    );

    return fromEvent(this.eventEmitter, `payment.${paymentId}`).pipe(
      takeUntil(revocation$),
      map(
        (data) =>
          ({
            data,
          }) as MessageEvent,
      ),
    );
  }
}
