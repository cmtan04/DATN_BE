import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import {
  CancelBookingRequestDto,
  CreateBookingRequestDto,
} from './booking.dto';

const invalidFields = (dto: new () => object, body: object) =>
  validateSync(plainToInstance(dto, body)).map((error) => error.property);

describe('booking input', () => {
  // Without a code the lookup matches any booking of the customer.
  it.each([
    {},
    { bookingCode: null },
    { bookingCode: ' ' },
    { bookingCode: 1 },
  ])('refuses to cancel without a booking code: %j', (body) => {
    expect(invalidFields(CancelBookingRequestDto, body)).toContain(
      'bookingCode',
    );
  });

  it('accepts a booking code', () => {
    expect(
      invalidFields(CancelBookingRequestDto, { bookingCode: 'BK123456' }),
    ).toEqual([]);
  });

  it('takes no currency other than VND', () => {
    for (const [currency, valid] of [
      ['vnd', true],
      ['VND', true],
      [undefined, true],
      ['usd', false],
      ['dollars', false],
    ] as const)
      expect(
        invalidFields(CreateBookingRequestDto, { currency }).includes(
          'currency',
        ),
      ).toBe(!valid);
  });
});
