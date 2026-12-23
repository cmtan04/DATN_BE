import { Transform } from 'class-transformer';
import { applyDecorators } from '@nestjs/common';
import {
  IsAscii,
  IsDateString,
  Matches,
  registerDecorator,
  ValidationOptions,
  ValidationArguments,
  ValidateBy,
  ValidateIf,
} from 'class-validator';

export const PASSWORD_REGEX = /^(?=.*[A-Za-z])(?=.*\d).+$/;
export const PASSWORD_RULE_MESSAGE =
  'Password must be at least 6 characters and contain at least one letter and one number';
export const PHONE_REGEX = /^(\+84|0)[0-9]{8,10}$/;
export const PHONE_RULE_MESSAGE = 'Phone number format is invalid';

/** Largest value a MySQL INT column holds. */
export const MAX_INT = 2_147_483_647;
/** Cleaning time between two stays: one day at most. */
export const MAX_BUFFER_MINUTES = 1440;

/** May be left out, but unlike IsOptional an explicit null is validated. */
export const OptionalNotNull = () =>
  ValidateIf((_: object, value: unknown) => value !== undefined);

/** A real calendar day, YYYY-MM-DD. MySQL refuses dates such as 2026-02-30. */
export const IsCalendarDay = () =>
  applyDecorators(
    Matches(/^\d{4}-\d{2}-\d{2}$/),
    IsDateString({ strict: true }),
  );

/** Not for passwords: sign-up and sign-in compare them exactly as typed. */
export function Trim() {
  return Transform(({ value }: { value: unknown }): unknown =>
    typeof value === 'string' ? value.trim() : value,
  );
}

/**
 * Emails are stored in lower case: the database may compare case-sensitively.
 * MySQL takes "á" for "a", so accents would make one email match another.
 */
export function NormalizeEmail() {
  return applyDecorators(
    Transform(({ value }: { value: unknown }): unknown =>
      typeof value === 'string' ? value.trim().toLowerCase() : value,
    ),
    IsAscii({ message: 'Email không được chứa dấu hoặc ký tự đặc biệt' }),
  );
}

export function IsAfter(
  property: string,
  validationOptions?: ValidationOptions,
) {
  return function (object: object, propertyName: string) {
    registerDecorator({
      name: 'isAfter',
      target: object.constructor,
      propertyName: propertyName,
      constraints: [property],
      options: validationOptions,
      validator: {
        validate(value: unknown, args: ValidationArguments) {
          const [relatedPropertyName] = args.constraints as [string];
          const obj = args.object as Record<string, unknown>;
          const relatedValue = obj[relatedPropertyName];

          // Nếu 1 trong 2 field rỗng thì bỏ qua (để @IsNotEmpty xử lý)
          if (!value || !relatedValue) return true;

          const startDate = new Date(relatedValue as string | number | Date);
          const endDate = new Date(value as string | number | Date);

          return endDate > startDate; // Trả về true nếu hợp lệ
        },
        defaultMessage(args: ValidationArguments) {
          const [relatedPropertyName] = args.constraints as [string];
          return `${args.property} phải lớn hơn hoặc bằng ${relatedPropertyName}`;
        },
      },
    });
  };
}

/** The cover is an image, and one video is enough. */
export const IsLocationMedia = () =>
  ValidateBy({
    name: 'isLocationMedia',
    validator: {
      validate: (value: unknown) => {
        if (!Array.isArray(value)) return false;
        const count = (type: string) =>
          value.filter((item: { type?: unknown } | null) => item?.type === type)
            .length;
        return count('image') >= 1 && count('video') <= 1;
      },
      defaultMessage: () => 'Cần ít nhất 1 ảnh và tối đa 1 video',
    },
  });
