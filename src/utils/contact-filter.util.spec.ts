import { findContactInfo } from './contact-filter.util';

describe('findContactInfo', () => {
  it.each([
    '0912345678',
    'gọi 091 234 5678 nhé',
    '0912.345.678',
    '091.234.5678',
    '+84 912 345 678',
    '+840912345678',
    '0084912345678',
    '+84(0)912345678',
    '84.912.345.678',
    '(091) 234 5678',
    '0912–345–678',
    '０９１２３４５６７８',
    '0912\u200b345678',
    '+84 912.345.678',
    '(+84) 912.345.678',
    '0912 345.678',
    '09123 45.678',
    '0912  -  345678',
    '028 38.221.234',
    '1900 123.456',
    '1.0912345678',
    '028 3822 1234',
    '1900 1234',
    '18001234',
    'giá 1.500.000 gọi 0912345678',
    'ngày 05-12-2026 gọi 0912 345 678',
  ])('finds a phone number in "%s"', (text) => {
    expect(findContactInfo(text)).toBe('số điện thoại');
  });

  it.each(['a@b.com', 'viết cho ten.toi@gmail.com'])(
    'finds an email in "%s"',
    (text) => expect(findContactInfo(text)).toBe('email'),
  );

  it.each([
    'https://x.y',
    'HTTP://x.y',
    'www.abc.xyz',
    'zalo.me/091',
    'bit.ly/abc',
    'fb.gg/x',
    'stayhub.vn',
    'xem Phong.COM.',
  ])('finds a link in "%s"', (text) => {
    expect(findContactInfo(text)).toBe('liên kết');
  });

  it.each([
    '1.500.000đ',
    '2.000.000/đêm',
    '2.050.000.000 3 đêm',
    'từ 1.900.000 đến 2.500.000',
    '1800000 2 người',
    '1900000đ (2 người)',
    '1900000000',
    '18000000',
    '845.000.000 10 người',
    '843.000.000-845.000.000',
    'Phòng ở TP.HCM/HN?',
    '1.900.000 2 người',
    '1.800.000-2.500.000',
    '1.900.000.000',
    '25/12/2026',
    '05-12-2026 14:00',
    '05-12-2026 - 07-12-2026',
    '05.12.2026 10 người',
    '2026-12-03 2026-12-05',
    '10 người 2 phòng 45m2',
    'phòng tốt.Có bếp không?',
    '12h/14h',
    'Có chỗ để xe không ạ?',
  ])('lets "%s" through', (text) => {
    expect(findContactInfo(text)).toBeNull();
  });

  // Every way to put one of these separators in one or two places.
  const GAPS = [' ', '.', '-', ' - ', ') ', '. '];
  it.each(['0912345678', '84912345678', '02838221234'])(
    'finds %s however it is split',
    (phone) => {
      const missed: string[] = [];
      for (let i = phone.startsWith('84') ? 2 : 1; i < phone.length; i++)
        for (let j = i; j < phone.length; j++)
          for (const a of GAPS)
            for (const b of i === j ? [''] : GAPS) {
              const text =
                phone.slice(0, i) + a + phone.slice(i, j) + b + phone.slice(j);
              if (!findContactInfo(text)) missed.push(text);
            }
      expect(missed).toEqual([]);
    },
  );

  it('lets every pair of round prices through', () => {
    const blocked: string[] = [];
    // 5.000 to 9.985.000.000, with a second price or a number of guests after.
    for (let n = 5; n < 10_000; n += 20)
      for (const unit of [1_000, 1_000_000]) {
        const price = (n * unit).toLocaleString('de-DE');
        for (const text of [
          `${price}-${price}`,
          `${price} - ${price}`,
          `${price} 10 người`,
          `10 người ${price} 3 đêm`,
        ])
          if (findContactInfo(text)) blocked.push(text);
      }
    expect(blocked).toEqual([]);
  });
});
