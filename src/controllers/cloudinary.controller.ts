import {
  BadRequestException,
  Body,
  Controller,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { UploadThrottle } from '@/common/throttle.config';
import {
  ALLOWED_IMAGE_MIME_TYPES,
  ALLOWED_VIDEO_MIME_TYPES,
  CloudinaryService,
  MAX_IMAGE_SIZE,
  MAX_VIDEO_SIZE,
} from '@/services/cloudinary.service';
import { CreateUploadSignatureRequestDto } from '@/dtos/upload.dto';
import type { CreateUploadSignatureResponse } from '@/services/cloudinary.service';
import { ApiTags, ApiOperation, ApiConsumes, ApiBody } from '@nestjs/swagger';

/** Refuses other file types before their content is read. */
const uploadOptions = (fileSize: number, mimeTypes: string[]) => ({
  limits: { fileSize },
  fileFilter: (
    _: unknown,
    { mimetype }: { mimetype: string },
    done: (error: Error | null, accept: boolean) => void,
  ) =>
    mimeTypes.includes(mimetype)
      ? done(null, true)
      : done(
          new BadRequestException(
            'Chỉ nhận tệp định dạng: ' + mimeTypes.join(', '),
          ),
          false,
        ),
});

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
  @UploadThrottle()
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
    FileInterceptor(
      'image',
      uploadOptions(MAX_IMAGE_SIZE, ALLOWED_IMAGE_MIME_TYPES),
    ),
  )
  async uploadImage(
    @UploadedFile() image: Express.Multer.File, // File đã được Multer phân tích
  ): Promise<string> {
    // Chuyển việc xử lý chi tiết (check size, upload) cho CloudinaryService
    return await this.cloudinaryService.uploadImage(image);
  }

  @Post('video')
  @UploadThrottle()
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
    FileInterceptor(
      'video',
      uploadOptions(MAX_VIDEO_SIZE, ALLOWED_VIDEO_MIME_TYPES),
    ),
  )
  async uploadVideo(
    @UploadedFile() video: Express.Multer.File, // File đã được Multer phân tích
  ): Promise<string> {
    // Chuyển việc xử lý chi tiết (check size, upload) cho CloudinaryService
    return await this.cloudinaryService.uploadVideo(video);
  }
}
