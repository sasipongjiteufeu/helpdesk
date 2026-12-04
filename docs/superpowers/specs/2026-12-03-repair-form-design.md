# RepairForm (ใบแจ้งซ่อม), e-signature and printable report

## Context
The computer center uses the paper ARIT form "แบบฟอร์มการแจ้งซ่อมคอมพิวเตอร์". This feature fills it from a ticket:
- The agent records the repair result and signs it.
- The requester completes their details.
- Both can print one A4 report.

A form can't be changed after it is signed. Every change becomes a new signed version, and every version is kept with a fingerprint, so any later change to the records can be detected. Each ticket has at most one repair form.

`backend/src/repair_form/` already has a scaffold, but it cannot run yet: `RepairFormAgent` has no primary key or columns (TypeORM fails at startup), the endpoints are unguarded, the DTOs are empty and there is no migration.

**Legal note.** This is a signature image tied to the signer's login, with tamper detection. It is not a certified (CA-backed) digital signature. It covers the "linked to the signer" and "changes detectable" ideas of the Electronic Transactions Act B.E. 2544 (พ.ร.บ.ว่าด้วยธุรกรรมทางอิเล็กทรอนิกส์ พ.ศ. 2544). Whether that is enough for the university is for its legal office to confirm. A certificate-backed PDF signature could be added later.

## Flow
1. **Agent signs.** The agent clicks **แจ้งซ่อม** and fills in:
   - ชื่อเจ้าหน้าที่ (operator name, prefilled)
   - วันที่เข้าตรวจสอบเครื่องและเข้าซ่อมบำรุง (maintenance date)
   - complete / not complete
   - the detail
   - the signature: their saved one, or one they draw or upload now, which is then saved for next time

   Saving signs the form and creates **version 1**. A chat message with the link is posted to the user.
2. **User submits.** The user ticks problem types and enters position, department, mobile, extension and asset code. Submitting locks their part and creates the next version.
3. **Report.** Owner, agents on the ticket and admin can print / Save as PDF. The report prints the latest version, its number (ฉบับที่ N) and its fingerprint.
4. **User asks for a change.** The user clicks **ส่งเรื่องขอแก้ไข**, re-enters their details and gives a reason. This goes to the agent as a pending request, with a chat message. The agent sees old and new values side by side and clicks:
   - **ยืนยันการแก้ไข**: a new version is created.
   - **ไม่ยืนยัน**: optional note; the form stays as it is.

   The user is told in chat either way, and can cancel a pending request.
5. **Agent corrects their part.** The agent clicks **แก้ไขและลงนามใหม่**, edits, and signs again. This creates a new version. Old versions stay in the history.

## Decisions made by the user
- The user ticks the Section 2 problem types.
- The PDF comes from browser print of a page laid out like the ARIT form.
- The signature is set once per agent and reused on each form. It goes in the Section 3 sign box.
- The date printed under the signature is the date it was signed.
- Once signed, nobody edits in place. The agent fixes mistakes by re-signing a new version; the user goes through ส่งเรื่องขอแก้ไข.
- Who may click ยืนยันการแก้ไข / ไม่ยืนยัน: the agent who signed. If that agent is no longer on the ticket, the assigned agent or an admin.
- Keep the full history and print a fingerprint on the report.
- Approach: frozen signed versions (below).

This replaces the earlier rule that "both sides can edit until the ticket is RESOLVED".

## Approaches
| PDF | Trade-off | |
|---|---|---|
| Browser print page | Correct Thai text, no server dependency; minor browser differences | **Chosen** |
| Headless Chromium on server | Identical files; much larger Docker image | |
| Stamp text onto the original PDF | Exact look; Thai marks misplace, hand-tuned positions | |

| Integrity | Trade-off | |
|---|---|---|
| Frozen signed versions with chained SHA-256 fingerprints; the report prints from the frozen copy | Tampering is detectable and printouts can be reproduced; two extra tables | **Chosen** |
| Change log on live rows | Cheaper; the report comes from live data (including editable ticket text), so tampering is hard to prove | |
| Certified PDF signature with a CA certificate | Strongest legally; certificates, key management, server PDF; reverses the browser-print choice | Later, if the legal office requires it |

## My calls (change any before approving)

**Signing**
- A signature is required to save the agent part.
- Signature files are PNG or JPEG, at most 1 MB, and their real content is checked. Files are never overwritten or deleted, so every version keeps the image it was signed with.
- Approving a user's request does not change the Section 3 signature, which belongs to whoever did the repair. The version records the approver, and the report prints a line "แก้ไขข้อมูลผู้แจ้งตามคำขอ อนุมัติโดย … เมื่อ …".
- A requester can never approve their own request (for example, an agent who owns the ticket). In that case only the assigned agent or an admin may decide.

**Who can do what**
- Create and re-sign the agent part: ADMIN, or an AGENT who is the assignee or an active collaborator. An unassigned ticket must be taken first.
- First submission of the user part, edit requests and cancelling them: the ticket owner only.
- View and print: owner, assignee, active collaborators, admin. Other agents cannot, because the report holds phone numbers.

**Ticket status**
- A RESOLVED ticket can't get a **new** form.
- Re-signing, the user's first submission and edit requests stay possible after RESOLVED, because corrections often come after closing and every change is versioned.

**Requests**
- One pending request per form at a time.
- A reason is required (≤ 500 characters); a rejection note is optional (≤ 500).
- Re-signing while a request is pending is allowed. Approval applies the user's new values on top of the latest version.

**Form fields**
- Required from the user: position, department, at least one problem type, and at least one phone (mobile or extension). Asset code is optional. Ticking Software or Others requires its text.
- The snapshot freezes the request date, requester name and problem details (ticket title + detail) at signing time. Editing the ticket later doesn't change the report until the next version.

**Fingerprint**
- It is the SHA-256 of a canonical (sorted-key) JSON of the version number, event, actor, time, snapshot and the previous version's fingerprint. The snapshot includes the SHA-256 of the signature image.
- The server recomputes the chain on every read. If anything doesn't match, the view reports a broken chain and the report shows a red warning "ข้อมูลไม่ตรงกับที่ลงนามไว้".
- The report prints "ฉบับที่ N · รหัสตรวจสอบ" with the full 64-character code. A "ประวัติเอกสาร" list on the ticket pages shows each version's code, so a printout can be checked against the system. There is no public verification page (rule 6).

**Other**
- A ticket that has a repair form can't be deleted, not even by an admin: 409 "Ticket นี้มีใบแจ้งซ่อมที่ลงนามแล้ว ไม่สามารถลบได้". Signed records are not destroyed.
- Chat messages are posted when the form is created (to the user, with the link), when a request is made (to the agent) and when it is decided (to the user). No email or Telegram.
- The requester's signature block in Section 2 is printed completely blank (no name in the brackets), to be signed by hand. Approve/reject chat messages link to the printable report.
- Not included: automatic status change from "complete / not complete", and certified signatures.

## Backend

### Data (one migration `1782144300000-add_repair_forms.ts`, with `down`)
- **`user_signatures`**: `id`; `User_ID` (unique, FK users, cascade); `File_Name`; `Mime_Type`; `Sha256`; `Updated_at`. Files are stored in `uploads/signatures/<uuid>.<ext>`.
- **`RepairFormAgent`** (current agent part):
  - `id`, `Operator_Name`, `Maintenance_Date` (date), `Is_Completed`, `Result_Detail` (≤ 600)
  - `Signed_By` (FK users), `Signed_At`, `Signature_File`, `Signature_Mime`, `Signature_Sha256`
  - timestamps
- **`RepairForm`** (current user part):
  - `report_id`, `position`, `department`, `Phone_tel`, `teble_tel`, `asset_code`
  - `Problem_Types`, `Software_Detail`, `Other_Detail`, `Submitted_At`
  - `Current_Version` (int), `RepairFormAgent_ID` (unique FK), timestamps
- **`Ticket.RepairForm_ID`**: unique FK, ON DELETE SET NULL.
- **`repair_form_versions`** (append-only; no update or delete code path):
  - `id`, `RepairForm_ID`, `Version_No` (unique with the form)
  - `Event`: AGENT_SIGNED, USER_SUBMITTED or EDIT_APPROVED
  - `Actor_ID`, `Approved_Request_ID` (nullable)
  - `Snapshot` (JSON text), `Prev_Hash`, `Content_Hash`, `Created_at`
- **`repair_form_edit_requests`**:
  - `id`, `RepairForm_ID`, `Requested_By`, `Reason`, `Proposed` (JSON of the user fields)
  - `Status`: PENDING, APPROVED, REJECTED or CANCELLED
  - `Decided_By`, `Decision_Note`, `Decided_At`, `Result_Version_No`, `Created_at`
- In `ticket/entities/ticket.entity.ts`: name the join column `RepairForm_ID` and remove the unused `join` import. Remove the unused mongodb `UUID` imports.

### API
Every route has `AuthenticatedGuard, RolesGuard` and `@Roles`. Ticket ids go through `ParseIntPipe` and request ids through `ParseUUIDPipe`. Ownership checks are in the service.

| Route | Roles | Rule |
|---|---|---|
| `GET /repair-form/signature` | AGENT, ADMIN | own signature: `{ hasSignature, updatedAt }` |
| `GET /repair-form/signature/image` | AGENT, ADMIN | own image, `safeFileHeaders` |
| `POST /repair-form/signature` | AGENT, ADMIN | multipart `signature`, 1 file, 1 MB, PNG/JPEG only |
| `GET /tickets/:id/repair-form` | USER, AGENT, ADMIN | view: latest snapshot, version no, fingerprint, integrity, pending request, permissions |
| `GET /tickets/:id/repair-form/history` | USER, AGENT, ADMIN | versions (no, event, actor, time, fingerprint) and requests |
| `GET /tickets/:id/repair-form/versions/:no/signature` | USER, AGENT, ADMIN | the signature image of that version, viewers only |
| `POST /tickets/:id/repair-form` | AGENT, ADMIN | create and sign (409 if a form exists) |
| `POST /tickets/:id/repair-form/agent` | AGENT, ADMIN | re-sign a new version |
| `POST /tickets/:id/repair-form/user` | USER, AGENT, ADMIN | first submission; 409 if already submitted |
| `POST /tickets/:id/repair-form/edit-requests` | USER, AGENT, ADMIN | owner; 409 if one is pending |
| `POST .../edit-requests/:reqId/cancel` | USER, AGENT, ADMIN | the requester, while pending |
| `POST .../edit-requests/:reqId/approve` | AGENT, ADMIN | approver rule; creates a version |
| `POST .../edit-requests/:reqId/reject` | AGENT, ADMIN | approver rule; optional note |

- Permission helpers go in `ticket/ticket-permissions.ts`:
  - `canViewRepairForm`, `canManageRepairForm`, `canFillRepairForm`
  - `canDecideRepairEdit(user, ticket, signerId, requesterId)`, where `signerId` is the person who signed the current Section 3: if the signer is still the assignee or an active collaborator, only the signer; otherwise the assignee or an admin; never the requester.
- Every write that creates a version runs in one transaction that locks the RepairForm row (form creation locks the Ticket row). This keeps version numbers and the hash chain consistent under double clicks.
- Responses are explicit DTOs, never raw entities. File paths never leave the server.
- Chat messages reuse `TicketMessageService.createForTicket`: export it from `ticket.module.ts`, and have `RepairFormModule` import `TicketModule`. Links use `FRONTEND_URL`. If posting fails, the change stays saved and the error is logged.
- `TicketService.removeFor`: return 409 when the ticket has a repair form. Use the loaded relation; do not change the constructor (specs build it positionally).

## Frontend (all new text in Thai)
- **`lib/repairFormApi.ts`**: the calls above, `credentials: 'include'`, and `invalidateFrontendCache('/tickets/')` after mutations.
- **`components/SignaturePad.tsx`**: a canvas you draw on with mouse or finger (pointer events), with a **ล้าง** button. It exports a PNG blob. No new dependency.
- **`components/RepairFormAgentModal.tsx`**: the form fields plus a **ลายเซ็น** box. The box shows the saved signature, with **เปลี่ยนลายเซ็น** offering tabs **วาด** / **อัปโหลด**. The save button reads **บันทึกและลงนาม**. In re-sign mode it is prefilled from the latest version.
- **`components/RepairFormPanel.tsx`** (on `AgentTicketInfoPage` and `UserTicketInfoPage`) shows:
  - the version number, integrity status and summary
  - a pending request with an old-vs-new table, and **ยืนยันการแก้ไข** / **ไม่ยืนยัน** for whoever may decide
  - user buttons: **กรอกใบแจ้งซ่อม** (first time), **ส่งเรื่องขอแก้ไข**, **ยกเลิกคำขอ**
  - agent buttons: **แจ้งซ่อม**, **แก้ไขและลงนามใหม่**
  - **ดูรายงาน / พิมพ์**
  - a collapsible **ประวัติเอกสาร** list
- **`pages/RepairFormUserPage.tsx`** at `/user/ticket/:id/repair-form`: first-submission mode, or edit-request mode, which adds the reason field and the **ส่งเรื่องขอแก้ไข** button.
- **`pages/RepairFormReportPage.tsx`** at `/ticket/:id/repair-form/report`:
  - An A4 layout following the three sections of ARIT-form-PC-repair68.pdf, rendered from the latest snapshot.
  - The signature image sits in the Section 3 sign box, with `(operator name)` and `วันที่` = signed date in Buddhist era.
  - An approval line for EDIT_APPROVED versions.
  - Footer: "ฉบับที่ N · รหัสตรวจสอบ …", plus a red warning if the integrity check fails.
  - Logo `/logo-ARIT.png`; Sarabun font (add it to the Google Fonts link in `index.html`; the CSP already allows it); `@page { size: A4 }`; controls hidden in print.
  - "พิมพ์ / บันทึก PDF" waits for the fonts and the signature image, then calls `window.print()`.
- **`App.tsx`**: add the two routes. Pages use `useRequireAuth()`.
- **`TicketConversation.tsx`**: make URLs clickable only when they start with the app's own origin.

## Order of work
1. Specs first:
   - `repair_form/repair-form-security.spec.ts`: permissions, every service rule, the approver rule, the 409s, the hash chain (tamper → broken) and DTO validation
   - a controller spec: guards, roles, ParseInt/ParseUUID, whitelisting
   - a signature upload spec: rejects SVG, HTML, GIF and over-size files
2. Backend: entities and migration, permissions, DTOs, hashing helper, service, signature storage, controllers, module, ticket-delete block.
3. Frontend: API, signature pad, modal, panel, user page, report, routes, chat links.

Nothing is committed unless the user asks. The working tree already has many uncommitted changes, which will be left as they are.

## Verification
- `cd backend && npm test && npm run build`; `cd frontend && npm run build`.
- Local stack: `docker compose -f docker-compose.yml up -d --build`. Run `migration:show` first. If anything other than this migration is pending, stop and report. Otherwise run `migration:run`. Then run `node scripts/check-local-security.mjs`.
- Manual checks (needs Google login):
  - Sign with a drawn and with an uploaded signature.
  - The chat link opens the form; submit it, and it becomes locked.
  - Request a change: reject it, then request again and approve it. Versions and codes appear in history.
  - Re-sign as the agent.
  - Change a `Snapshot` value in phpMyAdmin: the report shows the red warning. Undo the change.
  - An unrelated agent gets 403.
  - Deleting a ticket that has a form gets 409.
  - The print preview fits one A4 page with the signature in the circled box.
- Production: run the migration on the server before the new backend is used. The `storage/uploads` volume already persists `uploads/signatures`.
