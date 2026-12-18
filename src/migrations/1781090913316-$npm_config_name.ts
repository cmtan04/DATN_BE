import { MigrationInterface } from 'typeorm';

export class NopLocationAvailability1781090913316 implements MigrationInterface {
  name = 'NopLocationAvailability1781090913316';

  public up(): Promise<void> {
    return Promise.resolve();
  }

  public down(): Promise<void> {
    return Promise.resolve();
  }
}
