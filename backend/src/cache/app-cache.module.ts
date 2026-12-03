import { Global, Module } from '@nestjs/common';
import { AppCacheService } from './app-cache.service';

/** Makes AppCacheService available in every module without importing this module again (@Global). */
@Global()
@Module({
  providers: [AppCacheService],
  exports: [AppCacheService],
})
export class AppCacheModule {}
