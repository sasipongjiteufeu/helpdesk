import { Test } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { RepairFormController } from './repair_form.controller';
import { SignatureController } from './signature.controller';
import { RepairFormService } from './repair_form.service';
import { SignatureService } from './signature.service';
import { getRepositoryToken } from '@nestjs/typeorm';
import { UserSignature } from './entities/user-signature.entity';

// Smallest valid PNG (1x1) and GIF headers; SVG is text.
const PNG = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8ffff3f0005fe02fea7d6a4f50000000049454e44ae426082',
  'hex',
);
const GIF = Buffer.from('474946383961010001000000002c00000000010001000002024401003b', 'hex');
const SVG = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');

describe('Security: repair form routes', () => {
  let app: INestApplication;
  let tmp: string;
  const service = {
    getForTicket: jest.fn().mockResolvedValue({ ok: true }),
    getHistory: jest.fn().mockResolvedValue({ ok: true }),
    getVersionSignature: jest.fn(),
    createForTicket: jest.fn().mockResolvedValue({ ok: true }),
    resign: jest.fn().mockResolvedValue({ ok: true }),
    submitUserPart: jest.fn().mockResolvedValue({ ok: true }),
    createEditRequest: jest.fn().mockResolvedValue({ ok: true }),
    cancelEditRequest: jest.fn().mockResolvedValue({ ok: true }),
    approveEditRequest: jest.fn().mockResolvedValue({ ok: true }),
    rejectEditRequest: jest.fn().mockResolvedValue({ ok: true }),
  };
  const signatureRepo = {
    findOne: jest.fn().mockResolvedValue(null),
    create: jest.fn((v) => ({ ...v })),
    save: jest.fn(async (v) => ({ ...v, updatedAt: new Date() })),
  };

  const validAgent = { operatorName: 'นายช่าง', maintenanceDate: '2026-12-03', isCompleted: true, resultDetail: 'เปลี่ยนสาย LAN' };
  const validUser = { position: 'อาจารย์', department: 'คณะวิทยาศาสตร์', phoneTel: '0812345678', problemTypes: ['COMPUTER'] };
  const REQ = '3f2504e0-4f89-41d3-9a0c-0305e82c3301';

  beforeAll(async () => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sig-'));
    jest.spyOn(process, 'cwd').mockReturnValue(tmp);
    const module = await Test.createTestingModule({
      controllers: [RepairFormController, SignatureController],
      providers: [
        { provide: RepairFormService, useValue: service },
        SignatureService,
        { provide: getRepositoryToken(UserSignature), useValue: signatureRepo },
      ],
    }).compile();
    app = module.createNestApplication();
    app.use((req, _res, next) => {
      // Test-only identity fixture; never installed in the application.
      const role = req.headers['x-test-role'];
      req.isAuthenticated = () => Boolean(role);
      if (role) req.user = { id: 'fixture', roles: [{ name: role }] };
      next();
    });
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    app.setGlobalPrefix('api');
    await app.init();
  });
  afterAll(async () => {
    await app.close();
    jest.restoreAllMocks();
    fs.rmSync(tmp, { recursive: true, force: true });
  });
  beforeEach(() => jest.clearAllMocks());

  const sigFiles = () => fs.readdirSync(path.join(tmp, 'uploads', 'signatures'));

  it('blocks anonymous requests before the service', async () => {
    await request(app.getHttpServer()).get('/api/tickets/7/repair-form').expect(403);
    await request(app.getHttpServer()).get('/api/repair-form/signature').expect(403);
    expect(service.getForTicket).not.toHaveBeenCalled();
  });

  it('blocks USER from agent-only routes', async () => {
    const server = app.getHttpServer();
    await request(server).post('/api/tickets/7/repair-form').set('x-test-role', 'USER').send(validAgent).expect(403);
    await request(server).post('/api/tickets/7/repair-form/agent').set('x-test-role', 'USER').send(validAgent).expect(403);
    await request(server).post(`/api/tickets/7/repair-form/edit-requests/${REQ}/approve`).set('x-test-role', 'USER').send({}).expect(403);
    await request(server).post(`/api/tickets/7/repair-form/edit-requests/${REQ}/reject`).set('x-test-role', 'USER').send({}).expect(403);
    await request(server).post('/api/repair-form/signature').set('x-test-role', 'USER').attach('signature', PNG, 'sig.png').expect(403);
    expect(service.createForTicket).not.toHaveBeenCalled();
    expect(service.resign).not.toHaveBeenCalled();
    expect(service.approveEditRequest).not.toHaveBeenCalled();
    expect(signatureRepo.save).not.toHaveBeenCalled();
  });

  it('rejects malformed ids with 400', async () => {
    const server = app.getHttpServer();
    await request(server).get('/api/tickets/abc/repair-form').set('x-test-role', 'AGENT').expect(400);
    await request(server).post('/api/tickets/7/repair-form/edit-requests/not-a-uuid/cancel').set('x-test-role', 'USER').send({}).expect(400);
    await request(server).get('/api/tickets/7/repair-form/versions/x/signature').set('x-test-role', 'USER').expect(400);
    expect(service.getForTicket).not.toHaveBeenCalled();
    expect(service.cancelEditRequest).not.toHaveBeenCalled();
  });

  it('passes a validated, whitelisted body to the service', async () => {
    await request(app.getHttpServer())
      .post('/api/tickets/7/repair-form/user')
      .set('x-test-role', 'USER')
      .send({ ...validUser, report_id: 'evil', submittedAt: '2000-01-01', currentVersion: 99 })
      .expect(201);
    const [user, ticketId, dto] = service.submitUserPart.mock.calls[0];
    expect(user).toMatchObject({ id: 'fixture' });
    expect(ticketId).toBe(7);
    expect(dto).not.toHaveProperty('report_id');
    expect(dto).not.toHaveProperty('submittedAt');
    expect(dto).not.toHaveProperty('currentVersion');
  });

  it('rejects invalid bodies with 400', async () => {
    const server = app.getHttpServer();
    await request(server).post('/api/tickets/7/repair-form').set('x-test-role', 'AGENT')
      .send({ ...validAgent, maintenanceDate: 'tomorrow' }).expect(400);
    await request(server).post('/api/tickets/7/repair-form/edit-requests').set('x-test-role', 'USER')
      .send(validUser).expect(400); // reason missing
    expect(service.createForTicket).not.toHaveBeenCalled();
    expect(service.createEditRequest).not.toHaveBeenCalled();
  });

  it('stores a PNG signature under its SHA-256 name', async () => {
    await request(app.getHttpServer()).post('/api/repair-form/signature').set('x-test-role', 'AGENT')
      .attach('signature', PNG, 'sig.png').expect(201);
    expect(sigFiles()).toEqual([expect.stringMatching(/^[0-9a-f]{64}\.png$/)]);
    expect(signatureRepo.save).toHaveBeenCalledWith(expect.objectContaining({ mimeType: 'image/png' }));
  });

  it('rejects SVG, GIF and over-size signatures and leaves no file behind', async () => {
    const server = app.getHttpServer();
    const before = sigFiles();
    await request(server).post('/api/repair-form/signature').set('x-test-role', 'AGENT')
      .attach('signature', SVG, { filename: 'sig.png', contentType: 'image/png' }).expect(400);
    await request(server).post('/api/repair-form/signature').set('x-test-role', 'AGENT')
      .attach('signature', GIF, 'sig.gif').expect(400);
    await request(server).post('/api/repair-form/signature').set('x-test-role', 'AGENT')
      .attach('signature', Buffer.concat([PNG, Buffer.alloc(1024 * 1024 + 1)]), 'big.png').expect(413);
    expect(sigFiles()).toEqual(before);
    expect(signatureRepo.save).not.toHaveBeenCalled();
  });

  it('serves a version signature with safe headers', async () => {
    const file = path.join(tmp, 'version-sig.png');
    fs.writeFileSync(file, PNG);
    service.getVersionSignature.mockResolvedValue({ absPath: file, mimeType: 'image/png' });
    const res = await request(app.getHttpServer()).get('/api/tickets/7/repair-form/versions/2/signature')
      .set('x-test-role', 'USER').expect(200);
    expect(service.getVersionSignature).toHaveBeenCalledWith(expect.objectContaining({ id: 'fixture' }), 7, 2);
    expect(res.headers['content-type']).toBe('image/png');
    expect(res.headers['content-security-policy']).toContain('sandbox');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
  });
});
