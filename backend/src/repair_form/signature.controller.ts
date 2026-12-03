import { Controller, Get, Post, Req, Res, UploadedFiles, UseGuards, UseInterceptors } from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import express from 'express';
import { diskStorage } from 'multer';
import * as fs from 'fs';
import { randomUUID } from 'crypto';
import { AuthenticatedGuard } from 'src/auth/guards/authenticated.guard';
import { RolesGuard } from 'src/auth/guards/roles.guard';
import { Roles } from 'src/auth/decorators/roles.decorator';
import { RoleEnum } from 'src/role/entities/role.enum';
import { UploadSafetyInterceptor, safeFileHeaders } from 'src/ticket/upload-safety';
import { SignatureService, signatureDir } from './signature.service';

/** Multer settings for signature uploads: one file of at most 1 MB, temp name in the signatures folder. */
const signatureUpload = {
  storage: diskStorage({
    destination: (_req, _file, cb) => {
      const dir = signatureDir();
      fs.mkdirSync(dir, { recursive: true });
      cb(null, dir);
    },
    filename: (_req, _file, cb) => cb(null, `tmp-${randomUUID()}`),
  }),
  limits: { fileSize: 1024 * 1024, files: 1, fields: 5, fieldSize: 1024, parts: 6 },
};

/** The caller's own saved signature (agents and admins only). */
@Controller('repair-form/signature')
export class SignatureController {
  constructor(private readonly signatures: SignatureService) {}

  /** GET: whether the caller has a saved signature. */
  @Get()
  @UseGuards(AuthenticatedGuard, RolesGuard)
  @Roles(RoleEnum.AGENT, RoleEnum.ADMIN)
  getMine(@Req() req: any) {
    return this.signatures.getMine(req.user);
  }

  /** GET image: the caller's saved signature image. */
  @Get('image')
  @UseGuards(AuthenticatedGuard, RolesGuard)
  @Roles(RoleEnum.AGENT, RoleEnum.ADMIN)
  async image(@Req() req: any, @Res() res: express.Response) {
    const file = await this.signatures.getMineFile(req.user);
    safeFileHeaders(res, file.mimeType, 'signature');
    return res.sendFile(file.absPath);
  }

  /** POST: upload (or send a drawn PNG) as the caller's saved signature. Field name `signature`. */
  @Post()
  @UseGuards(AuthenticatedGuard, RolesGuard)
  @Roles(RoleEnum.AGENT, RoleEnum.ADMIN)
  @UseInterceptors(FilesInterceptor('signature', 1, signatureUpload), UploadSafetyInterceptor)
  save(@UploadedFiles() files: Express.Multer.File[], @Req() req: any) {
    return this.signatures.saveMine(req.user, files?.[0]);
  }
}
