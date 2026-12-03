import { Injectable } from '@nestjs/common';

/** Root service; only provides the health-check greeting. */
@Injectable()
export class AppService {
  /** Returns the fixed string "Hello World!". */
  getHello(): string {
    return 'Hello World!';
  }
}
