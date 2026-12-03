// backend/src/seeds/seed-roles.ts
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Role } from '../role/entities/role.entity';
import { RoleEnum } from '../role/entities/role.enum';

/**
 * One-off script (npm run seed:roles:dev / seed:roles): makes sure the roles USER, AGENT and ADMIN exist
 * in the database. Safe to run repeatedly; existing roles are left untouched.
 */
async function bootstrap() {
  // ใช้ ApplicationContext แทน HTTP server
  // (starts the app without an HTTP server, only to get database access)
  const app = await NestFactory.createApplicationContext(AppModule);

  // Repository for the roles table.
  const roleRepo = app.get<Repository<Role>>(getRepositoryToken(Role));

  // The roles that must exist.
  const baseRoles: RoleEnum[] = [
    RoleEnum.USER,
    RoleEnum.AGENT,
    RoleEnum.ADMIN,
  ];

  for (const name of baseRoles) {
    // The role row if it already exists.
    const existing = await roleRepo.findOne({ where: { name } });
    if (!existing) {
      // New role row to insert.
      const role = roleRepo.create({ name });
      await roleRepo.save(role);
      console.log(`✅ Created role: ${name}`);
    } else {
      console.log(`ℹ️ Role already exists: ${name}`);
    }
  }

  await app.close();
  process.exit(0);
}

bootstrap().catch((err) => {
  console.error('❌ Seed roles failed:', err);
  process.exit(1);
});
