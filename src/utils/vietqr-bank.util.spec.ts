import {
  findRefundBank,
  getBankNameByBin,
  RECEIVING_BANK_BINS,
} from './vietqr-bank.util';

describe('VietQR banks', () => {
  // https://api.vietqr.io/v2/banks, 2026-12-22. A wrong code pays a stranger.
  it.each([
    ['970427', 'VietABank'],
    ['970454', 'BVBank'],
    ['970424', 'Shinhan Bank'],
    ['970446', 'Co-opBank'],
    ['422589', 'CIMB'],
    ['970436', 'Vietcombank'],
    ['970422', 'MBBank'],
    ['970415', 'VietinBank'],
    ['970418', 'BIDV'],
    ['970407', 'Techcombank'],
    ['970405', 'Agribank'],
    ['970423', 'TPBank'],
    ['970432', 'VPBank'],
    ['970403', 'Sacombank'],
    ['970441', 'VIB'],
    ['970416', 'ACB'],
    ['970437', 'HDBank'],
    ['970443', 'SHB'],
    ['970431', 'Eximbank'],
    ['970426', 'MSB'],
    ['970440', 'SeABank'],
    ['970428', 'Nam A Bank'],
    ['970448', 'OCB'],
    ['970449', 'LPBank'],
    ['970433', 'VietBank'],
    ['970412', 'PVComBank'],
    ['970409', 'Bac A Bank'],
    ['970425', 'ABBANK'],
    ['546034', 'CAKE'],
    ['963388', 'Timo'],
  ])('%s is %s and can receive money', (bin, name) => {
    expect(getBankNameByBin(bin)).toBe(name);
    expect(RECEIVING_BANK_BINS).toContain(bin);
  });

  it.each(['970406', '970439', '970442', '970421', '970455', '970458'])(
    '%s has a name but cannot receive money',
    (bin) => {
      expect(getBankNameByBin(bin)).not.toContain('PayOS');
      expect(RECEIVING_BANK_BINS).not.toContain(bin);
    },
  );

  it('uses the code, else an exact name, and never guesses', () => {
    const find = (bankBin: string | null, bankName: string) =>
      findRefundBank({ bankBin, bankName });
    expect(find('970436', 'anything')).toEqual({ bin: '970436' });
    expect(find(null, ' mb bank ')).toEqual({ bin: '970422' });
    expect(find(null, 'Việtcombank')).toEqual({ bin: '970436' });
    expect(find(null, 'CIMB')).toEqual({ bin: '422589' });
    expect(find(null, 'VRB')).toEqual({ problem: 'BANK_UNSUPPORTED' });
    expect(find('970421', 'VRB')).toEqual({ problem: 'BANK_UNSUPPORTED' });
    expect(find(null, 'Vietcom')).toEqual({ problem: 'BANK_UNKNOWN' });
    expect(find('000000', 'ACB')).toEqual({ problem: 'BANK_UNKNOWN' });
    expect(find(null, '')).toEqual({ problem: 'BANK_UNKNOWN' });
  });
});
