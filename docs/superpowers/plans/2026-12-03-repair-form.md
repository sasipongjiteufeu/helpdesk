# RepairForm (ใบแจ้งซ่อม) with e-signature — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Agent signs a repair result on a ticket, the requester fills their part, nothing is edited in place after signing (re-sign or approved edit request create new frozen versions with chained SHA-256 fingerprints), and both print one A4 report like the ARIT form.

**Architecture:** `backend/src/repair_form/` holds entities, a pure hashing helper (`repair-form-integrity.ts`), a pure view mapper (`repair-form.view.ts`), `RepairFormService` (all rules, transactions), `SignatureService` (per-agent saved signature files), and two controllers. Permission helpers live in `ticket/ticket-permissions.ts`. Frontend adds an API client, a signature pad, an agent modal, a panel used on both ticket pages, a user form page and a print-styled report page.

**Tech Stack:** NestJS 11, TypeORM 0.3 + MySQL, class-validator, Multer, Jest + supertest; React 19, react-router 7, Tailwind 4.

**Spec:** `docs/superpowers/specs/2026-12-03-repair-form-design.md`

## Global Constraints

- New user-facing text is Thai; backend messages that reach users are Thai (exact strings in Task 4).
- Every endpoint: `@UseGuards(AuthenticatedGuard, RolesGuard)` + `@Roles(...)`; ownership in the service.
- Every request property has class-validator decorators (global whitelist pipe).
- Frontend mutations: `credentials: 'include'`, then `invalidateFrontendCache('/tickets/')`.
- Schema only via migration `1782144300000-add_repair_forms.ts`.
- Uploads: `UploadSafetyInterceptor`, then PNG/JPEG only, ≤ 1 MB, 1 file; serve with `safeFileHeaders`; file paths never in responses.
- Limits: operatorName ≤ 120, resultDetail ≤ 600, position ≤ 120, department ≤ 160, assetCode ≤ 30, software/other detail ≤ 200, reason ≤ 500 (required), decision note ≤ 500; phones 3–11 digits after removing spaces/dashes.
- Version rows are append-only: no code path updates or deletes `repair_form_versions`.
- Do not commit. Do not change `TicketService`'s constructor.
- Baseline: 22 suites / 57 tests pass; both builds pass.

## Review Focus

1. Phone typed "081-234-5678" is accepted and stored as digits; empty extension → null. (Task 3)
2. Whitespace-only required text is rejected. (Task 3)
3. Maintenance date never shifts a day: API returns the `YYYY-MM-DD` string even if the driver returns a `Date`. (Task 4 `toDateOnly`)
4. Double click on บันทึกและลงนาม / ยืนยันการแก้ไข creates one form / one version: second create → 409, second approve → 409 (request no longer pending). (Task 5)
5. Editing a snapshot in the DB is detected: integrity becomes `BROKEN`. (Task 2)

---

### Task 1: Data model and migration
**Files:** create `repair_form/entities/repair-problem-type.enum.ts`, `repair-form-version.entity.ts`, `repair-form-edit-request.entity.ts`, `user-signature.entity.ts`, migration; modify `repair_form.entity.ts`, `repair_form_agent.entity.ts`, `ticket/entities/ticket.entity.ts`. Test: `repair_form/entities/repair-form-entities.spec.ts`.

Entities (property → DB column):
- `RepairFormAgent` (`RepairFormAgent`): `id` uuid; `operatorName`→`Operator_Name` varchar(120); `maintenanceDate`→`Maintenance_Date` date (string); `isCompleted`→`Is_Completed` boolean; `resultDetail`→`Result_Detail` text; `signedBy`→`Signed_By` ManyToOne User nullable SET NULL; `signedAt`→`Signed_At` timestamp(3); `signatureFile`→`Signature_File` varchar(255); `signatureMime`→`Signature_Mime` varchar(50); `signatureSha256`→`Signature_Sha256` char(64); `createdAt`/`updatedAt` → `Created_at`/`Updated_at`.
- `RepairForm` (`RepairForm`): `report_id` uuid; `position`, `department`, `Phone_tel`, `teble_tel`, `asset_code` nullable; `problemTypes`→`Problem_Types` simple-array; `softwareDetail`→`Software_Detail`, `otherDetail`→`Other_Detail` varchar(200) null; `submittedAt`→`Submitted_At` null; `currentVersion`→`Current_Version` int default 0; `repairformAgent` OneToOne JoinColumn `RepairFormAgent_ID`; `ticket` inverse; `versions` OneToMany; timestamps.
- `RepairFormVersion` (`repair_form_versions`): `id` uuid; `form`→`RepairForm_ID` ManyToOne (CASCADE); `versionNo`→`Version_No` int (unique with form); `event`→`Event` enum AGENT_SIGNED|USER_SUBMITTED|EDIT_APPROVED; `actor`→`Actor_ID` ManyToOne User null SET NULL; `approvedRequestId`→`Approved_Request_ID` varchar(36) null; `snapshot`→`Snapshot` longtext; `prevHash`→`Prev_Hash` char(64) null; `contentHash`→`Content_Hash` char(64); `createdAt`→`Created_at` timestamp(3).
- `RepairFormEditRequest` (`repair_form_edit_requests`): `id` uuid; `form`→`RepairForm_ID` (CASCADE); `requestedBy`→`Requested_By` User; `reason`→`Reason` text; `proposed`→`Proposed` longtext (JSON string); `status`→`Status` enum PENDING|APPROVED|REJECTED|CANCELLED default PENDING; `decidedBy`→`Decided_By` null; `decisionNote`→`Decision_Note` text null; `decidedAt`→`Decided_At` null; `resultVersionNo`→`Result_Version_No` int null; `createdAt`.
- `UserSignature` (`user_signatures`): `id` uuid; `user`→`User_ID` OneToOne unique CASCADE; `fileName`→`File_Name` varchar(255); `mimeType`→`Mime_Type` varchar(50); `sha256`→`Sha256` char(64); `updatedAt`→`Updated_at`.
- `Ticket.repair_form` → `RepairForm_ID` nullable, ON DELETE SET NULL.

- [ ] Test `builds valid metadata whose column names match the migration`: build metadata from `src/**/*.entity.ts` (if the glob loader fails under Jest, import entity classes explicitly) and assert the column names above exist. Run → FAIL → implement entities + migration (`down` reverses) → PASS; `npm run build`.

### Task 2: Integrity helper
**File:** `repair_form/repair-form-integrity.ts`; test in `repair_form/repair-form-security.spec.ts`.
- `canonicalJson(value: unknown): string` — sorted keys recursively, `Date` → ISO string.
- `sha256Hex(data: string | Buffer): string`.
- `computeVersionHash(input: { versionNo: number; event: string; actorId: string | null; createdAt: Date; snapshot: string; prevHash: string | null }): string` — `sha256Hex(canonicalJson(input))`.
- `verifyChain(versions: VersionLike[]): 'OK' | 'BROKEN'` — sorted by versionNo; each `prevHash` equals previous `contentHash` (first is null), versionNo contiguous from 1, and recomputed hash equals stored.
- [ ] Tests: canonical order independence; chain of 3 → OK; edited snapshot → BROKEN; removed middle version → BROKEN; swapped prevHash → BROKEN.

### Task 3: Permissions and DTOs
- `ticket-permissions.ts`: `canViewRepairForm`, `canManageRepairForm`, `canFillRepairForm` (table from spec) and `canDecideRepairEdit(user, ticket, signerId, requesterId)`.
- DTOs: `SaveRepairAgentDto`, `SaveRepairUserDto`, `CreateEditRequestDto extends SaveRepairUserDto { reason }`, `DecideEditRequestDto { note? }`.
- [ ] Tests: permission table (owner / primary / collab / former collab / other agent / intruder / admin); decide rule (signer on ticket → only signer; signer gone → assignee or admin; requester never); DTO valid/invalid cases including Review Focus 1–2.

### Task 4: View mapper + RepairFormService
- `repair-form.view.ts`: `toDateOnly`, `buildSnapshot(ticket, form, agent)`, `toRepairFormView(...)` producing `{ ticket, repairForm: { versionNo, contentHash, integrity, snapshot, signedAt, hasSignature, approval? } | null, pendingRequest, permissions: { canCreate, canResign, canSubmitUser, canRequestEdit, canCancelRequest, canDecide } }`.
- `RepairFormService(tickets, forms, agentParts, versions, editRequests, signatures, dataSource, ticketMessages)` with `getForTicket`, `getHistory`, `getVersionSignature`, `createForTicket`, `resign`, `submitUserPart`, `createEditRequest`, `cancelEditRequest`, `approveEditRequest`, `rejectEditRequest`.
- Messages: see spec; 404 `ยังไม่มีใบแจ้งซ่อมสำหรับ Ticket นี้`; 403 view `คุณไม่มีสิทธิ์ดูใบแจ้งซ่อมนี้`; 403 manage `เฉพาะเจ้าหน้าที่ผู้รับผิดชอบ Ticket นี้เท่านั้นที่แจ้งซ่อมได้`; 403 fill `เฉพาะผู้แจ้ง Ticket นี้เท่านั้นที่กรอกข้อมูลได้`; 400 unassigned `กรุณารับงาน Ticket นี้ก่อนแจ้งซ่อม`; 400 resolved create `Ticket นี้ปิดงานแล้ว ไม่สามารถสร้างใบแจ้งซ่อมใหม่ได้`; 409 `Ticket นี้มีใบแจ้งซ่อมแล้ว`; 400 no signature `กรุณาตั้งค่าลายเซ็นก่อนลงนาม`; 409 submitted `ส่งข้อมูลแล้ว หากต้องการแก้ไขกรุณาส่งเรื่องขอแก้ไข`; 409 pending `มีคำขอแก้ไขที่รอการยืนยันอยู่แล้ว`; 409 not pending `คำขอนี้ไม่อยู่ในสถานะรอยืนยัน`; 403 decide `คุณไม่มีสิทธิ์ยืนยันคำขอแก้ไขนี้`; phone/software/other messages.
- [ ] Tests for every rule above, plus: create writes version 1 with prevHash null and posts chat link; resign increments version and re-stamps signature; approve applies proposed fields and writes EDIT_APPROVED with `approvedRequestId`; view never contains phone of the ticket (`tel`) or file paths.

### Task 5: Signature storage + controllers + module + ticket delete block
- `SignatureService(signatures, …)`: `getMine`, `getMineFile`, `saveMine(user, file)` (PNG/JPEG only, otherwise delete file + 400 `ลายเซ็นต้องเป็นไฟล์ PNG หรือ JPG`).
- `RepairFormController` (`tickets/:ticketId/repair-form`) and `SignatureController` (`repair-form/signature`) with routes from the spec. Multer for signatures: `uploads/signatures`, `fileSize: 1 MB`, `files: 1`.
- `TicketService.removeFor`: 409 `Ticket นี้มีใบแจ้งซ่อมที่ลงนามแล้ว ไม่สามารถลบได้` when `repair_form` exists.
- [ ] Supertest spec: anonymous 403; USER on agent routes 403; bad ids 400; whitelisting; SVG / GIF / > 1 MB upload rejected. Full `npm test && npm run build`.

### Task 6: Frontend
- `lib/repairFormApi.ts`, `components/SignaturePad.tsx`, `components/RepairFormAgentModal.tsx`, `components/RepairFormPanel.tsx`, `pages/RepairFormUserPage.tsx`, `pages/RepairFormReportPage.tsx`, routes in `App.tsx`, panels in both ticket pages, Sarabun font, print CSS, own-origin links in `TicketConversation.tsx`, export `parseApiError`.
- [ ] `cd frontend && npm run build` passes.

### Task 7: Verification
- [ ] Backend tests + both builds; local stack, `migration:show` (stop if others pending), `migration:run`, `check-local-security.mjs`; manual checks from the spec (needs Google login).
