import { Module } from '@nestjs/common';
import { RoleService } from './role.service';
import { RoleController } from './role.controller';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Role } from './entities/role.entity';
import { User } from 'src/user/entities/user.entity';

/** Role feature module (role assignment API for admins). */
@Module({
   imports: [
    TypeOrmModule.forFeature([Role, User]), // <-- REQUIRED for @InjectRepository(Role|User)
  ],
  controllers: [RoleController],
  providers: [RoleService],
})
export class RoleModule {}
