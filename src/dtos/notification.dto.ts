import { Trim } from '@/common/validators/validators';
import {
  DEVICE_PLATFORMS,
  type DevicePlatform,
} from '@/entities/user_device_token.entity';
import { ApiProperty } from '@nestjs/swagger';
import { IsIn, IsNotEmpty, IsString, MaxLength } from 'class-validator';

export interface NotificationResponseDto {
  id: number;
  title: string;
  message: string;
  userId: number;
  isRead: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export class RegisterDeviceTokenDto {
  @ApiProperty({
    description: 'FCM/APNs device push token',
    example: 'fcm-device-token-example',
    maxLength: 512,
  })
  @IsString()
  @Trim()
  @IsNotEmpty()
  @MaxLength(512)
  token: string;

  @ApiProperty({
    description: 'Device platform',
    enum: DEVICE_PLATFORMS,
    example: 'android',
  })
  @IsString()
  @Trim()
  @IsIn(DEVICE_PLATFORMS)
  platform: DevicePlatform;
}

export interface DeviceTokenResponseDto {
  id: number;
  userId: number;
  token: string;
  platform: DevicePlatform;
  createdAt: Date;
  updatedAt: Date;
}
