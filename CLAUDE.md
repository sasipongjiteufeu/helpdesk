# Helpdesk

A ticket system for the university computer center (Suratthani Rajabhat University / CCI). UI text is Thai, so keep new user-facing strings in Thai.

## Stack

- **backend/**: NestJS 11, TypeORM + MySQL, Passport Google OAuth, express-session stored in MySQL (`helpdesk_sessions`, see `src/auth/mysql-session.store.ts`). Global prefix `/api`.
- **frontend/**: React 19, Vite 7, Tailwind 4, react-router 7, recharts, sweetalert2. API helpers are in `src/lib/api.ts`. Pages use `useRequireAuth()` for auth.
- **Deploy**: Docker Compose (`docker-compose.yml` local, `docker-compose.server.yml` production). nginx serves the frontend.

## Commands

```bash
# backend
cd backend && npm test            # Jest unit/security tests (must pass)
cd backend && npm run build
cd backend && npm run typeorm -- migration:generate src/migrations/<name>
cd backend && npm run seed:roles:dev

# frontend (no test/lint setup; tsc in build is the check)
cd frontend && npm run build

# local stack + security smoke check
docker compose -f docker-compose.yml up -d --build
node scripts/check-local-security.mjs
```

## Domain

- Roles: `USER`, `AGENT`, `ADMIN` (`backend/src/role/entities/role.enum.ts`). A user can have several roles.
- Ticket status: `OPEN` → `IN_PROGRESS` → `RESOLVED`.
- A ticket has images, chat messages with attachments, collaborators (participants), tags, ratings and per-user read state.
- Access rules live in `backend/src/ticket/ticket-permissions.ts`:
  - **view** (`canAccessTicket`): admin, owner, assigned agent, active collaborator, or any agent
  - **act** (`canActOnTicket`): reply, status, tags. Admin, owner, assigned agent or collaborator only.
  - **manage collaborators**: only the primary assigned agent
- Notifications go out through Telegram (`telegram-notify/`) and email (`email/`).

## Rules: do not break these

1. **Every new endpoint** gets `@UseGuards(AuthenticatedGuard, RolesGuard)` and `@Roles(...)`. Do ownership/participation checks in the service using the helpers in `ticket-permissions.ts`. Don't trust the frontend.
2. **DTOs are required.** The global `ValidationPipe({ whitelist: true, transform: true })` silently strips any property without class-validator decorators.
3. **CSRF/origin.** Mutations (POST/PATCH/DELETE) must come from `FRONTEND_URL` (`originProtection` in `src/auth/security.ts`). Frontend fetches use `credentials: 'include'`.
4. **Schema changes need a migration** in `backend/src/migrations/`. `synchronize` is off in production and only on locally when `DB_SYNCHRONIZE=true`.
5. **Uploads** go through `UploadSafetyInterceptor` (signature check, 5 MB per file, max 10). Serve files only with `safeFileHeaders`. No SVG/HTML as images.
6. **Public ticket endpoints** (`GET/POST /api/tickets/public`) return only id, title, detail, status and dates. Never return user info, phone numbers or attachments there.
7. **Frontend cache.** After any mutation, call `invalidateFrontendCache('/tickets/')` (and `'/admin/stats'` if stats change).
8. **Secrets** live in ignored `.env` / `.env.production.local`. Never commit them, print them or paste them into reports.
9. **Add or adjust a spec** for permission or security changes (see the `*security*.spec.ts` files).

See `SECURITY_HARDENING.md` for current security status and the outstanding production TODOs.

## Known quirks

- `frontend/src/pages/ChooseRole.tsx` is unused: `/choose-role` redirects to `/`, but `auth.controller.ts` still redirects multi-role users to `/choose-role`.
- `canJoinTicket` always returns false (self-join was removed), but the `POST /tickets/:id/join` endpoint and `joinTicket()` client still exist.
- `api.ts` has duplicate error parsers (`parseApiError` / `readApiError`).
- `frontend/src/pages/Home.tsx.save` is a stray file.
- Ticket IDs are ints; user, message, tag and attachment IDs are strings (UUID). Route `@Param` number types rely on `transform: true`.
