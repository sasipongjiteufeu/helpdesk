import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MulterModule } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import * as fs from 'fs';
import * as path from 'path';
import { randomUUID } from 'crypto';
import { Ticket } from './entities/ticket.entity';
import { User } from 'src/user/entities/user.entity';
import { TicketService } from './ticket.service';
import { TicketController } from './ticket.controller';
import { TicketImage } from './entities/ticket-image.entity';
import { EmailService } from 'src/email/email.service';
import { TelegramNotifyModule } from 'src/telegram-notify/telegram-notify.module';
import { TicketMessage } from './entities/ticket-message.entity';
import { TicketMessageAttachment } from './entities/ticket-message-attachment.entity';
import { TicketMessageService } from './ticket-message.service';
import { TicketParticipant } from './entities/ticket-participant.entity';
import { TicketReadState } from './entities/ticket-read-state.entity';
import { TicketTag } from './entities/ticket-tag.entity';
import { TicketRating } from './entities/ticket-rating.entity';

/**
 * Ticket feature module: registers the ticket entities, the controller and services, and configures
 * Multer so uploads are saved to <working dir>/uploads/tickets under a random UUID file name.
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([
      Ticket,
      User,
      TicketImage,
      TicketMessage,
      TicketMessageAttachment,
      TicketParticipant,
      TicketReadState,
      TicketTag,
      TicketRating,
    ]),
    MulterModule.register({
      storage: diskStorage({
        // Folder where uploaded files are stored (created if missing).
        destination: (req, file, cb) => {
          const uploadPath = path.join(process.cwd(), 'uploads', 'tickets');
          fs.mkdirSync(uploadPath, { recursive: true });
          cb(null, uploadPath);
        },
        // Random file name (keeps the original extension) so uploads can never overwrite each other.
        filename: (req, file, cb) => {
          const unique = randomUUID();
          const ext = path.extname(file.originalname);
          cb(null, `${unique}${ext}`);
        },
      }),
      // Upload limits: 5 MB per file, max 10 files, 20 text fields (64 KB each), 30 parts in total.
      limits: { fileSize: 5 * 1024 * 1024, files: 10, fields: 20, fieldSize: 64 * 1024, parts: 30 },
    }),TelegramNotifyModule
  ],
  controllers: [TicketController],
  providers: [TicketService, TicketMessageService, EmailService],
  // TicketService is shared with other modules (e.g. the admin statistics).
  exports: [TicketService, TicketMessageService],
})
export class TicketModule {}
