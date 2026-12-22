import { plainToInstance } from 'class-transformer';
import { OtpRequestDto } from '@/dtos/OTP.dto';
import { OwnerRegisterDto } from './ownerRegister.dto';
import { SignInRequestDto } from './signIn.dto';
import { SignUpRequestDto } from './signUp.dto';
import { VerifyEmailDto } from './verifyEmail.dto';

describe('email input', () => {
  // The database may compare text case-sensitively (TiDB does by default).
  it.each([
    OtpRequestDto,
    OwnerRegisterDto,
    SignInRequestDto,
    SignUpRequestDto,
    VerifyEmailDto,
  ])('is trimmed and lowercased by %p', (dto) => {
    expect(
      plainToInstance(dto as new () => { email: string }, {
        email: '  An@Example.COM ',
      }).email,
    ).toBe('an@example.com');
  });
});
