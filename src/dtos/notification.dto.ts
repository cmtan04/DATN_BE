import { NotificationType } from '@/assets/enum/notification.enum';
import type { TokenAudience } from '@/common/decorators/audience.decorator';
import { Trim } from '@/common/validators/validators';
import {
  DEVICE_PLATFORMS,
  DEVICE_PUSH_PROVIDERS,
  type DevicePlatform,
  type DevicePushProvider,
} from '@/entities/user_device_token.entity';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsIn,
  IsNotEmpty,
  IsString,
  MaxLength,
  ValidateIf,
} from 'class-validator';

export class NotificationResponseDto {
  @ApiProperty() id: number;
  @ApiProperty() title: string;
  @ApiProperty() message: string;
  @ApiProperty() userId: number;
  @ApiProperty() isRead: boolean;
  @ApiProperty({ enum: NotificationType }) type: NotificationType;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Booking of the recipient that this is about',
  })
  bookingCode: string | null;

  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'Location to open',
  })
  locationId: number | null;

  @ApiProperty({
    enum: ['client', 'cms'],
    nullable: true,
    description: 'client: app and web. cms: CMS. null: both',
  })
  audience: TokenAudience | null;

  @ApiProperty() createdAt: Date;
  @ApiProperty() updatedAt: Date;
}

export class NotificationListResponseDto {
  @ApiProperty({ type: [NotificationResponseDto] })
  items: NotificationResponseDto[];

  @ApiProperty({ minimum: 0 })
  unreadCount: number;
}

export class MarkAllReadResponseDto {
  @ApiProperty({ minimum: 0, description: 'How many were unread until now' })
  updated: number;
}

export class RegisterDeviceTokenDto {
  @ApiProperty({
    description: 'Native push registration token',
    maxLength: 512,
  })
  @IsString()
  @Trim()
  @IsNotEmpty()
  @MaxLength(512)
  token: string;

  @ApiProperty({ enum: DEVICE_PLATFORMS, example: 'android' })
  @IsString()
  @Trim()
  @IsIn(DEVICE_PLATFORMS)
  platform: DevicePlatform;

  @ApiPropertyOptional({ enum: DEVICE_PUSH_PROVIDERS, default: 'legacy' })
  @ValidateIf((_dto: unknown, value: unknown) => value !== undefined)
  @IsIn(DEVICE_PUSH_PROVIDERS)
  provider?: DevicePushProvider;
}

class DeviceRegistrationDto {
  @ApiProperty() id: number;
  @ApiProperty() userId: number;
  @ApiProperty({ enum: DEVICE_PLATFORMS }) platform: DevicePlatform;
  @ApiProperty() createdAt: Date;
  @ApiProperty() updatedAt: Date;
}

export class LegacyDeviceRegistrationDto extends DeviceRegistrationDto {
  @ApiProperty() token: string;
}

export class FcmDeviceRegistrationDto extends DeviceRegistrationDto {
  @ApiProperty({ enum: ['fcm'] }) provider: 'fcm';
}

export type DeviceTokenResponseDto =
  | LegacyDeviceRegistrationDto
  | FcmDeviceRegistrationDto;
