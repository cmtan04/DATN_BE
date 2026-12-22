import { TokenAudience } from '@/common/decorators/audience.decorator';

export interface JwtPayload {
  sub: number; // userId
  email: string;
  fullName?: string;
  status: number; // UserStatus
  role: number; // UserRole
  isEmailVerified: boolean;
  aud?: TokenAudience;
  tokenVersion?: number; // Phải khớp TBUserDefault.tokenVersion; đổi mật khẩu làm token cũ hết hiệu lực
  jti?: string; // JWT ID — dùng để blacklist khi logout
}
