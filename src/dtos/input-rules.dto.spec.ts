import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { ChangePasswordDto } from './auth/changePassword.dto';
import { ResetPasswordDto } from './auth/forgotPassword.dto';
import {
  GetOwnerBookingsQueryDto,
  GetOwnerCalendarQueryDto,
} from './owner/owner-booking.dto';
import { AdminReportQueryDto, ReportQueryDto } from './report.dto';
import { UpdateCurrentUserRequestDto } from './user/user.dto';

const invalidFields = (dto: new () => object, input: object) =>
  validateSync(plainToInstance(dto, input)).map(({ property }) => property);

it('keeps the spaces of a password, as sign-up and sign-in do', () => {
  const change = {
    currentPassword: ' abc123 ',
    newPassword: 'xyz789 ',
    confirmPassword: 'xyz789 ',
  };
  expect(plainToInstance(ChangePasswordDto, change)).toEqual(change);
  const reset = { resetToken: 'token', password: ' xyz789' };
  expect(plainToInstance(ResetPasswordDto, reset)).toEqual(reset);
});

describe.each([
  GetOwnerBookingsQueryDto,
  GetOwnerCalendarQueryDto,
  ReportQueryDto,
  AdminReportQueryDto,
])('dates of %p', (dto) => {
  it.each(['2026-02-30', '2026-W05', '2026', '2026-12-01T10:00:00Z'])(
    'refuses %s',
    (day) => {
      expect(invalidFields(dto, { fromDate: day, toDate: day })).toEqual([
        'fromDate',
        'toDate',
      ]);
    },
  );

  it('takes calendar days, or none', () => {
    const range = { fromDate: '2028-02-29', toDate: '2028-03-01' };
    expect(invalidFields(dto, range)).toEqual([]);
    expect(invalidFields(dto, {})).toEqual([]);
  });
});

it('refuses to clear a name or phone number, but not an avatar', () => {
  expect(
    invalidFields(UpdateCurrentUserRequestDto, {
      fullName: null,
      phoneNumber: null,
      avatarUrl: null,
    }),
  ).toEqual(['fullName', 'phoneNumber']);
  expect(invalidFields(UpdateCurrentUserRequestDto, {})).toEqual([]);
});

it('checks the place filters of an admin report', () => {
  const check = (input: object) => invalidFields(AdminReportQueryDto, input);
  expect(check({ locationTypeId: '3', province: ' Hà Nội ' })).toEqual([]);
  expect(
    plainToInstance(AdminReportQueryDto, {
      locationTypeId: '3',
      province: ' Hà Nội ',
    }),
  ).toMatchObject({ locationTypeId: 3, province: 'Hà Nội' });
  for (const locationTypeId of ['0', 'a', '1.5', '2147483648'])
    expect(check({ locationTypeId })).toEqual(['locationTypeId']);
  for (const province of ['', '  ', 'x'.repeat(256), ['Hà Nội', 'Huế']])
    expect(check({ province })).toEqual(['province']);
});
