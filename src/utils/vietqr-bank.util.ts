/** Source: https://api.vietqr.io/v2/banks (checked 2026-12-22). */
export const VIETQR_BANK_MAP: Record<string, string> = {
  '970422': 'MBBank',
  '970436': 'Vietcombank',
  '970415': 'VietinBank',
  '970418': 'BIDV',
  '970407': 'Techcombank',
  '970405': 'Agribank',
  '970423': 'TPBank',
  '970432': 'VPBank',
  '970403': 'Sacombank',
  '970441': 'VIB',
  '970416': 'ACB',
  '970437': 'HDBank',
  '970443': 'SHB',
  '970431': 'Eximbank',
  '970426': 'MSB',
  '970427': 'VietABank',
  '970440': 'SeABank',
  '970428': 'Nam A Bank',
  '970414': 'OceanBank',
  '970430': 'PGBank',
  '970439': 'PublicBank',
  '970448': 'OCB',
  '970438': 'BaoVietBank',
  '970452': 'KienLongBank',
  '970449': 'LPBank',
  '970406': 'DongA Bank',
  '970433': 'VietBank',
  '970454': 'BVBank',
  '970429': 'SCB',
  '970457': 'Woori Bank',
  '970458': 'UOB',
  '970442': 'Hong Leong',
  '970434': 'IVB',
  '970412': 'PVComBank',
  '970400': 'SaigonBank',
  '970409': 'Bac A Bank',
  '970419': 'NCB',
  '970446': 'Co-opBank',
  '970425': 'ABBANK',
  '970455': 'IBK',
  '422589': 'CIMB',
  '970424': 'Shinhan Bank',
  '970421': 'VRB',
  '546034': 'CAKE',
  '546035': 'Ubank',
  '963388': 'Timo',
  '668888': 'KBank',
  '970462': 'Kookmin Ha Noi',
  '970463': 'Kookmin HCM',
  '970444': 'CBBank',
};

/**
 * Returns the short bank name based on VietQR / Napas BIN code.
 * Falls back to "Ngân hàng liên kết PayOS" or BIN string if unknown.
 */
export function getBankNameByBin(bin?: string): string {
  if (!bin) {
    return 'Ngân hàng liên kết PayOS';
  }

  const trimmedBin = bin.trim();
  if (!VIETQR_BANK_MAP[trimmedBin]) {
    return 'Ngân hàng liên kết PayOS';
  }
  return VIETQR_BANK_MAP[trimmedBin];
}

/** `transferSupported = 0` in the VietQR list: a transfer there would fail. */
const NOT_RECEIVING = new Set([
  '970406',
  '970439',
  '970442',
  '970421',
  '970455',
  '970458',
]);

export const RECEIVING_BANK_BINS = Object.keys(VIETQR_BANK_MAP).filter(
  (bin) => !NOT_RECEIVING.has(bin),
);

const normalize = (name: string): string =>
  name
    .normalize('NFD')
    .toLowerCase()
    .replaceAll('đ', 'd')
    .replace(/[^a-z0-9]/g, '');

const BIN_BY_NAME = new Map(
  Object.entries(VIETQR_BANK_MAP).map(([bin, name]) => [normalize(name), bin]),
);

export type RefundBank =
  | { bin: string; problem?: undefined }
  | { bin?: undefined; problem: 'BANK_UNKNOWN' | 'BANK_UNSUPPORTED' };

/** Exact match only: a guessed bank would send the money to a stranger. */
export function findRefundBank(refund: {
  bankBin?: string | null;
  bankName: string;
}): RefundBank {
  const bin = refund.bankBin ?? BIN_BY_NAME.get(normalize(refund.bankName));
  if (!bin || !(bin in VIETQR_BANK_MAP)) return { problem: 'BANK_UNKNOWN' };
  if (NOT_RECEIVING.has(bin)) return { problem: 'BANK_UNSUPPORTED' };
  return { bin };
}
