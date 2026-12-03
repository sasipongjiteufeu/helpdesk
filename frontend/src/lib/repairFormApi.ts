import { API_BASE, invalidateFrontendCache, parseApiError } from "./api";

// Types and fetch helpers for the repair form (ใบแจ้งซ่อม). Mirror backend/src/repair_form/repair-form.view.ts.

export type RepairProblemType = "COMPUTER" | "MONITOR" | "INTERNET" | "PRINTER" | "SOFTWARE" | "OTHER";
export type RepairVersionEvent = "AGENT_SIGNED" | "USER_SUBMITTED" | "EDIT_APPROVED";
export type RepairRequestStatus = "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED";

/** The Section 2 checkboxes in the order of the paper form. */
export const PROBLEM_TYPE_OPTIONS: { value: RepairProblemType; th: string; en: string }[] = [
  { value: "COMPUTER", th: "เครื่องคอมพิวเตอร์", en: "Computer" },
  { value: "MONITOR", th: "จอภาพ", en: "Monitor" },
  { value: "INTERNET", th: "ระบบอินเทอร์เน็ต", en: "Internet" },
  { value: "PRINTER", th: "เครื่องพิมพ์", en: "Printer" },
  { value: "SOFTWARE", th: "โปรแกรม", en: "Software" },
  { value: "OTHER", th: "อื่นๆ ระบุ", en: "Others please identify" },
];

export const VERSION_EVENT_LABELS: Record<RepairVersionEvent, string> = {
  AGENT_SIGNED: "เจ้าหน้าที่ลงนาม",
  USER_SUBMITTED: "ผู้แจ้งส่งข้อมูล",
  EDIT_APPROVED: "ยืนยันการแก้ไขตามคำขอ",
};

export const REQUEST_STATUS_LABELS: Record<RepairRequestStatus, string> = {
  PENDING: "รอยืนยัน",
  APPROVED: "ยืนยันแล้ว",
  REJECTED: "ไม่ยืนยัน",
  CANCELLED: "ยกเลิกแล้ว",
};

/** The requester part (Sections 1-2). */
export interface RepairUserFields {
  position: string | null;
  department: string | null;
  phoneTel: string | null;
  extensionTel: string | null;
  assetCode: string | null;
  problemTypes: RepairProblemType[];
  softwareDetail: string | null;
  otherDetail: string | null;
}

/** Everything a printed version shows (frozen at signing). */
export interface RepairSnapshot {
  ticket: { id: number; title: string; detail: string; createdAt: string; requesterName: string };
  user: RepairUserFields & { submittedAt: string | null };
  agent: {
    operatorName: string;
    maintenanceDate: string;
    isCompleted: boolean;
    resultDetail: string;
    signedById: string | null;
    signedByName: string | null;
    signedAt: string | null;
    signatureSha256: string | null;
    signatureMime: string | null;
  };
  approval: null | {
    requestId: string;
    reason: string;
    requestedByName: string | null;
    approvedById: string;
    approvedByName: string;
    approvedAt: string;
  };
}

/** GET /tickets/:id/repair-form. */
export interface RepairFormView {
  ticket: { id: number; title: string; status: "OPEN" | "IN_PROGRESS" | "RESOLVED" };
  repairForm: null | {
    versionNo: number;
    event: RepairVersionEvent | null;
    versionCreatedAt: string | null;
    contentHash: string | null;
    integrity: "OK" | "BROKEN";
    snapshot: RepairSnapshot | null;
  };
  pendingRequest: null | {
    id: string;
    reason: string;
    proposed: RepairUserFields;
    createdAt: string;
    requestedBy: { id: string; name: string } | null;
    awaiting: "SIGNER" | "ASSIGNEE_OR_ADMIN" | "ADMIN_ONLY";
    signerName: string | null;
    assigneeName: string | null;
  };
  permissions: {
    canCreate: boolean;
    canResign: boolean;
    canSubmitUser: boolean;
    canRequestEdit: boolean;
    canCancelRequest: boolean;
    canDecide: boolean;
  };
}

/** GET /tickets/:id/repair-form/history. */
export interface RepairFormHistory {
  integrity: "OK" | "BROKEN";
  versions: {
    versionNo: number;
    event: RepairVersionEvent;
    actorName: string | null;
    createdAt: string;
    contentHash: string;
    prevHash: string | null;
  }[];
  requests: {
    id: string;
    status: RepairRequestStatus;
    reason: string;
    requestedByName: string | null;
    createdAt: string;
    decidedByName: string | null;
    decisionNote: string | null;
    decidedAt: string | null;
    resultVersionNo: number | null;
  }[];
}

export interface SaveRepairAgentInput {
  operatorName: string;
  maintenanceDate: string;
  isCompleted: boolean;
  resultDetail: string;
}

export type SaveRepairUserInput = RepairUserFields;

/** Error with the HTTP status, so callers can react to 403/404/409. */
export class RepairFormApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

const base = (ticketId: number | string) => `${API_BASE}/tickets/${ticketId}/repair-form`;

async function request<T>(url: string, init: RequestInit = {}, fallback = "ดำเนินการไม่สำเร็จ"): Promise<T> {
  const res = await fetch(url, { credentials: "include", ...init });
  if (!res.ok) throw new RepairFormApiError(await parseApiError(res, `${fallback} (${res.status})`), res.status);
  if (init.method && init.method !== "GET") invalidateFrontendCache("/tickets/");
  return (await res.json()) as T;
}

const postJson = <T>(url: string, body: unknown, fallback?: string) =>
  request<T>(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }, fallback);

export const getRepairForm = (ticketId: number | string) =>
  request<RepairFormView>(base(ticketId), {}, "โหลดใบแจ้งซ่อมไม่สำเร็จ");

export const getRepairFormHistory = (ticketId: number | string) =>
  request<RepairFormHistory>(`${base(ticketId)}/history`, {}, "โหลดประวัติเอกสารไม่สำเร็จ");

export const createRepairForm = (ticketId: number | string, input: SaveRepairAgentInput) =>
  postJson<RepairFormView>(base(ticketId), input, "แจ้งซ่อมไม่สำเร็จ");

export const resignRepairForm = (ticketId: number | string, input: SaveRepairAgentInput) =>
  postJson<RepairFormView>(`${base(ticketId)}/agent`, input, "ลงนามใหม่ไม่สำเร็จ");

export const submitRepairFormUser = (ticketId: number | string, input: SaveRepairUserInput) =>
  postJson<RepairFormView>(`${base(ticketId)}/user`, input, "ส่งข้อมูลไม่สำเร็จ");

export const createRepairEditRequest = (ticketId: number | string, input: SaveRepairUserInput & { reason: string }) =>
  postJson<RepairFormView>(`${base(ticketId)}/edit-requests`, input, "ส่งเรื่องขอแก้ไขไม่สำเร็จ");

export const cancelRepairEditRequest = (ticketId: number | string, requestId: string) =>
  postJson<RepairFormView>(`${base(ticketId)}/edit-requests/${requestId}/cancel`, {}, "ยกเลิกคำขอไม่สำเร็จ");

export const approveRepairEditRequest = (ticketId: number | string, requestId: string, note?: string) =>
  postJson<RepairFormView>(`${base(ticketId)}/edit-requests/${requestId}/approve`, { note: note || undefined }, "ยืนยันการแก้ไขไม่สำเร็จ");

export const rejectRepairEditRequest = (ticketId: number | string, requestId: string, note?: string) =>
  postJson<RepairFormView>(`${base(ticketId)}/edit-requests/${requestId}/reject`, { note: note || undefined }, "บันทึกการไม่ยืนยันไม่สำเร็จ");

/** URL of the signature image frozen in a version (sent with the session cookie). */
export const versionSignatureUrl = (ticketId: number | string, versionNo: number) =>
  `${base(ticketId)}/versions/${versionNo}/signature`;

// ---- the agent's own saved signature

export const getMySignature = () =>
  request<{ hasSignature: boolean; updatedAt: string | null }>(`${API_BASE}/repair-form/signature`, {}, "โหลดลายเซ็นไม่สำเร็จ");

export const mySignatureImageUrl = (version: string | number) =>
  `${API_BASE}/repair-form/signature/image?v=${encodeURIComponent(String(version))}`;

/** Uploads a PNG/JPG (or a drawn PNG) as the caller's saved signature. */
export async function saveMySignature(file: Blob, fileName = "signature.png") {
  const form = new FormData();
  form.append("signature", file, fileName);
  return request<{ hasSignature: boolean; updatedAt: string }>(
    `${API_BASE}/repair-form/signature`,
    { method: "POST", body: form },
    "บันทึกลายเซ็นไม่สำเร็จ",
  );
}

// ---- formatting

/** Thai long date with a Buddhist-era year. A plain YYYY-MM-DD is read as a LOCAL date (no day shift). */
export function formatThaiDate(value: string | null | undefined): string {
  if (!value) return "";
  const date = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00`) : new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("th-TH", { year: "numeric", month: "long", day: "numeric" });
}

/** Thai date and time (Buddhist era). */
export function formatThaiDateTime(value: string | null | undefined): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString("th-TH", { dateStyle: "medium", timeStyle: "short" });
}

/** Today's local date as YYYY-MM-DD (default for the maintenance date). */
export const todayLocalIso = () => new Date().toLocaleDateString("en-CA");

/** Empty user fields (for a fresh form). */
export const emptyUserFields = (): RepairUserFields => ({
  position: "",
  department: "",
  phoneTel: "",
  extensionTel: "",
  assetCode: "",
  problemTypes: [],
  softwareDetail: "",
  otherDetail: "",
});

/**
 * Client-side copy of the server's rules for the requester part; returns a Thai message or null.
 * The server checks again, this only gives faster feedback.
 */
export function checkUserFields(fields: RepairUserFields): string | null {
  if (!fields.position?.trim()) return "กรุณากรอกตำแหน่ง";
  if (!fields.department?.trim()) return "กรุณากรอกสังกัดหน่วยงาน";
  if (!fields.problemTypes.length) return "กรุณาเลือกปัญหา/อาการเสียอย่างน้อย 1 รายการ";
  const phone = (v: string | null) => (v ?? "").replace(/[\s-]/g, "");
  if (!phone(fields.phoneTel) && !phone(fields.extensionTel)) {
    return "กรุณากรอกเบอร์โทรศัพท์หรือเบอร์ภายในอย่างน้อย 1 หมายเลข";
  }
  for (const value of [phone(fields.phoneTel), phone(fields.extensionTel)]) {
    if (value && !/^\d{3,11}$/.test(value)) return "เบอร์โทรศัพท์ต้องเป็นตัวเลข 3-11 หลัก";
  }
  if (fields.problemTypes.includes("SOFTWARE") && !fields.softwareDetail?.trim()) return "กรุณาระบุโปรแกรมที่มีปัญหา";
  if (fields.problemTypes.includes("OTHER") && !fields.otherDetail?.trim()) return "กรุณาระบุปัญหาอื่นๆ";
  return null;
}
