// src/notification/telegram-notify.service.ts
import { Injectable, Logger } from '@nestjs/common';
import axios, { AxiosError } from 'axios';
import { Ticket } from 'src/ticket/entities/ticket.entity';

/** Posts a message to a Telegram chat when a new ticket is created. */
@Injectable()
export class TelegramNotifyService {
  // Writes status/errors to the Nest log.
  private readonly logger = new Logger(TelegramNotifyService.name);

  // Secret token of the Telegram bot (from TELEGRAM_BOT_TOKEN).
  private readonly botToken = process.env.TELEGRAM_BOT_TOKEN;
  // Chat/group id that receives the messages (from TELEGRAM_CHAT_ID).
  private readonly chatId = process.env.TELEGRAM_CHAT_ID;
  // Base URL of the bot's API; empty when no token is configured.
  private readonly apiBase =
    this.botToken ? `https://api.telegram.org/bot${this.botToken}` : '';

  /**
   * Sends a plain-text message with the ticket number, title, detail, requester and status.
   * Skipped (with a warning) when the token or chat id is missing; send errors are logged, not thrown.
   */
  async notifyNewTicket(ticket: Ticket) {
    if (!this.botToken || !this.chatId) {
      this.logger.warn(
        'TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID not set, skipping Telegram notification',
      );
      return;
    }

    // Ticket number padded to 7 digits (e.g. 0000042).
    const ticketId = String(ticket.id).padStart(7, '0');
    // Ticket title (fallback text if missing).
    const title = ticket.title ?? '(no title)';
    // E-mail of the person who created the ticket.
    const requester = ticket.createdBy?.email ?? 'unknown';
    // Problem description.
    const detail = ticket.detail

    // ✅ SIMPLE PLAIN TEXT (no Markdown, no HTML)
    // Message body.
    const text =
      `🎫 New Helpdesk Ticket\n` +
      `ID: ${ticketId}\n` +
      `หัวข้อ: ${title}\n` +
      `รายละเอียด${detail}\n `+
      `ผู้ร้องขอ: ${requester}\n` +
      `สถานะเริ่มต้น: ${ticket.status}\n`;

    try {
      await axios.post(`${this.apiBase}/sendMessage`, {
        chat_id: this.chatId, // keep as string from env – Telegram accepts this
        text,
        // ❌ remove parse_mode for now to avoid 400 from MarkdownV2
        // parse_mode: 'MarkdownV2',
      });
    } catch (err) {
      if (axios.isAxiosError(err)) {
        const e = err as AxiosError<any>;
        this.logger.error(
          `Failed to send Telegram new-ticket notification for #${ticketId}`,
        );
        this.logger.error(
          `Telegram response: ${JSON.stringify(e.response?.data)}`,
        );
      } else {
        this.logger.error(
          `Failed to send Telegram new-ticket notification for #${ticketId}: ${String(
            err,
          )}`,
        );
      }
    }
  }
}
