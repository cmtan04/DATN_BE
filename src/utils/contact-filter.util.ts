const GAP = '[\\s.()-]{0,5}';
const digits = (count: string) => `(?:${GAP}\\d){${count}}`;

const PHONE = new RegExp(
  // Not from the middle of a price: the 050 in 2.050.000.000, or 845.000.000.
  '(?<!\\d)(?<![1-9]\\d{0,2}(?:\\.\\d{3})*\\.(?=\\d{3}(?!\\d)))' +
    '(?!84\\d(?:\\.\\d{3})*\\.000(?!\\.?\\d))(?:' +
    // 0 or 84, then a mobile (9 digits) or landline (10 digits) number.
    `(?:0|(?:\\+|00)?84${GAP}0?)${GAP}(?:[35789]${digits('8')}|2${digits('9')})` +
    // Hotlines. The first four digits stand together, unlike 1.900.000.
    `|1[89]00(?!000)${digits('4,6')}` +
    ')(?!\\d)',
);
const EMAIL = /[^\s@]+@[^\s@]+\.[^\s@]{2,}/;
const LINK =
  /https?:\/\/|www\.|[a-z0-9-]+\.(?:com|vn|net|org|me|io|info)(?![\p{L}\d])|(?<![a-z0-9-])(?!tp\.)[a-z0-9-]+\.[a-z]{2,}\/\S/iu;

const DATES = [
  /(?<!\d)(?:0?[1-9]|[12]\d|3[01])([-.])(?:0?[1-9]|1[0-2])\1(?:20\d{2})(?![-.]?\d)/g,
  /(?<!\d)20\d{2}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])(?![-.]?\d)/g,
];

/**
 * The first kind of contact detail in a text, or null. Numbers written in
 * words and unknown domains without a path get through; the admin hides those.
 */
export function findContactInfo(text: string): string | null {
  const plain = text
    .normalize('NFKC')
    .replace(/\p{Cf}/gu, '')
    .replace(/\p{Pd}/gu, '-');
  const numbers = DATES.reduce(
    (rest, pattern) => rest.replace(pattern, '#'),
    plain,
  );
  if (PHONE.test(numbers)) return 'số điện thoại';
  if (EMAIL.test(plain)) return 'email';
  if (LINK.test(plain)) return 'liên kết';
  return null;
}
