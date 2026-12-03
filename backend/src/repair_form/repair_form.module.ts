import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Ticket } from 'src/ticket/entities/ticket.entity';
import { TicketModule } from 'src/ticket/ticket.module';
import { RepairForm } from './entities/repair_form.entity';
import { RepairFormAgent } from './entities/repair_form_agent.entity';
import { RepairFormVersion } from './entities/repair-form-version.entity';
import { RepairFormEditRequest } from './entities/repair-form-edit-request.entity';
import { UserSignature } from './entities/user-signature.entity';
import { RepairFormService } from './repair_form.service';
import { RepairFormController } from './repair_form.controller';
import { SignatureService } from './signature.service';
import { SignatureController } from './signature.controller';

/** Repair forms (ใบแจ้งซ่อม) with e-signature, versions and edit requests. */
@Module({
  imports: [
    TypeOrmModule.forFeature([Ticket, RepairForm, RepairFormAgent, RepairFormVersion, RepairFormEditRequest, UserSignature]),
    TicketModule,
  ],
  controllers: [RepairFormController, SignatureController],
  providers: [RepairFormService, SignatureService],
})
export class RepairFormModule {}
