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
});
