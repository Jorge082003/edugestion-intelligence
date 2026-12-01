import 'dotenv/config';
import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import pg from 'pg';

if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL no está configurado.');
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 2, ssl: process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: true } : undefined });
const directory = path.resolve('db/migrations');
const client = await pool.connect();
try {
  await client.query('SELECT pg_advisory_lock(hashtext($1))', ['edugestion-schema-migration']);
  await client.query('CREATE TABLE IF NOT EXISTS "_EduGestionMigration" ("name" TEXT PRIMARY KEY, "checksum" TEXT NOT NULL, "appliedAt" TIMESTAMPTZ NOT NULL DEFAULT now())');
  const names = (await readdir(directory, { withFileTypes: true })).filter(entry => entry.isDirectory()).map(entry => entry.name).sort();
  for (const name of names) {
    const file = path.join(directory, name, 'migration.sql');
    const sql = await readFile(file, 'utf8');
    const checksum = createHash('sha256').update(sql).digest('hex');
    const existing = await client.query('SELECT "checksum" FROM "_EduGestionMigration" WHERE "name" = $1', [name]);
    if (existing.rowCount) {
      if (existing.rows[0].checksum !== checksum) throw new Error(`La migración ${name} cambió después de aplicarse.`);
      continue;
    }
    await client.query('BEGIN');
    try {
      await client.query(sql);
      await client.query('INSERT INTO "_EduGestionMigration" ("name", "checksum") VALUES ($1, $2)', [name, checksum]);
      await client.query('COMMIT');
      console.log(`Migración aplicada: ${name}`);
    } catch (error) { await client.query('ROLLBACK'); throw error; }
  }
} finally {
  try { await client.query('SELECT pg_advisory_unlock(hashtext($1))', ['edugestion-schema-migration']); } catch {}
  client.release();
  await pool.end();
}
