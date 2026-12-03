import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { MdBuild, MdHistory, MdPrint, MdVerified, MdWarning } from "react-icons/md";
import RepairFormAgentModal from "./RepairFormAgentModal";
import {
  PROBLEM_TYPE_OPTIONS,
  REQUEST_STATUS_LABELS,
  RepairFormApiError,
  RepairFormHistory,
  RepairFormView,
  RepairUserFields,
  VERSION_EVENT_LABELS,
  approveRepairEditRequest,
  cancelRepairEditRequest,
  formatThaiDate,
  formatThaiDateTime,
  getRepairForm,
  getRepairFormHistory,
  rejectRepairEditRequest,
} from "../lib/repairFormApi";
import { cx } from "./helpdesk-ui";

/** Label + formatter for each requester field (used in the old-vs-new table). */
const USER_FIELD_ROWS: { key: keyof RepairUserFields; label: string }[] = [
  { key: "position", label: "ตำแหน่ง" },
  { key: "department", label: "สังกัดหน่วยงาน" },
  { key: "phoneTel", label: "โทรศัพท์" },
  { key: "extensionTel", label: "โทรศัพท์ภายใน" },
  { key: "assetCode", label: "หมายเลขครุภัณฑ์" },
  { key: "problemTypes", label: "ปัญหา/อาการเสีย" },
  { key: "softwareDetail", label: "โปรแกรม" },
  { key: "otherDetail", label: "อื่นๆ" },
];

/** Who the pending request is waiting on, in Thai. */
function awaitingText(request: NonNullable<RepairFormView["pendingRequest"]>) {
  if (request.awaiting === "SIGNER") return `รอ ${request.signerName ?? "เจ้าหน้าที่ผู้ลงนาม"} (ผู้ลงนาม) ยืนยันการแก้ไข`;
  if (request.awaiting === "ASSIGNEE_OR_ADMIN") {
    return `รอเจ้าหน้าที่ผู้รับผิดชอบ (${request.assigneeName ?? "-"}) หรือผู้ดูแลระบบยืนยันการแก้ไข`;
  }
  return "ผู้ส่งคำขอเป็นผู้ลงนามหรือผู้รับผิดชอบ Ticket นี้เอง จึงยืนยันคำขอของตัวเองไม่ได้ ต้องให้ผู้ดูแลระบบ (ADMIN) คนอื่นเป็นผู้ยืนยัน";
}

function fieldText(fields: RepairUserFields | null | undefined, key: keyof RepairUserFields) {
  const value = fields?.[key];
  if (Array.isArray(value)) {
    return value.map((v) => PROBLEM_TYPE_OPTIONS.find((o) => o.value === v)?.th ?? v).join(", ") || "-";
  }
  return value || "-";
}

/**
 * ใบแจ้งซ่อม card on a ticket page. Loads the form itself and hides when the caller may not see it.
 * Shows the latest signed version, integrity, the pending edit request (with approve/reject for whoever
 * may decide), the actions the server allows, and a collapsible history of versions and requests.
 */
export default function RepairFormPanel({
  ticketId,
  mode,
  currentUser,
  onChanged,
}: {
  ticketId: number;
  mode: "agent" | "user";
  currentUser: { name?: string | null; email: string };
  onChanged?: () => void;
}) {
  const [view, setView] = useState<RepairFormView | null>(null);
  const [hidden, setHidden] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [modal, setModal] = useState<"create" | "resign" | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [history, setHistory] = useState<RepairFormHistory | null>(null);
  const [showHistory, setShowHistory] = useState(false);

  const load = useCallback(async () => {
    try {
      setError(null);
      setView(await getRepairForm(ticketId));
      setHidden(false);
    } catch (e: any) {
      if (e instanceof RepairFormApiError && (e.status === 403 || e.status === 404)) setHidden(true);
      else setError(e.message ?? "โหลดใบแจ้งซ่อมไม่สำเร็จ");
    }
  }, [ticketId]);

  useEffect(() => {
    load();
  }, [load]);

  // Reload history whenever the form changes while it is open.
  useEffect(() => {
    if (!showHistory || !view?.repairForm) return;
    getRepairFormHistory(ticketId).then(setHistory).catch(() => setHistory(null));
  }, [showHistory, ticketId, view?.repairForm?.versionNo, view?.pendingRequest?.id]);

  /** Runs an action that returns the new view, then refreshes the page (chat may have a new message). */
  async function run(action: () => Promise<RepairFormView>, confirmText?: string) {
    if (busy) return;
    if (confirmText && !window.confirm(confirmText)) return;
    try {
      setBusy(true);
      setError(null);
      setView(await action());
      setNote("");
      onChanged?.();
    } catch (e: any) {
      setError(e.message ?? "ดำเนินการไม่สำเร็จ");
      await load();
    } finally {
      setBusy(false);
    }
  }

  if (hidden || !view) {
    return error ? (
      <section className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</section>
    ) : null;
  }

  const { repairForm, pendingRequest, permissions } = view;
  const snapshot = repairForm?.snapshot ?? null;

  // No form yet: only staff who may create it see the card.
  if (!repairForm) {
    if (mode !== "agent" || !permissions.canCreate) return null;
    return (
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="m-0 text-lg font-semibold text-slate-950">ใบแจ้งซ่อม</h3>
            <p className="m-0 text-sm text-slate-500">ยังไม่ได้แจ้งซ่อม</p>
          </div>
          <button
            type="button"
            onClick={() => setModal("create")}
            className="inline-flex h-10 items-center justify-center gap-2 rounded-full bg-blue-600 px-4 text-sm font-semibold text-white hover:bg-blue-700"
          >
            <MdBuild /> แจ้งซ่อม
          </button>
        </div>
        <RepairFormAgentModal
          open={modal !== null}
          ticketId={ticketId}
          mode="create"
          snapshot={null}
          defaultOperatorName={currentUser.name || currentUser.email}
          onClose={() => setModal(null)}
          onSaved={(next) => {
            setView(next);
            setModal(null);
            onChanged?.();
          }}
        />
      </section>
    );
  }

  const agent = snapshot?.agent;
  const proposed = pendingRequest?.proposed;

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h3 className="m-0 text-lg font-semibold text-slate-950">ใบแจ้งซ่อม · ฉบับที่ {repairForm.versionNo}</h3>
          {repairForm.integrity === "OK" ? (
            <p className="m-0 mt-1 inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
              <MdVerified /> ตรวจสอบความถูกต้องแล้ว
            </p>
          ) : (
            <p className="m-0 mt-1 inline-flex items-center gap-1 text-xs font-semibold text-red-700">
              <MdWarning /> ข้อมูลไม่ตรงกับที่ลงนามไว้ กรุณาแจ้งผู้ดูแลระบบ
            </p>
          )}
        </div>
        <Link
          to={`/ticket/${ticketId}/repair-form/report`}
          className="inline-flex h-9 items-center justify-center gap-2 rounded-full border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 no-underline hover:bg-slate-50"
        >
          <MdPrint /> ดูรายงาน / พิมพ์
        </Link>
      </div>

      {error && <div className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>}

      {mode === "user" && permissions.canSubmitUser && (
        <div className="mt-3 rounded-2xl border border-yellow-200 bg-yellow-50 px-4 py-3 text-sm font-semibold text-yellow-900">
          เจ้าหน้าที่แจ้งซ่อมแล้ว กรุณากรอกข้อมูลใบแจ้งซ่อม
        </div>
      )}

      <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
        {[
          ["ผู้ดำเนินการ", agent?.operatorName],
          ["วันที่เข้าซ่อม", formatThaiDate(agent?.maintenanceDate)],
          ["ผลการซ่อม", agent ? (agent.isCompleted ? "ดำเนินการเรียบร้อย" : "ไม่สามารถดำเนินการซ่อมได้") : ""],
          ["ลงนามโดย", agent?.signedByName ? `${agent.signedByName} · ${formatThaiDateTime(agent.signedAt)}` : ""],
          ["ข้อมูลผู้แจ้ง", snapshot?.user.submittedAt ? `กรอกแล้ว ${formatThaiDateTime(snapshot.user.submittedAt)}` : "รอผู้แจ้งกรอกข้อมูล"],
        ].map(([label, value]) => (
          <div key={label} className="rounded-xl border border-slate-200 px-3 py-2">
            <dt className="text-xs text-slate-500">{label}</dt>
            <dd className="m-0 font-semibold text-slate-900">{value || "-"}</dd>
          </div>
        ))}
      </dl>

      {pendingRequest && (
        <div className="mt-4 rounded-2xl border border-blue-200 bg-blue-50 p-3">
          <div className="text-sm font-semibold text-blue-900">
            คำขอแก้ไขจาก {pendingRequest.requestedBy?.name ?? "ผู้แจ้ง"} · {formatThaiDateTime(pendingRequest.createdAt)}
          </div>
          <div className="mt-1 text-sm text-blue-900">เหตุผล: {pendingRequest.reason}</div>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[420px] border-collapse text-sm">
              <thead>
                <tr className="text-left text-xs text-slate-500">
                  <th className="px-2 py-1">รายการ</th>
                  <th className="px-2 py-1">ข้อมูลเดิม</th>
                  <th className="px-2 py-1">ข้อมูลใหม่</th>
                </tr>
              </thead>
              <tbody>
                {USER_FIELD_ROWS.map(({ key, label }) => {
                  const before = fieldText(snapshot?.user, key);
                  const after = fieldText(proposed, key);
                  return (
                    <tr key={key} className={cx("border-t border-blue-100", before !== after && "bg-yellow-50 font-semibold")}>
                      <td className="px-2 py-1 text-slate-600">{label}</td>
                      <td className="px-2 py-1">{before}</td>
                      <td className="px-2 py-1">{after}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {permissions.canDecide ? (
            <div className="mt-3 space-y-2">
              <textarea
                value={note}
                maxLength={500}
                rows={2}
                placeholder="หมายเหตุถึงผู้แจ้ง (ไม่บังคับ)"
                onChange={(e) => setNote(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-500"
              />
              <div className="flex flex-col gap-2 sm:flex-row">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    run(() => approveRepairEditRequest(ticketId, pendingRequest.id, note.trim()), "ยืนยันการแก้ไขข้อมูลตามคำขอนี้หรือไม่? ระบบจะบันทึกเป็นฉบับใหม่")
                  }
                  className="inline-flex h-10 flex-1 items-center justify-center rounded-full bg-emerald-600 px-4 text-sm font-semibold text-white hover:bg-emerald-700 disabled:bg-slate-300"
                >
                  ยืนยันการแก้ไข
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => run(() => rejectRepairEditRequest(ticketId, pendingRequest.id, note.trim()), "ไม่ยืนยันคำขอแก้ไขนี้หรือไม่?")}
                  className="inline-flex h-10 flex-1 items-center justify-center rounded-full border border-red-300 bg-white px-4 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"
                >
                  ไม่ยืนยัน
                </button>
              </div>
            </div>
          ) : permissions.canCancelRequest ? (
            <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <span className="text-sm text-blue-900">{awaitingText(pendingRequest)}</span>
              <button
                type="button"
                disabled={busy}
                onClick={() => run(() => cancelRepairEditRequest(ticketId, pendingRequest.id), "ยกเลิกคำขอแก้ไขนี้หรือไม่?")}
                className="rounded-full border border-slate-300 bg-white px-4 py-1.5 text-sm font-semibold text-slate-700 disabled:opacity-50"
              >
                ยกเลิกคำขอ
              </button>
            </div>
          ) : (
            <div className="mt-3 text-sm text-blue-900">{awaitingText(pendingRequest)}</div>
          )}
        </div>
      )}

      <div className="mt-4 flex flex-wrap gap-2">
        {mode === "agent" && permissions.canResign && (
          <button
            type="button"
            onClick={() => setModal("resign")}
            className="inline-flex h-9 items-center gap-2 rounded-full bg-blue-600 px-4 text-sm font-semibold text-white hover:bg-blue-700"
          >
            แก้ไขและลงนามใหม่
          </button>
        )}
        {mode === "user" && permissions.canSubmitUser && (
          <Link
            to={`/user/ticket/${ticketId}/repair-form`}
            className="inline-flex h-9 items-center rounded-full bg-blue-600 px-4 text-sm font-semibold text-white no-underline hover:bg-blue-700"
          >
            กรอกใบแจ้งซ่อม
          </Link>
        )}
        {mode === "user" && permissions.canRequestEdit && (
          <Link
            to={`/user/ticket/${ticketId}/repair-form`}
            className="inline-flex h-9 items-center rounded-full border border-blue-300 bg-white px-4 text-sm font-semibold text-blue-700 no-underline hover:bg-blue-50"
          >
            ส่งเรื่องขอแก้ไข
          </Link>
        )}
        <button
          type="button"
          onClick={() => setShowHistory((v) => !v)}
          className="inline-flex h-9 items-center gap-2 rounded-full border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"
        >
          <MdHistory /> ประวัติเอกสาร
        </button>
      </div>

      {showHistory && (
        <div className="mt-3 space-y-3 rounded-2xl border border-slate-200 bg-slate-50 p-3 text-sm">
          {!history ? (
            <div className="text-slate-500">กำลังโหลด...</div>
          ) : (
            <>
              <ol className="m-0 space-y-2 pl-0">
                {[...history.versions].reverse().map((v) => (
                  <li key={v.versionNo} className="list-none rounded-xl border border-slate-200 bg-white px-3 py-2">
                    <div className="font-semibold text-slate-900">
                      ฉบับที่ {v.versionNo} · {VERSION_EVENT_LABELS[v.event]}
                    </div>
                    <div className="text-xs text-slate-500">
                      {v.actorName ?? "-"} · {formatThaiDateTime(v.createdAt)}
                    </div>
                    <div className="mt-1 break-all font-mono text-[11px] text-slate-600">รหัสตรวจสอบ {v.contentHash}</div>
                  </li>
                ))}
              </ol>
              {history.requests.length > 0 && (
                <div>
                  <div className="mb-1 font-semibold text-slate-700">คำขอแก้ไข</div>
                  <ul className="m-0 space-y-1 pl-0">
                    {history.requests.map((r) => (
                      <li key={r.id} className="list-none rounded-xl border border-slate-200 bg-white px-3 py-2">
                        <span className="font-semibold">{REQUEST_STATUS_LABELS[r.status]}</span> · {r.requestedByName ?? "-"} ·{" "}
                        {formatThaiDateTime(r.createdAt)}
                        <div className="text-xs text-slate-600">เหตุผล: {r.reason}</div>
                        {r.decidedByName && r.status !== "PENDING" && (
                          <div className="text-xs text-slate-600">
                            โดย {r.decidedByName} · {formatThaiDateTime(r.decidedAt)}
                            {r.resultVersionNo ? ` · ฉบับที่ ${r.resultVersionNo}` : ""}
                            {r.decisionNote ? ` · หมายเหตุ: ${r.decisionNote}` : ""}
                          </div>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          )}
        </div>
      )}

      <RepairFormAgentModal
        open={modal === "resign"}
        ticketId={ticketId}
        mode="resign"
        snapshot={snapshot}
        defaultOperatorName={currentUser.name || currentUser.email}
        onClose={() => setModal(null)}
        onSaved={(next) => {
          setView(next);
          setModal(null);
          onChanged?.();
        }}
      />
    </section>
  );
}
