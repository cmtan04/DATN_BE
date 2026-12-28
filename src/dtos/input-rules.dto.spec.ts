import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { ChangePasswordDto } from './auth/changePassword.dto';
import { ResetPasswordDto } from './auth/forgotPassword.dto';
import {
  GetOwnerBookingsQueryDto,
  GetOwnerCalendarQueryDto,
} from './owner/owner-booking.dto';
import { AdminReportQueryDto, ReportQueryDto } from './report.dto';
import { CreateLocationRequestDto } from './location/createLocation.dto';
import { UpdateLocationRequestDto } from './location/updateLocation.dto';
import {
  CreateUnlockRequestDto,
  GetUnlockRequestsDto,
  RejectUnlockRequestDto,
} from './location-unlock.dto';
import { RequestAccountUnlockDto } from './account-unlock.dto';
import { UpdateUserStatusRequestDto } from './admin/user.dto';
import { RevokeOwnerRequestDto } from './admin/owner.dto';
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

it('needs an image and takes one video at most', () => {
  const image = { type: 'image', url: 'https://example.test/a.jpg' };
  const video = { type: 'video', url: 'https://example.test/a.mp4' };
  const check = (media: unknown) =>
    invalidFields(UpdateLocationRequestDto, { media });
  expect(check([image])).toEqual([]);
  expect(check([video, image, image])).toEqual([]);
  expect(invalidFields(UpdateLocationRequestDto, {})).toEqual([]);
  for (const media of [
    [],
    [video],
    [image, video, video],
    [null],
    'x',
    Array(9).fill(image),
  ])
    expect(check(media)).toEqual(['media']);
  expect(invalidFields(CreateLocationRequestDto, { media: [video] })).toContain(
    'media',
  );
});

it('checks unlock requests and their filters', () => {
  const message = (value: unknown) =>
    invalidFields(CreateUnlockRequestDto, { message: value });
  const reason = (value: unknown) =>
    invalidFields(RejectUnlockRequestDto, { reason: value });
  expect(message(' x '.repeat(300))).toEqual([]);
  expect(reason('x'.repeat(500))).toEqual([]);
  for (const value of [undefined, '', '  ', 1, 'x'.repeat(1001)])
    expect(message(value)).toEqual(['message']);
  for (const value of [undefined, '', '  ', 1, 'x'.repeat(501)])
    expect(reason(value)).toEqual(['reason']);
  const query = (input: object) => invalidFields(GetUnlockRequestsDto, input);
  expect(query({ status: 'PENDING', page: '2', limit: '50' })).toEqual([]);
  expect(query({ status: 'pending' })).toEqual(['status']);
  expect(query({ limit: '51' })).toEqual(['limit']);
});

it('needs a reason to remove the owner role', () => {
  for (const reason of [undefined, null, '', '   ', 5, 'x'.repeat(501)])
    expect(invalidFields(RevokeOwnerRequestDto, { reason })).toEqual([
      'reason',
    ]);
  for (const reason of ['x', 'x'.repeat(500), ` ${'x'.repeat(500)} `])
    expect(invalidFields(RevokeOwnerRequestDto, { reason })).toEqual([]);
});

it('needs a reason to block an account, not to unlock it', () => {
  const check = (status: number, reason?: unknown) =>
    invalidFields(UpdateUserStatusRequestDto, { status, reason });
  for (const reason of [undefined, null, '', '   ', 5, 'x'.repeat(501)])
    expect(check(2, reason)).toEqual(['reason']);
  expect(check(2, 'x'.repeat(500))).toEqual([]);
  for (const reason of [undefined, null, '', '  ', 'x'])
    expect(check(0, reason)).toEqual([]);
  for (const reason of [0, false, 'x'.repeat(501)])
    expect(check(0, reason)).toEqual(['reason']);
});

it('takes an account unlock request with credentials and a message', () => {
  const good = { email: 'a@test.com', password: ' x ', message: ' Xin mở ' };
  const check = (extra: object) =>
    invalidFields(RequestAccountUnlockDto, { ...good, ...extra });
  expect(plainToInstance(RequestAccountUnlockDto, good)).toEqual({
    ...good,
    message: 'Xin mở',
  });
  expect(check({})).toEqual([]);
  for (const message of [undefined, '', '  ', 1, 'x'.repeat(1001)])
    expect(check({ message })).toEqual(['message']);
  expect(check({ email: 'a' })).toEqual(['email']);
  expect(check({ password: '' })).toEqual(['password']);
});
