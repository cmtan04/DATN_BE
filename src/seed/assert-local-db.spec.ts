import { assertLocalDatabase } from './assert-local-db';

describe('seed scripts', () => {
  it.each(['localhost', '127.0.0.1', '::1'])('run on %s', (host) => {
    expect(() => assertLocalDatabase(host, undefined)).not.toThrow();
  });

  it('refuse a remote or unknown database unless told otherwise', () => {
    expect(() => assertLocalDatabase('db.example.com', undefined)).toThrow();
    expect(() => assertLocalDatabase('', undefined)).toThrow();
    expect(() => assertLocalDatabase('db.example.com', 'true')).not.toThrow();
  });
});
