import { Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { TicketModule } from './ticket/ticket.module';
import { RoleModule } from './role/role.module';
import { UserModule } from './user/user.module';
import { AuthModule } from './auth/auth.module';
import { ConfigModule } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AdminModule } from './admin/admin.module';
import { TelegramNotifyModule } from './telegram-notify/telegram-notify.module';
import { AppCacheModule } from './cache/app-cache.module';
import { RepairFormModule } from './repair_form/repair_form.module';

/**
 * Root module: wires together the feature modules and the MySQL connection.
 * - ConfigModule (global): loads .env so process.env / ConfigService work everywhere.
 * - TypeOrmModule: MySQL connection built from the DATABASE_* env variables.
 */
@Module({
  imports: [ConfigModule.forRoot({
      isGlobal: true,
    }),
    TypeOrmModule.forRoot({
      type: 'mysql',
      host: process.env.DATABASE_HOST,      // <- match compose
      port: Number(process.env.DATABASE_PORT ?? 3306),
      username: process.env.DATABASE_USER,
      password: process.env.DATABASE_PASSWORD,
      database: process.env.DATABASE_NAME,
      // Use class-based entities OR a safe glob
      // entities: [User, Role],
      // Auto-discover every *.entity.ts/js file in the project.
      entities: [__dirname + '/**/*.entity.{js,ts}'],
      // Auto-create/alter tables from entities. Never in production; opt-in locally via DB_SYNCHRONIZE=true.
      synchronize: process.env.NODE_ENV !== 'production' && process.env.DB_SYNCHRONIZE === 'true',
    }), AppCacheModule, TicketModule, RoleModule, UserModule, AuthModule, AdminModule, TelegramNotifyModule, RepairFormModule],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
