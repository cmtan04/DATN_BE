import { HttpException, ValidationPipe } from '@nestjs/common';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  Equals,
  IsArray,
  IsAscii,
  IsBoolean,
  IsDate,
  IsDateString,
  IsDefined,
  IsEmail,
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsObject,
  IsString,
  IsUrl,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { VALIDATION_OPTIONS } from './validation-error';

interface Body {
  code: string;
  message: string[];
  errors: { field: string; message: string }[];
}

const refuse = async (metatype: new () => object, value: object) => {
  const error: unknown = await new ValidationPipe(VALIDATION_OPTIONS)
    .transform(value, { type: 'body', metatype })
    .catch((e: unknown) => e);
  expect(error).toBeInstanceOf(HttpException);
  return (error as HttpException).getResponse() as Body;
};

/** The message for one value that breaks one rule. */
const say = async (rule: PropertyDecorator, value: unknown) => {
  class Dto {}
  rule(Dto.prototype, 'x');
  const { errors } = await refuse(Dto, { x: value });
  expect(errors).toHaveLength(1);
  expect(errors[0].field).toBe('x');
  return errors[0].message;
};

it.each<[string, PropertyDecorator, unknown, string]>([
  ['IsNotEmpty', IsNotEmpty(), '', 'x không được để trống'],
  ['IsDefined', IsDefined(), null, 'x không được để trống'],
  ['IsEmail', IsEmail(), 'a', 'x không đúng định dạng'],
  ['IsUrl', IsUrl(), 'a', 'x phải là đường dẫn hợp lệ'],
  ['IsString', IsString(), 1, 'x phải là chuỗi ký tự'],
  ['IsInt', IsInt(), 1.5, 'x phải là số nguyên'],
  ['IsNumber', IsNumber(), 'a', 'x phải là số'],
  ['IsBoolean', IsBoolean(), 'a', 'x phải là true hoặc false'],
  ['IsDate', IsDate(), 'a', 'x phải là ngày hợp lệ'],
  ['IsDateString', IsDateString(), 'a', 'x phải là ngày hợp lệ'],
  ['IsArray', IsArray(), 'a', 'x phải là danh sách'],
  ['IsObject', IsObject(), 'a', 'x không đúng cấu trúc'],
  ['ValidateNested', ValidateNested(), 'a', 'x không đúng cấu trúc'],
  ['ArrayUnique', ArrayUnique(), [1, 1], 'x không được có mục trùng nhau'],
  ['ArrayMinSize', ArrayMinSize(2), [1], 'x phải có ít nhất 2 mục'],
  ['ArrayMaxSize', ArrayMaxSize(1), [1, 2], 'x không được quá 1 mục'],
  ['Min', Min(-1.5), -2, 'x không được nhỏ hơn -1.5'],
  ['Max', Max(5), 6, 'x không được lớn hơn 5'],
  ['MinLength', MinLength(3), 'a', 'x phải có ít nhất 3 ký tự'],
  ['MaxLength', MaxLength(3), 'abcd', 'x không được quá 3 ký tự'],
  ['Length, short', Length(2, 3), 'a', 'x phải có ít nhất 2 ký tự'],
  ['Length, long', Length(2, 3), 'abcd', 'x không được quá 3 ký tự'],
  ['Length, no string', Length(2, 3), 5, 'x phải có từ 2 đến 3 ký tự'],
  ['IsIn', IsIn(['a', 'b']), 'c', 'x phải là một trong các giá trị: a, b'],
  [
    'IsEnum',
    IsEnum({ A: 'a', B: 'b' }),
    'c',
    'x phải là một trong các giá trị: a, b',
  ],
  ['Equals', Equals(true), false, 'x phải bằng true'],
  ['Matches', Matches(/^a$/), 'b', 'x không đúng định dạng'],
  ['IsAscii', IsAscii(), 'á', 'x không được chứa dấu hoặc ký tự đặc biệt'],
  ['each', IsInt({ each: true }), ['a'], 'x phải là số nguyên'],
  ['own message', IsInt({ message: 'Chọn số đêm' }), 'a', 'Chọn số đêm'],
])('explains %s in Vietnamese', async (_, rule, value, message) => {
  expect(await say(rule, value)).toBe(message);
});

class Item {
  @IsString()
  @MaxLength(3)
  name: string;
}
class Form {
  @IsEmail()
  email: string;

  @IsInt()
  guestCount: number;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => Item)
  services: Item[];
}

it('lists every wrong field and keeps message a list', async () => {
  const body = await refuse(Form, {
    email: 'a',
    guestCount: 'b',
    services: [{ name: 'abc' }, { name: 'abcd' }],
  });
  expect(body).toEqual({
    statusCode: 400,
    error: 'Bad Request',
    code: 'COMMON_VALIDATION',
    message: [
      'Email không đúng định dạng',
      'Số khách phải là số nguyên',
      'Tên không được quá 3 ký tự',
    ],
    errors: [
      { field: 'email', message: 'Email không đúng định dạng' },
      { field: 'guestCount', message: 'Số khách phải là số nguyên' },
      { field: 'services.1.name', message: 'Tên không được quá 3 ký tự' },
    ],
  });
});

it('points at a list item that is not an object', async () => {
  const { errors } = await refuse(Form, {
    email: 'a@b.vn',
    guestCount: 1,
    services: ['a'],
  });
  expect(errors[0].field).toMatch(/^services/);
  expect(errors[0].message).toBe('services không đúng cấu trúc');
});

it('says the same thing about a field once', async () => {
  class Twice {
    @IsNotEmpty()
    @IsDefined()
    x: string;
  }
  expect((await refuse(Twice, {})).message).toEqual(['x không được để trống']);
});
