import {
  HttpException,
  ValidationError,
  ValidationPipeOptions,
} from '@nestjs/common';
import { appError } from './app-error';

/** What people type into forms. Other fields show their own name. */
const LABELS: Record<string, string | undefined> = {
  email: 'Email',
  password: 'Mật khẩu',
  currentPassword: 'Mật khẩu hiện tại',
  newPassword: 'Mật khẩu mới',
  confirmPassword: 'Mật khẩu xác nhận',
  otp: 'Mã OTP',
  fullName: 'Họ tên',
  phoneNumber: 'Số điện thoại',
  businessName: 'Tên cơ sở',
  businessAddress: 'Địa chỉ cơ sở',
  name: 'Tên',
  description: 'Mô tả',
  address: 'Địa chỉ',
  province: 'Tỉnh/thành',
  district: 'Quận/huyện',
  country: 'Quốc gia',
  price: 'Giá',
  hourlyPrice: 'Giá theo giờ',
  nightlyPrice: 'Giá theo đêm',
  priceUnit: 'Đơn vị giá',
  area: 'Diện tích',
  roomNumber: 'Số phòng',
  roomCount: 'Số phòng',
  guestCount: 'Số khách',
  maxGuestCount: 'Số khách tối đa',
  minHours: 'Số giờ tối thiểu',
  startDate: 'Ngày bắt đầu',
  endDate: 'Ngày kết thúc',
  startTime: 'Giờ bắt đầu',
  endTime: 'Giờ kết thúc',
  bankBin: 'Ngân hàng',
  bankName: 'Ngân hàng',
  accountNumber: 'Số tài khoản',
  accountHolder: 'Tên chủ tài khoản',
  transferReference: 'Mã giao dịch',
  rating: 'Số sao',
  comment: 'Nhận xét',
  content: 'Nội dung',
  answer: 'Câu trả lời',
  message: 'Lời nhắn',
  note: 'Ghi chú',
  reason: 'Lý do',
  rejectReason: 'Lý do từ chối',
  lockReason: 'Lý do khóa',
  cancelReason: 'Lý do hủy',
  topic: 'Chủ đề',
  bookingCode: 'Mã đặt phòng',
};

/** class-validator's own sentence: "[each value in] [nested property] x must…" */
const DEFAULT_TEXT =
  /^(?:each value in )?(?:nested property )?(?:All )?\S+ (?:elements )?((?:must|should) .+)$/s;

const RULES: [RegExp, string][] = [
  [/^should not be /, 'không được để trống'],
  [/^must be an email/, 'không đúng định dạng'],
  [/^must be a URL/, 'phải là đường dẫn hợp lệ'],
  [/^must be a string/, 'phải là chuỗi ký tự'],
  [/^must be an integer/, 'phải là số nguyên'],
  [/^must be a number/, 'phải là số'],
  [/^must be a boolean/, 'phải là true hoặc false'],
  [/^must be a (Date|valid ISO)/, 'phải là ngày hợp lệ'],
  [/^must be an array/, 'phải là danh sách'],
  [/^must be (an object|either object)/, 'không đúng cấu trúc'],
  [/^must be unique/, 'không được có mục trùng nhau'],
  [/^must not be less than (.+)/, 'không được nhỏ hơn $1'],
  [/^must not be greater than (.+)/, 'không được lớn hơn $1'],
  [
    /^must be longer than or equal to (\d+) and shorter than or equal to (\d+) .*/,
    'phải có từ $1 đến $2 ký tự',
  ],
  [/^must be longer than or equal to (\d+) .*/, 'phải có ít nhất $1 ký tự'],
  [/^must be shorter than or equal to (\d+) .*/, 'không được quá $1 ký tự'],
  [/^must contain at least (\d+) .*/, 'phải có ít nhất $1 mục'],
  [/^must contain no more than (\d+) .*/, 'không được quá $1 mục'],
  [
    /^must be one of the following values: (.*)/s,
    'phải là một trong các giá trị: $1',
  ],
  [/^must be equal to (.+)/, 'phải bằng $1'],
  [/^must match /, 'không đúng định dạng'],
  [/^must contain only ASCII/, 'không được chứa dấu hoặc ký tự đặc biệt'],
];

/** A message written in a DTO is kept. */
const translate = (field: string, text: string): string => {
  const rule = DEFAULT_TEXT.exec(text)?.[1];
  if (!rule) return text;
  const name = field.split('.').findLast((part) => !/^\d+$/.test(part))!;
  const found = RULES.find(([pattern]) => pattern.test(rule));
  // The rest of a matched sentence is English too, so only $1 and $2 survive.
  const said = found
    ? found[1].replace(
        /\$(\d)/g,
        (_, group: string) => found[0].exec(rule)![Number(group)],
      )
    : 'không hợp lệ';
  return `${LABELS[name] ?? name} ${said}`;
};

const flatten = (
  errors: ValidationError[],
  parent = '',
): { field: string; message: string }[] =>
  errors.flatMap((error) => {
    const field = parent + error.property;
    const messages = new Set(
      Object.values(error.constraints ?? {}).map((text) =>
        translate(field, text),
      ),
    );
    return [
      ...[...messages].map((message) => ({ field, message })),
      ...flatten(error.children ?? [], field + '.'),
    ];
  });

export const validationError = (found: ValidationError[]): HttpException => {
  const errors = flatten(found);
  return appError('COMMON_VALIDATION', undefined, {
    // Clients released before `errors` existed read a list from `message`.
    extra: { message: errors.map(({ message }) => message), errors },
  });
};

export const VALIDATION_OPTIONS: ValidationPipeOptions = {
  transform: true, // để dùng @Type
  whitelist: true, // để loại bỏ các thuộc tính không có trong dto
  exceptionFactory: validationError,
};
