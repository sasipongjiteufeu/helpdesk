import React from "react";
import { MdErrorOutline, MdInbox, MdRefresh } from "react-icons/md";
import { API_BASE } from "../lib/api";

// Small shared UI helpers used by several pages: status badge, loading/empty/error boxes, date/size formatting, attachment grid.

/** The three ticket statuses (same values as the backend). */
export type TicketStatus = "OPEN" | "IN_PROGRESS" | "RESOLVED";

/** A ticket picture/file as returned by the API (`url` is relative to API_BASE). */
export interface TicketImageDto {
  id: string;
  filename?: string | null;
  mimeType?: string | null;
  size?: number | null;
  path?: string | null;
  url?: string | null;
}

/** Thai label shown for each status. */
export const STATUS_LABELS: Record<TicketStatus, string> = {
  OPEN: "รอดำเนินการ",
  IN_PROGRESS: "กำลังดำเนินการ",
  RESOLVED: "เสร็จสิ้น",
};

/** Formats an ISO date as a Thai short date + time; returns "-" when empty. */
export function formatDateTime(value?: string | null) {
  if (!value) return "-";
  return new Date(value).toLocaleString("th-TH", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** Formats a byte count as "512 B", "1.5 KB" or "2.0 MB"; returns "" for empty/invalid sizes. */
export function formatBytes(size?: number | null) {
  if (!size || !Number.isFinite(size)) return "";
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

/** Joins CSS class names, skipping false/null/undefined (a tiny version of the `classnames` library). */
export function cx(...classes: Array<string | false | null | undefined>) {
  return classes.filter(Boolean).join(" ");
}

/** Colored pill with the Thai label of a status. */
export function StatusBadge({ status }: { status: TicketStatus }) {
  // Color classes per status.
  const classes: Record<TicketStatus, string> = {
    OPEN: "border-amber-200 bg-amber-50 text-amber-800",
    IN_PROGRESS: "border-blue-200 bg-blue-50 text-blue-800",
    RESOLVED: "border-emerald-200 bg-emerald-50 text-emerald-800",
  };

  return (
    <span
      className={cx(
        "inline-flex min-w-fit shrink-0 items-center justify-center whitespace-nowrap rounded-full border px-3.5 py-1.5 text-xs font-semibold leading-none",
        classes[status],
      )}
    >
      {STATUS_LABELS[status]}
    </span>
  );
}

/** Centered spinner with a message (default "กำลังโหลดข้อมูล..."). */
export function LoadingState({ label = "กำลังโหลดข้อมูล..." }: { label?: string }) {
  return (
    <div className="grid min-h-48 place-items-center rounded-2xl border border-slate-200 bg-white p-8 text-center text-slate-600">
      <div>
        <div className="mx-auto mb-3 h-10 w-10 animate-spin rounded-full border-4 border-slate-200 border-t-blue-600" />
        <p className="m-0 text-sm font-medium">{label}</p>
      </div>
    </div>
  );
}

/** Dashed box with an inbox icon, a `title` and an optional `description`, shown when a list is empty. */
export function EmptyState({
  title,
  description,
}: {
  title: string;
  description?: string;
}) {
  return (
    <div className="grid min-h-44 place-items-center rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-8 text-center">
      <div>
        <MdInbox className="mx-auto mb-3 text-4xl text-slate-400" />
        <p className="m-0 text-base font-semibold text-slate-700">{title}</p>
        {description && <p className="m-0 mt-1 text-sm text-slate-500">{description}</p>}
      </div>
    </div>
  );
}

/** Red box showing an error `message`, with a retry button when `onRetry` is given. */
export function ErrorBanner({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-red-200 bg-red-50 p-4 text-red-900 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-start gap-3">
        <MdErrorOutline className="mt-0.5 shrink-0 text-xl" />
        <div>
          <div className="font-semibold">เกิดข้อผิดพลาด</div>
          <div className="text-sm">{message}</div>
        </div>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex items-center justify-center gap-2 rounded-full border border-red-200 bg-white px-4 py-2 text-sm font-semibold text-red-800 hover:bg-red-100"
        >
          <MdRefresh /> ลองใหม่
        </button>
      )}
    </div>
  );
}

/** One labeled value in a details grid (shows "-" when there is no value). */
export function DetailField({ label, value }: { label: string; value?: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3">
      <div className="text-xs font-medium text-slate-500">{label}</div>
      <div className="mt-1 break-words text-sm font-semibold text-slate-900">
        {value || "-"}
      </div>
    </div>
  );
}

/** Full URL of an image/file: prefers `url`, falls back to `path`, or "" when neither exists. */
function mediaUrl(file: TicketImageDto) {
  if (file.url) return `${API_BASE}${file.url}`;
  if (file.path) return `${API_BASE}/${file.path}`;
  return "";
}

/** Grid of a ticket's files: images as thumbnails, other files as a name tile; each opens in a new tab. */
export function TicketAttachmentGrid({ files }: { files: TicketImageDto[] }) {
  if (!files.length) {
    return <EmptyState title="ไม่มีไฟล์แนบ" description="Ticket นี้ยังไม่มีไฟล์แนบ" />;
  }

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      {files.map((file) => {
        // Link/image address of the file.
        const href = mediaUrl(file);
        // True when the file can be shown as a thumbnail.
        const isImage = file.mimeType?.startsWith("image/");
        return (
          <a
            key={file.id}
            href={href}
            target="_blank"
            rel="noreferrer"
            className="overflow-hidden rounded-2xl border border-slate-200 bg-white text-slate-800 no-underline shadow-sm transition hover:border-blue-200 hover:shadow-md"
          >
            {isImage && href ? (
              <img
                src={href}
                alt={file.filename || "ไฟล์แนบ"}
                className="h-40 w-full bg-slate-100 object-cover"
              />
            ) : (
              <div className="grid h-40 place-items-center bg-slate-100 px-4 text-center text-sm font-semibold text-slate-600">
                {file.filename || "ไฟล์แนบ"}
              </div>
            )}
            <div className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
              <span className="truncate">{file.filename || "ไฟล์แนบ"}</span>
              <span className="shrink-0 text-xs text-slate-500">
                {formatBytes(file.size)}
              </span>
            </div>
          </a>
        );
      })}
    </div>
  );
}
