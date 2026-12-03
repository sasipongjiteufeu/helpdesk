// src/email/email.service.ts
import { Injectable, Logger } from '@nestjs/common';
import * as nodemailer from 'nodemailer';
import { Ticket } from 'src/ticket/entities/ticket.entity';

/** Sends notification e-mails through an SMTP server configured with SMTP_* environment variables. */
@Injectable()
export class EmailService {
  // Writes status/errors to the Nest log.
  private readonly logger = new Logger(EmailService.name);
  // The nodemailer connection used to send mail.
  private readonly transporter: nodemailer.Transporter;

  constructor() {
    // SMTP server host name.
    const host = process.env.SMTP_HOST;
    // SMTP port (defaults to 587).
    const port = Number(process.env.SMTP_PORT || 587);
    // Login for the SMTP server.
    const user = process.env.SMTP_USER;
    const pass = process.env.SMTP_PASS;
    // Use implicit TLS only on port 465.
    const secure = port === 465; // 👈 Gmail 465 = SSL, 587 = STARTTLS

    this.logger.log(
      `Init SMTP: host=${host} port=${port} secure=${secure} user=${user}`,
    );

    this.transporter = nodemailer.createTransport({
      host,
      port,
      secure, // true for 465, false for 587
      auth: {
        user,
        pass,
      },
    });

    // Optional: check connection on startup
    this.transporter
      .verify()
      .then(() => this.logger.log('SMTP connection successful'))
      .catch(err =>
        this.logger.error('SMTP connection failed in verify()', err.stack),
      );
  }

  /**
   * Sends one e-mail to all given agent addresses announcing a new ticket (number, title, requester, detail).
   * Failures are logged, never thrown, so ticket creation is not affected.
   */
  async notifyAgentsNewTicket(agentEmails: string[], ticket: Ticket) {
    // Recipient addresses without empty values.
    const toList = agentEmails.filter(Boolean);
    if (!toList.length) {
      this.logger.warn('No AGENT emails found, skipping notification');
      return;
    }

    // Ticket number padded to 7 digits (e.g. 0000042), as shown to users.
    const paddedId = String(ticket.id).padStart(7, '0');

    // E-mail subject line (Thai).
    const subject = `มีคำร้องใหม่ #${paddedId} : ${ticket.title}`;
    // Plain-text e-mail body (Thai), one line per array item.
    const text = [
      `มีคำร้องใหม่เข้าระบบ HelpDesk`,
      ``,
      `Ticket ID: #${paddedId}`,
      `หัวข้อ: ${ticket.title}`,
      `ผู้ร้องขอ: ${ticket.createdBy?.email ?? '-'}`,
      `รายละเอียด: ${ticket.detail}`,
      `กรุณาเข้าระบบเพื่อดำเนินการ`,
    ].join('\n');

    try {
      await this.transporter.sendMail({
        from: `"SRU Helpdesk" <${process.env.SMTP_FROM || process.env.SMTP_USER}>`,
        to: toList.join(','),
        subject,
        text,
      });

      this.logger.log(
        `Sent new-ticket notification for #${paddedId} to ${toList.join(', ')}`,
      );
    } catch (err) {
      this.logger.error(
        `Failed to send new-ticket email for #${paddedId}`,
        (err as Error).stack,
      );
    }
  }
}
