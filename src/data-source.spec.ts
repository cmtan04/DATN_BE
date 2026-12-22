import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

describe('TiDB compatibility', () => {
  // TiDB has no SKIP LOCKED, shared row locks or INSERT row alias; MySQL tests cannot tell.
  it('uses no SQL that TiDB lacks', () => {
    const offenders = readdirSync(__dirname, { recursive: true })
      .map(String)
      .filter((file) => file.endsWith('.ts') && !file.endsWith('.spec.ts'))
      .filter((file) =>
        /skip_locked|pessimistic_read|pessimistic_partial_write|SKIP LOCKED|FOR SHARE|LOCK IN SHARE MODE|\?\) AS /.test(
          readFileSync(join(__dirname, file), 'utf8'),
        ),
      );
    expect(offenders).toEqual([]);
  });
});
