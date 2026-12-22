import {
  Body,
  Controller,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  CloudinaryService,
  MAX_IMAGE_SIZE,
  MAX_VIDEO_SIZE,
} from '@/services/cloudinary.service';
import { CreateUploadSignatureRequestDto } from '@/dtos/upload.dto';
import type { CreateUploadSignatureResponse } from '@/services/cloudinary.service';
import { ApiTags, ApiOperation, ApiConsumes, ApiBody } from '@nestjs/swagger';

@ApiTags('Upload')
@Controller('upload')
export class CloudinaryController {
  constructor(private readonly cloudinaryService: CloudinaryService) {}

  @Post('signature')
  @ApiOperation({ summary: 'Create signed Cloudinary direct upload params' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['resourceType', 'purpose'],
      properties: {
        resourceType: {
          type: 'string',
          enum: ['image', 'video'],
        },
        purpose: {
          type: 'string',
          enum: ['general', 'location'],
        },
      },
    },
  })
  public createUploadSignature(
    @Body() payload: CreateUploadSignatureRequestDto,
  ): CreateUploadSignatureResponse {
    return this.cloudinaryService.createUploadSignature(payload);
  }

  @Post('image')
  @ApiOperation({ summary: 'Upload image to Cloudinary' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        image: {
          type: 'string',
          format: 'binary',
        },
      },
    },
  })
  @UseInterceptors(
    FileInterceptor('image', { limits: { fileSize: MAX_IMAGE_SIZE } }),
  )
  async uploadImage(
    @UploadedFile() image: Express.Multer.File, // File đã được Multer phân tích
  ): Promise<string> {
    // Chuyển việc xử lý chi tiết (check size, upload) cho CloudinaryService
    return await this.cloudinaryService.uploadImage(image);
  }

  @Post('video')
  @ApiOperation({ summary: 'Upload video to Cloudinary' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        video: {
          type: 'string',
          format: 'binary',
        },
      },
    },
  })
  @UseInterceptors(
    FileInterceptor('video', { limits: { fileSize: MAX_VIDEO_SIZE } }),
  )
  async uploadVideo(
    @UploadedFile() video: Express.Multer.File, // File đã được Multer phân tích
  ): Promise<string> {
    // Chuyển việc xử lý chi tiết (check size, upload) cho CloudinaryService
    return await this.cloudinaryService.uploadVideo(video);
  }
}
