import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as fs from 'fs';
import * as path from 'path';
import { User } from 'src/user/entities/user.entity';
import { UserSignature } from './entities/user-signature.entity';
import { sha256Hex } from './repair-form-integrity';

/** Folder that holds signature images (inside the persisted uploads volume). */
export function signatureDir() {
  return path.join(process.cwd(), 'uploads', 'signatures');
}

// Only these image types may be used as a signature.
const SIGNATURE_TYPES: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg' };

/** The signature an agent will apply when signing. */
export interface SigningSignature {
  fileName: string;
  mimeType: string;
  sha256: string;
}

/**
 * Agents' saved signatures. Files are content-addressed (`<sha256>.<ext>`): the same image always has the
 * same name and a file is never overwritten or deleted, so every signed version keeps its exact image.
 */
@Injectable()
export class SignatureService {
  constructor(@InjectRepository(UserSignature) private readonly signatures: Repository<UserSignature>) {}

  private findMine(userId: string) {
    return this.signatures.findOne({ where: { user: { id: userId } } });
  }

  /** Returns the absolute path of a stored signature if it exists and its bytes still match `sha256`. */
  resolveVerifiedFile(sha256: string | null | undefined, mimeType: string | null | undefined): string | null {
    const ext = mimeType ? SIGNATURE_TYPES[mimeType] : undefined;
    if (!sha256 || !/^[0-9a-f]{64}$/.test(sha256) || !ext) return null;
    const absPath = path.join(signatureDir(), `${sha256}.${ext}`);
    try {
      return sha256Hex(fs.readFileSync(absPath)) === sha256 ? absPath : null;
    } catch {
      return null;
    }
  }

  /** `{ hasSignature, updatedAt }` for the caller's own signature. */
  async getMine(user: User) {
    const row = await this.findMine(user.id);
    return { hasSignature: Boolean(row), updatedAt: row?.updatedAt ?? null };
  }

  /** The caller's own signature file, for display in the signing popup. */
  async getMineFile(user: User) {
    const row = await this.findMine(user.id);
    const absPath = row ? this.resolveVerifiedFile(row.sha256, row.mimeType) : null;
    if (!row || !absPath) throw new NotFoundException('ยังไม่มีลายเซ็น');
    return { absPath, mimeType: row.mimeType };
  }

  /** The signature to stamp on a form, or null when the agent has none (or its file is missing/altered). */
  async getForSigning(userId: string): Promise<SigningSignature | null> {
    const row = await this.findMine(userId);
    if (!row || !this.resolveVerifiedFile(row.sha256, row.mimeType)) return null;
    return { fileName: row.fileName, mimeType: row.mimeType, sha256: row.sha256 };
  }

  /**
   * Stores an uploaded (or drawn) signature as the caller's saved signature. The file was already
   * content-checked by UploadSafetyInterceptor; only PNG/JPEG are accepted here.
   */
  async saveMine(user: User, file: Express.Multer.File | undefined) {
    if (!file) throw new BadRequestException('กรุณาเลือกไฟล์ลายเซ็น');
    const ext = SIGNATURE_TYPES[file.mimetype];
    if (!ext) {
      this.removeQuietly(file.path);
      throw new BadRequestException('ลายเซ็นต้องเป็นไฟล์ PNG หรือ JPG');
    }

    const sha256 = sha256Hex(fs.readFileSync(file.path));
    const fileName = `${sha256}.${ext}`;
    const target = path.join(signatureDir(), fileName);
    if (fs.existsSync(target)) this.removeQuietly(file.path);
    else fs.renameSync(file.path, target);

    const row = (await this.findMine(user.id)) ?? this.signatures.create({ user });
    row.fileName = fileName;
    row.mimeType = file.mimetype;
    row.sha256 = sha256;
    const saved = await this.signatures.save(row);
    return { hasSignature: true, updatedAt: saved.updatedAt ?? new Date() };
  }

  private removeQuietly(filePath: string | undefined) {
    if (!filePath) return;
    try {
      fs.unlinkSync(filePath);
    } catch {
      // already gone
    }
  }
}
