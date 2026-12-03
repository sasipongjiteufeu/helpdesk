import { Controller, Get } from '@nestjs/common';
import { AppService } from './app.service';

/** Root controller (GET /api): a trivial "is the server up" endpoint. */
@Controller()
export class AppController {
  constructor(private readonly appService: AppService) {}

  /** Returns the greeting text from AppService. */
  @Get()
  getHello(): string {
    return this.appService.getHello();
  }
}
