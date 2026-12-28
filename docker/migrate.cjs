// Applies the compiled migrations to the database named by DB_*.
const path = require('node:path');
const { DataSource } = require('typeorm');

const root = path.resolve(__dirname, '..');
const { dataSourceOptions } = require(path.join(root, 'dist/data-source.js'));

async function main() {
  const ds = await new DataSource({
    ...dataSourceOptions,
    synchronize: false,
    migrations: [path.join(root, 'dist/migrations/*.js')],
  }).initialize();
  try {
    const done = await ds.runMigrations();
    console.log(`Applied ${done.length} migration(s)`);
  } finally {
    await ds.destroy();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
