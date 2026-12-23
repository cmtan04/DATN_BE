import { DataSource } from 'typeorm';

/** Reverts every migration newer than the named one, which stays applied. */
export async function undoDownTo(ds: DataSource, name: string): Promise<void> {
  for (;;) {
    const applied: { name: string }[] = await ds.query(
      'SELECT name FROM migrations ORDER BY id DESC',
    );
    if (!applied.some((m) => m.name.startsWith(name)))
      throw new Error(`Migration ${name} is not applied`);
    if (applied[0].name.startsWith(name)) return;
    await ds.undoLastMigration();
  }
}
