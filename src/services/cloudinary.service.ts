import { Injectable } from '@nestjs/common';
import { CreateUploadSignatureRequestDto } from '@/dtos/upload.dto';
import cloudinary, {
  configureCloudinary,
} from '@common/cloudinary/cloudinary.config';
import { FileUpload } from '@/assets/interface/cloudinay.interface';
import { UploadApiOptions, UploadApiResponse } from 'cloudinary';
import { appError } from '@common/errors/app-error';

export type CloudinaryResourceType = 'image' | 'video';
export type CloudinaryUploadPurpose = 'general' | 'location';

export interface CreateUploadSignatureResponse {
  cloudName: string;
  apiKey: string;
  timestamp: number;
  signature: string;
  folder: string;
  resourceType: CloudinaryResourceType;
  uploadUrl: string;
  maxFileSize: number;
  allowedMimeTypes: string[];
}

export const MAX_IMAGE_SIZE = 10 * 1024 * 1024;
export const MAX_VIDEO_SIZE = 50 * 1024 * 1024;
export const ALLOWED_IMAGE_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
];
export const ALLOWED_VIDEO_MIME_TYPES = [
  'video/mp4',
  'video/webm',
  'video/quicktime',
];

@Injectable()
export class CloudinaryService {
  constructor() {
    configureCloudinary();
  }

  private resolveResourceType(mimetype: string): 'image' | 'video' | 'raw' {
    if (mimetype.startsWith('image/')) {
      return 'image';
    } else if (mimetype.startsWith('video/')) {
      return 'video';
    }
    return 'raw';
  }

  public async uploadMedia(file: FileUpload, folder: string): Promise<string> {
    if (!file?.buffer) {
      throw new Error('File buffer is empty');
    }
    try {
      const resourceType = this.resolveResourceType(file.mimetype);

      if (resourceType === 'raw') {
        throw new Error('Unsupported file type');
      }

      const uploadOptions: UploadApiOptions = {
        resource_type: resourceType,
        folder,
      };

      const result = await new Promise<UploadApiResponse>((resolve, reject) => {
        cloudinary.uploader
          .upload_stream(uploadOptions, (error, result) => {
            if (error) return reject(new Error(error.message));
            if (!result) return reject(new Error('Upload Failed!'));
            resolve(result);
          })
          .end(file.buffer); // Truyền dữ liệu dạng nhị phân (buffer) vào stream
      });
      if (!result.secure_url) {
        throw new Error('Upload Failed!');
      }
      return result.secure_url;
    } catch (error) {
      throw appError('UPLOAD_FAILED', undefined, { cause: error });
    }
  }

  public async deleteMedia(publicId: string): Promise<void> {
    try {
      await cloudinary.uploader.destroy(publicId, { resource_type: 'auto' });
    } catch (error) {
      throw appError('UPLOAD_DELETE_FAILED', undefined, { cause: error });
    }
  }

  public createUploadSignature(
    payload: CreateUploadSignatureRequestDto,
  ): CreateUploadSignatureResponse {
    const cloudName = this.readRequiredEnv('CLOUDINARY_CLOUD_NAME');
    const apiKey = this.readRequiredEnv('CLOUDINARY_API_KEY');
    const apiSecret = this.readRequiredEnv('CLOUDINARY_API_SECRET');
    const timestamp = Math.floor(Date.now() / 1000);
    const folder = this.resolveUploadFolder(
      payload.resourceType,
      payload.purpose,
    );
    const signature = cloudinary.utils.api_sign_request(
      {
        folder,
        timestamp,
      },
      apiSecret,
    );

    return {
      cloudName,
      apiKey,
      timestamp,
      signature,
      folder,
      resourceType: payload.resourceType,
      uploadUrl: `https://api.cloudinary.com/v1_1/${cloudName}/${payload.resourceType}/upload`,
      maxFileSize:
        payload.resourceType === 'image' ? MAX_IMAGE_SIZE : MAX_VIDEO_SIZE,
      allowedMimeTypes:
        payload.resourceType === 'image'
          ? ALLOWED_IMAGE_MIME_TYPES
          : ALLOWED_VIDEO_MIME_TYPES,
    };
  }

  public async uploadImage(file: FileUpload): Promise<string> {
    if (!file) {
      throw appError('UPLOAD_IMAGE_REQUIRED');
    }

    if (!file.mimetype.startsWith('image/')) {
      throw appError('UPLOAD_IMAGE_TYPE');
    }

    // 2. Giới hạn 10MB
    if (file.size > MAX_IMAGE_SIZE) {
      throw appError('UPLOAD_IMAGE_TOO_LARGE');
    }

    // 3. Gọi hàm Core để thực hiện upload
    const mediaUrl = await this.uploadMedia(file, file.fieldname);

    // 4. Trả về kết quả
    return mediaUrl;
  }
  public async uploadVideo(file: FileUpload): Promise<string> {
    if (!file) {
      throw appError('UPLOAD_VIDEO_REQUIRED');
    }

    if (!file.mimetype.startsWith('video/')) {
      throw appError('UPLOAD_VIDEO_TYPE');
    }

    // 2. Giới hạn 50MB
    if (file.size > MAX_VIDEO_SIZE) {
      throw appError('UPLOAD_VIDEO_TOO_LARGE');
    }

    // 3. Gọi hàm Core để thực hiện upload
    const mediaUrl = await this.uploadMedia(file, file.fieldname);

    // 4. Trả về kết quả
    return mediaUrl;
  }

  private resolveUploadFolder(
    resourceType: CloudinaryResourceType,
    purpose: CloudinaryUploadPurpose,
  ): string {
    if (purpose === 'location') {
      if (resourceType !== 'image') {
        throw appError('UPLOAD_LOCATION_IMAGE_ONLY');
      }

      return 'locations';
    }

    return resourceType;
  }

  private readRequiredEnv(name: string): string {
    const value = process.env[name];

    if (!value) {
      throw appError('COMMON_NOT_CONFIGURED', undefined, {
        cause: new Error(`${name} is not configured`),
      });
    }

    return value;
  }
}
