import {
  BadRequestException,
  Body,
  Controller,
  DefaultValuePipe,
  ForbiddenException,
  Get,
  MessageEvent,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  Sse,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { MAX_INT } from '@/common/validators/validators';
import {
  ApiCreatedResponse,
  ApiExtraModels,
  ApiOkResponse,
  ApiOperation,
  ApiQuery,
  ApiTags,
  getSchemaPath,
} from '@nestjs/swagger';
import {
  defer,
  filter,
  fromEvent,
  map,
  merge,
  mergeWith,
  Observable,
  switchMap,
  takeUntil,
  timer,
} from 'rxjs';
import type { TokenAudience } from '@/common/decorators/audience.decorator';
import { Public } from '@/common/decorators/public.decorator';
import { User } from '@/common/decorators/user.decorator';
import { keepAlive } from '@/utils/sse.util';
import { StreamAuthService } from '@/common/jwt/stream-auth.service';
import {
  type DeviceTokenResponseDto,
  FcmDeviceRegistrationDto,
  LegacyDeviceRegistrationDto,
  MarkAllReadResponseDto,
  NotificationListResponseDto,
  NotificationResponseDto,
  RegisterDeviceTokenDto,
} from '@/dtos/notification.dto';
import { UserDecoratorDtoResponse } from '@/dtos/user/user.dto';
import { NotificationService } from '@/services/notification.service';

@Controller('notifications')
@ApiTags('Notifications')
@ApiExtraModels(
  NotificationResponseDto,
  NotificationListResponseDto,
  FcmDeviceRegistrationDto,
  LegacyDeviceRegistrationDto,
)
export class NotificationController {
  constructor(
    private readonly notificationService: NotificationService,
    private readonly eventEmitter: EventEmitter2,
    private readonly streamAuthService: StreamAuthService,
  ) {}

  @Get('me')
  @ApiQuery({ name: 'includeUnreadCount', required: false, type: Boolean })
  @ApiQuery({
    name: 'page',
    required: false,
    type: Number,
    description: '100 newest per page',
  })
  @ApiOkResponse({
    schema: {
      oneOf: [
        {
          type: 'array',
          items: { $ref: getSchemaPath(NotificationResponseDto) },
        },
        { $ref: getSchemaPath(NotificationListResponseDto) },
      ],
    },
  })
  public async getCurrentUserNotifications(
    @User('id') userId: number,
    @User('aud') audience: TokenAudience,
    @Query('includeUnreadCount') includeUnreadCount?: string,
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page = 1,
  ): Promise<NotificationResponseDto[] | NotificationListResponseDto> {
    if (
      includeUnreadCount !== undefined &&
      includeUnreadCount !== 'true' &&
      includeUnreadCount !== 'false'
    ) {
      throw new BadRequestException('includeUnreadCount must be true or false');
    }
    if (page < 1 || page > MAX_INT)
      throw new BadRequestException('page is out of range');
    return this.notificationService.getCurrentUserNotifications(
      userId,
      audience,
      includeUnreadCount === 'true',
      page,
    );
  }

  @Post('device-token')
  @ApiOperation({ summary: 'Register or update a push device' })
  @ApiCreatedResponse({
    schema: {
      oneOf: [
        { $ref: getSchemaPath(FcmDeviceRegistrationDto) },
        { $ref: getSchemaPath(LegacyDeviceRegistrationDto) },
      ],
    },
    description:
      'FCM registration returns provider without a token. Legacy registration returns the token.',
  })
  public async registerDeviceToken(
    @User() actor: UserDecoratorDtoResponse,
    @Body() dto: RegisterDeviceTokenDto,
  ): Promise<DeviceTokenResponseDto> {
    return this.notificationService.registerDeviceToken(
      actor.id,
      dto,
      actor.aud,
      actor.role,
    );
  }

  @Public()
  @Sse('stream/:userId')
  @ApiQuery({ name: 'audience', required: false, enum: ['client', 'cms'] })
  @ApiOkResponse({
    description:
      'Each SSE data field contains a NotificationResponseDto JSON object.',
    content: { 'text/event-stream': { schema: { type: 'string' } } },
  })
  public async streamNotifications(
    @Param('userId', ParseIntPipe) userId: number,
    @Query('token') token?: string,
    @Query('audience') audience?: string,
  ): Promise<Observable<MessageEvent>> {
    if (audience !== undefined && audience !== 'client' && audience !== 'cms') {
      throw new BadRequestException('audience must be client or cms');
    }
    const session = await this.streamAuthService.verifyNotificationSession(
      token,
      audience,
    );
    if (session.userId !== userId) {
      throw new ForbiddenException('Cannot access this notification stream');
    }
    const revoked = this.streamAuthService.createRevocationSignal(
      userId,
      session.jti,
    );
    // takeUntil attaches the revocation listener before the persisted recheck.
    return defer(() =>
      this.streamAuthService.assertNotRevoked(session.jti),
    ).pipe(
      switchMap(() =>
        fromEvent<NotificationResponseDto>(
          this.eventEmitter,
          'notification.' + userId,
        ),
      ),
      filter((row) => !row.audience || row.audience === session.aud),
      map((data): MessageEvent => ({ data })),
      mergeWith(keepAlive()),
      takeUntil(merge(revoked, timer(new Date(session.expiresAt)))),
    );
  }

  @Patch('read-all')
  @ApiOperation({
    summary: 'Mark every notification of the signed-in side as read',
  })
  @ApiOkResponse({ type: MarkAllReadResponseDto })
  public async markAllCurrentUserNotificationsRead(
    @User('id') userId: number,
    @User('aud') audience: TokenAudience,
  ): Promise<MarkAllReadResponseDto> {
    return this.notificationService.markAllCurrentUserNotificationsRead(
      userId,
      audience,
    );
  }

  @Patch(':id/read')
  @ApiOkResponse({ type: NotificationResponseDto })
  public async markCurrentUserNotificationRead(
    @User('id') userId: number,
    @User('aud') audience: TokenAudience,
    @Param('id', ParseIntPipe) notificationId: number,
  ): Promise<NotificationResponseDto> {
    return this.notificationService.markCurrentUserNotificationRead(
      userId,
      notificationId,
      audience,
    );
  }
}
