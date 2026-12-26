import 'reflect-metadata';
import * as dotenv from 'dotenv';
import { resolve } from 'node:path';
import { DataSource } from 'typeorm';
import { InitialSchema1764400000000 } from './migrations/InitialSchema';

dotenv.config({ path: resolve(process.cwd(),'../../.env') });
dotenv.config();

export const AppDataSource = new DataSource({
  type: 'postgres',
  url: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: true } : false,
  migrations: [InitialSchema1764400000000],
  migrationsRun: false,
  logging: process.env.DB_LOGGING === 'true',
});

if (require.main === module) {
  AppDataSource.initialize()
    .then(async (dataSource) => {
      await dataSource.runMigrations();
      console.log('Database migrations applied.');
      await dataSource.destroy();
    })
    .catch((error: unknown) => {
      console.error('Database migration failed.', error);
      process.exitCode = 1;
    });
}
