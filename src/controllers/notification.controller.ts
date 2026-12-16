import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  Sse,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { fromEvent, map, Observable, takeUntil } from 'rxjs';
import { Public } from '@/common/decorators/public.decorator';
import { StreamAuthService } from '@/common/jwt/stream-auth.service';
import {
  DeviceTokenResponseDto,
  NotificationResponseDto,
  RegisterDeviceTokenDto,
} from '@/dtos/notification.dto';
import { NotificationService } from '@/services/notification.service';
import { User } from '@/common/decorators/user.decorator';

@Controller('notifications')
@ApiTags('Notifications')
export class NotificationController {
  constructor(
    private readonly notificationService: NotificationService,
    private readonly eventEmitter: EventEmitter2,
    private readonly streamAuthService: StreamAuthService,
  ) {}

  @Get('me')
  public async getCurrentUserNotifications(
    @User('id') userId: number,
  ): Promise<NotificationResponseDto[]> {
    return await this.notificationService.getCurrentUserNotifications(userId);
  }

  @Post('device-token')
  @ApiOperation({ summary: 'Register or update FCM device token for user' })
  public async registerDeviceToken(
    @User('id') userId: number,
    @Body() dto: RegisterDeviceTokenDto,
  ): Promise<DeviceTokenResponseDto> {
    return await this.notificationService.registerDeviceToken(userId, dto);
  }

  @Public()
  @Sse('stream/:userId')
  public async streamNotifications(
    @Param('userId', ParseIntPipe) userId: number,
    @Query('token') token?: string,
  ): Promise<Observable<MessageEvent>> {
    const session = await this.streamAuthService.verifyStreamToken(token);
    if (session.userId !== userId) {
      throw new ForbiddenException('Cannot access this notification stream');
    }

    const revocation$ = this.streamAuthService.createRevocationSignal(
      session.userId,
      session.jti,
    );

    return fromEvent(this.eventEmitter, `notification.${userId}`).pipe(
      takeUntil(revocation$),
      map(
        (data) =>
          ({
            data,
          }) as MessageEvent,
      ),
    );
  }

  @Patch(':id/read')
  public async markCurrentUserNotificationRead(
    @User('id') userId: number,
    @Param('id', ParseIntPipe) notificationId: number,
  ): Promise<NotificationResponseDto> {
    return await this.notificationService.markCurrentUserNotificationRead(
      userId,
      notificationId,
    );
  }
}
