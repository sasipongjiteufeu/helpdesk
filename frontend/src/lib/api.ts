// Base URL of the backend. Set VITE_API_BASE_URL at build time; defaults to http://localhost:3000.
const rawApiBase =
  (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim() ||
  'http://localhost:3000';

// Same URL without trailing slashes.
const normalizedApiBase = rawApiBase.replace(/\/+$/, '');

// Final API root, always ending in "/api" (e.g. http://localhost:3000/api). Every request is built from this.
export const API_BASE = normalizedApiBase.endsWith('/api')
  ? normalizedApiBase
  : `${normalizedApiBase}/api`;

/**
 * Reads an error response and returns a readable message: the JSON `message` (string, or array joined with
 * commas) or the raw text; `fallback` when the body is empty.
 */
export async function parseApiError(res: Response, fallback: string) {
  // Raw response body.
  const text = await res.text();
  if (!text) return fallback;
  try {
    // Body parsed as the standard Nest error shape.
    const parsed = JSON.parse(text) as { message?: string | string[] };
    if (typeof parsed.message === 'string') return parsed.message;
    if (Array.isArray(parsed.message)) return parsed.message.join(', ');
  } catch {
    // plain text response
  }
  return text;
}

/** One browser-side cached response and the time (epoch ms) it expires. */
interface FrontendCacheEntry<T> {
  value: T;
  expiresAt: number;
}

// In-memory cache of API responses (lost on page reload). key -> entry.
const frontendCache = new Map<string, FrontendCacheEntry<unknown>>();

/** JSON.stringify variant with sorted object keys, so equal objects give equal text (used for cache keys). */
function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;

  // The object viewed as key/value pairs.
  const record = value as Record<string, unknown>;
  return `{${Object.keys(record)
    .sort()
    .map((key) => `${JSON.stringify(key)}:${stableStringify(record[key])}`)
    .join(',')}}`;
}

/** Builds the cache key of a request from its HTTP method, URL and body ("METHOD:url:body"). */
export function buildFrontendCacheKey(
  url: string,
  init: Pick<RequestInit, 'method' | 'body'> = {},
) {
  return `${init.method ?? 'GET'}:${url}:${typeof init.body === 'string' ? init.body : stableStringify(init.body ?? null)}`;
}

/** Returns the cached value for `key`, or undefined when missing or expired (expired entries are removed). */
export function getFrontendCache<T>(key: string): T | undefined {
  const entry = frontendCache.get(key);
  if (!entry) return undefined;

  if (Date.now() > entry.expiresAt) {
    frontendCache.delete(key);
    return undefined;
  }

  return entry.value as T;
}

/** Stores `value` under `key` for `ttlSeconds` seconds and returns it (a ttl of 0 or less stores nothing). */
export function setFrontendCache<T>(key: string, value: T, ttlSeconds: number) {
  if (ttlSeconds <= 0) return value;
  frontendCache.set(key, {
    value,
    expiresAt: Date.now() + ttlSeconds * 1000,
  });
  return value;
}

/**
 * Clears cached responses. With no argument everything is cleared; otherwise every entry whose key contains
 * `prefix` (e.g. '/tickets/') is removed. Call it after any change so lists are not stale.
 */
export function invalidateFrontendCache(prefix?: string) {
  if (!prefix) {
    frontendCache.clear();
    return;
  }

  for (const key of frontendCache.keys()) {
    if (key.includes(prefix)) {
      frontendCache.delete(key);
    }
  }
}

/**
 * fetch() + JSON parse with a short browser cache. Returns { data, fromCache }; throws Error when the
 * response is not OK. `ttlSeconds` (default 15) is how long the result may be reused.
 */
export async function cachedJsonFetch<T>(
  url: string,
  init: RequestInit = {},
  ttlSeconds = 15,
): Promise<{ data: T; fromCache: boolean }> {
  // Cache key for this request.
  const key = buildFrontendCacheKey(url, init);
  // Previously stored result, if still valid.
  const cached = getFrontendCache<T>(key);
  if (cached !== undefined) {
    return { data: cached, fromCache: true };
  }

  const res = await fetch(url, init);
  if (!res.ok) {
    throw new Error(`Request failed (${res.status})`);
  }

  // Parsed response body.
  const data = (await res.json()) as T;
  setFrontendCache(key, data, ttlSeconds);
  return { data, fromCache: false };
}

/** The three roles (same values as the backend RoleEnum). */
export type RoleEnum = 'USER' | 'AGENT' | 'ADMIN';

/** A user as returned by the API. */
export interface User {
  id: string;
  email: string;
  name?: string | null;
  avatarUrl?: string | null;
  roles?: { name?: RoleEnum }[]; // adjust to your backend
}

/** A file attached to a chat message; `url` is where it can be downloaded. */
export interface TicketMessageAttachment {
  id: string;
  originalName: string;
  filename?: string;
  mimeType: string;
  size: number;
  url: string;
}

/** Standard paged list response: the items of this page plus paging info. */
export interface PaginatedResponse<T> {
  items: T[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

/** Options for loading chat messages (all optional). */
export interface ListTicketMessagesPayload {
  page?: number;
  limit?: number;
  search?: string;
  sort?: 'ASC' | 'DESC';
}

/** Paging options for listing a message's attachments. */
export interface ListMessageAttachmentsPayload {
  page?: number;
  limit?: number;
}

/** A collaborating agent on a ticket. */
export interface TicketParticipant {
  id: string;
  agent: Pick<User, 'id' | 'name' | 'email' | 'avatarUrl'> | null;
  joinedAt: string;
  isPrimary: boolean;
}

/** Response of the participants list: collaborators plus the primary assigned agent. */
export interface TicketParticipantsResponse {
  items: TicketParticipant[];
  primaryAgent: Pick<User, 'id' | 'name' | 'email' | 'avatarUrl'> | null;
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

/** One chat message with its sender and attachments. */
export interface TicketMessage {
  id: string;
  message: string | null;
  createdAt: string;
  updatedAt?: string;
  sender: Omit<User, 'roles'> & { roles?: RoleEnum[] };
  attachments: TicketMessageAttachment[];
}

/** Unread-message info the backend adds to each ticket in lists. */
export interface TicketUnreadMeta {
  unreadMessageCount?: number;
  hasUnreadMessages?: boolean;
  lastMessageAt?: string | null;
}

/** A label on a ticket; `canDelete` says whether the current user may delete it. */
export interface TicketTag {
  id: string;
  name: string;
  displayName?: string;
  createdAt: string;
  createdBy?: Pick<User, 'id' | 'name' | 'email'> | null;
  canDelete?: boolean;
}

/** A satisfaction rating (1-5 stars + optional comment) of a ticket. */
export interface TicketRating {
  id: number;
  rating: number;
  comment?: string | null;
  createdAt: string;
  updatedAt: string;
  user?: Pick<User, 'id' | 'name' | 'email'> | null;
}

/** Data sent when submitting a rating. */
export interface SubmitTicketRatingPayload {
  rating: number;
  comment?: string;
}

/** Fetches the current user from /auth/me. Returns the JSON, or null when not logged in or on any error. */
export async function me() {
  const res = await fetch(`${API_BASE}/auth/me`, { credentials: 'include' });
  if (res.ok) return res.json();
  if (res.status === 401 || res.status === 403) return null;
  return null;
}

/** True when the user has at least one of the `required` roles (false for a missing user). */
export function hasAnyRole(user: User | null, required: RoleEnum[]): boolean {
  if (!user?.roles?.length) return false;
  // The user's role names.
  const names = user.roles.map(r => r?.name).filter(Boolean) as RoleEnum[];
  return required.some(r => names.includes(r));
}

/** Loads a page of chat messages (defaults: page 1, 50 per page, no search, oldest first). Throws on failure. */
export async function postTicketMessagesList(
  ticketId: string | number,
  payload: ListTicketMessagesPayload = {},
) {
  const res = await fetch(`${API_BASE}/tickets/${ticketId}/messages/list`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      page: payload.page ?? 1,
      limit: payload.limit ?? 50,
      search: payload.search ?? '',
      sort: payload.sort ?? 'ASC',
    }),
  });

  if (!res.ok) {
    throw new Error(`Failed to load messages (${res.status})`);
  }

  return res.json() as Promise<PaginatedResponse<TicketMessage>>;
}

/** Sends a chat message; `formData` holds `message` text and/or `attachments` files. Throws on failure and refreshes cached ticket data. */
export async function createTicketMessage(
  ticketId: string | number,
  formData: FormData,
) {
  const res = await fetch(`${API_BASE}/tickets/${ticketId}/messages`, {
    method: 'POST',
    credentials: 'include',
    body: formData,
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(text || `Failed to send message (${res.status})`);
  }

  invalidateFrontendCache('/tickets/');
  return res.json() as Promise<TicketMessage>;
}

/** Tells the backend the user has read the conversation (clears the unread badge). */
export async function markTicketMessagesAsRead(ticketId: string | number) {
  const res = await fetch(`${API_BASE}/tickets/${ticketId}/messages/read`, {
    method: 'POST',
    credentials: 'include',
  });

  if (!res.ok) {
    throw new Error(`Failed to mark messages as read (${res.status})`);
  }

  invalidateFrontendCache('/tickets/');
  return res.json() as Promise<{
    success: boolean;
    ticketId: number;
    lastReadAt: string;
    lastReadMessageId?: string | null;
  }>;
}

/** Builds the download URL of a message attachment (no request is made). */
export function getAttachmentUrl(
  ticketId: string | number,
  messageId: string,
  attachmentId: string,
) {
  return `${API_BASE}/tickets/${ticketId}/messages/${messageId}/attachments/${attachmentId}`;
}

/** Loads a page of one message's attachments (defaults: page 1, 20 per page). */
export async function postTicketMessageAttachmentsList(
  ticketId: string | number,
  messageId: string,
  payload: ListMessageAttachmentsPayload = {},
) {
  const res = await fetch(
    `${API_BASE}/tickets/${ticketId}/messages/${messageId}/attachments/list`,
    {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        page: payload.page ?? 1,
        limit: payload.limit ?? 20,
      }),
    },
  );

  if (!res.ok) {
    throw new Error(`Failed to load attachments (${res.status})`);
  }

  return res.json() as Promise<PaginatedResponse<TicketMessageAttachment>>;
}

/** Asks to join a ticket. The backend always refuses (collaborators must be added by the assigned agent), so this throws with that message. */
export async function joinTicket(ticketId: string | number) {
  const res = await fetch(`${API_BASE}/tickets/${ticketId}/join`, {
    method: 'POST',
    credentials: 'include',
  });

  if (!res.ok) {
    throw new Error(await parseApiError(res, `Failed to join ticket (${res.status})`));
  }

  invalidateFrontendCache('/tickets/');
  return res.json() as Promise<{
    success: boolean;
    message: string;
    ticketId: number;
    agentId: string;
    joinedAt: string;
  }>;
}

/** An agent that can be chosen as a collaborator. */
export interface AgentUserOption {
  id: string;
  email: string;
  name?: string | null;
  roles: RoleEnum[];
}

/** Lists users with the AGENT role, optionally filtered by name/e-mail text. */
export async function fetchAgentUsers(search?: string) {
  // Query string with the encoded search text, or empty.
  const qs = search?.trim() ? `?search=${encodeURIComponent(search.trim())}` : '';
  const res = await fetch(`${API_BASE}/users/agents${qs}`, {
    credentials: 'include',
  });

  if (!res.ok) {
    throw new Error(await parseApiError(res, `Failed to load agents (${res.status})`));
  }

  return res.json() as Promise<AgentUserOption[]>;
}

/** Adds collaborating agents to a ticket (assigned agent only). Sends one `agentId` or a list `agentIds`. */
export async function addTicketAgents(ticketId: string | number, agentIds: string[]) {
  // Request body: single-agent form when only one id is given.
  const body =
    agentIds.length === 1 ? { agentId: agentIds[0] } : { agentIds };

  const res = await fetch(`${API_BASE}/tickets/${ticketId}/agents`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    throw new Error(await parseApiError(res, `Failed to add collaborators (${res.status})`));
  }

  invalidateFrontendCache('/tickets/');
  return res.json() as Promise<{
    success: boolean;
    added: TicketParticipant[];
  }>;
}

/** Removes a collaborator from a ticket (assigned agent only). */
export async function removeTicketAgent(ticketId: string | number, agentId: string) {
  const res = await fetch(`${API_BASE}/tickets/${ticketId}/agents/${agentId}`, {
    method: 'DELETE',
    credentials: 'include',
  });

  if (!res.ok) {
    throw new Error(await parseApiError(res, `Failed to remove collaborator (${res.status})`));
  }

  invalidateFrontendCache('/tickets/');
  return res.json() as Promise<{ success: boolean; message: string }>;
}

/** The current agent leaves a ticket they collaborate on. */
export async function leaveTicket(
  ticketId: string | number,
  payload: { agentId?: string } = {},
) {
  const res = await fetch(`${API_BASE}/tickets/${ticketId}/leave`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(text || `Failed to leave ticket (${res.status})`);
  }

  invalidateFrontendCache('/tickets/');
  return res.json() as Promise<{ success: boolean; message: string }>;
}

/** Loads a page of a ticket's collaborators and its primary agent. */
export async function postTicketParticipantsList(
  ticketId: string | number,
  payload: { page?: number; limit?: number } = {},
) {
  const res = await fetch(`${API_BASE}/tickets/${ticketId}/participants/list`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      page: payload.page ?? 1,
      limit: payload.limit ?? 50,
    }),
  });

  if (!res.ok) {
    throw new Error(`Failed to load participants (${res.status})`);
  }

  return res.json() as Promise<TicketParticipantsResponse>;
}

/** Loads a page of a ticket's tags (staff only). */
export async function postTicketTagsList(
  ticketId: string | number,
  payload: { page?: number; limit?: number } = {},
) {
  const res = await fetch(`${API_BASE}/tickets/${ticketId}/tags/list`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      page: payload.page ?? 1,
      limit: payload.limit ?? 50,
    }),
  });

  if (!res.ok) {
    throw new Error(`Failed to load ticket tags (${res.status})`);
  }

  return res.json() as Promise<PaginatedResponse<TicketTag>>;
}

/** Adds a tag to a ticket (staff only). */
export async function createTicketTag(ticketId: string | number, name: string) {
  const res = await fetch(`${API_BASE}/tickets/${ticketId}/tags`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name }),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(text || `Failed to create ticket tag (${res.status})`);
  }

  invalidateFrontendCache('/tickets/');
  return res.json() as Promise<TicketTag>;
}

/** Deletes a tag (its creator or an admin). */
export async function deleteTicketTag(ticketId: string | number, tagId: string) {
  const res = await fetch(`${API_BASE}/tickets/${ticketId}/tags/${tagId}`, {
    method: 'DELETE',
    credentials: 'include',
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(text || `Failed to delete ticket tag (${res.status})`);
  }

  invalidateFrontendCache('/tickets/');
  return res.json() as Promise<{ success: boolean }>;
}

/** Same job as parseApiError (duplicate): turns an error response into a readable message. */
async function readApiError(res: Response, fallback: string) {
  // Raw response body.
  const text = await res.text();
  if (!text) return fallback;
  try {
    const parsed = JSON.parse(text) as { message?: string | string[] };
    if (Array.isArray(parsed.message)) return parsed.message.join(', ');
    return parsed.message || fallback;
  } catch {
    return text;
  }
}

/** Loads the current user's rating of a ticket (null when there is none). */
export async function getTicketRating(ticketId: string | number) {
  const res = await fetch(`${API_BASE}/tickets/${ticketId}/rating`, {
    credentials: 'include',
  });

  if (!res.ok) {
    throw new Error(await readApiError(res, `Failed to load rating (${res.status})`));
  }

  return res.json() as Promise<TicketRating | null>;
}

/** Creates or updates the rating of a ticket (owner only, after it is resolved). Also clears cached stats. */
export async function submitTicketRating(
  ticketId: string | number,
  payload: SubmitTicketRatingPayload,
) {
  const res = await fetch(`${API_BASE}/tickets/${ticketId}/rating`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      rating: payload.rating,
      comment: payload.comment?.trim() || undefined,
    }),
  });

  if (!res.ok) {
    throw new Error(await readApiError(res, `Failed to submit rating (${res.status})`));
  }

  invalidateFrontendCache('/tickets/');
  invalidateFrontendCache('/admin/stats');
  return res.json() as Promise<TicketRating>;
}
