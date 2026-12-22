const LOCAL_HOSTS = ['localhost', '127.0.0.1', '::1'];

/** The seed scripts write to, or empty, whatever database .env points at. */
export function assertLocalDatabase(
  host = process.env.DB_HOST,
  allowRemote = process.env.SEED_ALLOW_REMOTE,
): void {
  if (allowRemote === 'true' || LOCAL_HOSTS.includes(host ?? '')) return;
  throw new Error(
    'DB_HOST is not this machine. Set SEED_ALLOW_REMOTE=true to seed it anyway.',
  );
}
