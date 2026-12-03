import { FormEvent, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { MdArrowBack } from "react-icons/md";
import AppHeaderBackend from "../components/AppHeaderBackend";
import { useRequireAuth } from "../hooks/useRequireAuth";
import { ErrorBanner } from "../components/helpdesk-ui";
import { PageSkeleton, TicketDetailSkeleton } from "../components/Skeleton";
import {
  PROBLEM_TYPE_OPTIONS,
  RepairFormView,
  RepairProblemType,
  RepairUserFields,
  checkUserFields,
  createRepairEditRequest,
  emptyUserFields,
  getRepairForm,
  submitRepairFormUser,
} from "../lib/repairFormApi";

/**
 * /user/ticket/:id/repair-form: the requester fills Sections 1-2 (first time), or sends an edit request
 * (ส่งเรื่องขอแก้ไข) with the full new values and a reason once their part is locked.
 */
export default function RepairFormUserPage() {
  const { user, loading: authLoading } = useRequireAuth();
  const { id } = useParams<{ id: string }>();
  const nav = useNavigate();

  const [view, setView] = useState<RepairFormView | null>(null);
  const [fields, setFields] = useState<RepairUserFields>(emptyUserFields());
  const [reason, setReason] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    (async () => {
      try {
        setLoading(true);
        const data = await getRepairForm(id);
        if (cancelled) return;
        setView(data);
        const current = data.repairForm?.snapshot?.user;
        if (current && data.permissions.canRequestEdit) {
          setFields({
            position: current.position ?? "",
            department: current.department ?? "",
            phoneTel: current.phoneTel ?? "",
            extensionTel: current.extensionTel ?? "",
            assetCode: current.assetCode ?? "",
            problemTypes: [...current.problemTypes],
            softwareDetail: current.softwareDetail ?? "",
            otherDetail: current.otherDetail ?? "",
          });
        }
      } catch (e: any) {
        if (!cancelled) setError(e.message ?? "โหลดใบแจ้งซ่อมไม่สำเร็จ");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [id]);

  if (authLoading || !user) {
    return <PageSkeleton><TicketDetailSkeleton /></PageSkeleton>;
  }

  const editMode = Boolean(view?.permissions.canRequestEdit);
  const canEdit = Boolean(view?.permissions.canSubmitUser) || editMode;

  function set<K extends keyof RepairUserFields>(key: K, value: RepairUserFields[K]) {
    setFields((current) => ({ ...current, [key]: value }));
  }

  function toggleType(value: RepairProblemType) {
    setFields((current) => ({
      ...current,
      problemTypes: current.problemTypes.includes(value)
        ? current.problemTypes.filter((t) => t !== value)
        : [...current.problemTypes, value],
    }));
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!id || saving) return;
    const problem = checkUserFields(fields);
    if (problem) return setError(problem);
    if (editMode && !reason.trim()) return setError("กรุณาระบุเหตุผลที่ขอแก้ไข");
    try {
      setSaving(true);
      setError(null);
      if (editMode) {
        await createRepairEditRequest(id, { ...fields, reason: reason.trim() });
        nav(`/user/ticket/${id}`);
      } else {
        await submitRepairFormUser(id, fields);
        nav(`/ticket/${id}/repair-form/report`);
      }
    } catch (e: any) {
      setError(e.message ?? "ส่งข้อมูลไม่สำเร็จ");
    } finally {
      setSaving(false);
    }
  }

  const fieldClass =
    "mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100";
  const ticketNo = id ? String(id).padStart(7, "0") : "";

  return (
    <div className="min-h-screen bg-slate-100 px-4 py-4 text-slate-900 sm:px-6 lg:px-8 xl:px-10">
      <div className="mx-auto w-full max-w-[1100px] space-y-5">
        <AppHeaderBackend user={user} title="USER" />

        <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="m-0 text-sm font-semibold text-blue-600">
              {editMode ? "ส่งเรื่องขอแก้ไขใบแจ้งซ่อม" : "แบบฟอร์มการแจ้งซ่อมคอมพิวเตอร์"}
            </p>
            <h2 className="m-0 mt-1 text-2xl font-bold text-slate-950">
              #{ticketNo} {view?.ticket.title ?? ""}
            </h2>
          </div>
          <button
            type="button"
            onClick={() => nav(`/user/ticket/${id}`)}
            className="inline-flex items-center justify-center gap-2 rounded-full border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            <MdArrowBack /> กลับไปที่ Ticket
          </button>
        </div>

        {error && <ErrorBanner message={error} />}

        {loading ? (
          <TicketDetailSkeleton />
        ) : !view ? null : !view.repairForm ? (
          <section className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-600 shadow-sm">
            ยังไม่มีใบแจ้งซ่อมสำหรับ Ticket นี้
          </section>
        ) : !canEdit ? (
          <section className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-700 shadow-sm">
            {view.pendingRequest
              ? "มีคำขอแก้ไขที่รอเจ้าหน้าที่ยืนยันอยู่แล้ว"
              : "ใบแจ้งซ่อมนี้ไม่สามารถแก้ไขได้แล้ว"}
            <div className="mt-3">
              <Link to={`/ticket/${id}/repair-form/report`} className="font-semibold text-blue-700">
                ดูรายงาน / พิมพ์
              </Link>
            </div>
          </section>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-5">
            <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <h3 className="m-0 text-lg font-semibold text-slate-950">ส่วนที่ 1 ผู้แจ้งซ่อม (User)</h3>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <label className="text-sm font-semibold text-slate-700">
                  ตำแหน่ง (Position) *
                  <input value={fields.position ?? ""} maxLength={120} onChange={(e) => set("position", e.target.value)} className={fieldClass} />
                </label>
                <label className="text-sm font-semibold text-slate-700">
                  สังกัดหน่วยงาน (Faculty/Department) *
                  <input value={fields.department ?? ""} maxLength={160} onChange={(e) => set("department", e.target.value)} className={fieldClass} />
                </label>
                <label className="text-sm font-semibold text-slate-700">
                  โทรศัพท์ (Mobile)
                  <input inputMode="tel" value={fields.phoneTel ?? ""} maxLength={15} onChange={(e) => set("phoneTel", e.target.value)} className={fieldClass} />
                </label>
                <label className="text-sm font-semibold text-slate-700">
                  โทรศัพท์ภายใน (Extension No.)
                  <input inputMode="tel" value={fields.extensionTel ?? ""} maxLength={15} onChange={(e) => set("extensionTel", e.target.value)} className={fieldClass} />
                </label>
                <label className="text-sm font-semibold text-slate-700 sm:col-span-2">
                  หมายเลขครุภัณฑ์ (Computer ID. No.)
                  <input value={fields.assetCode ?? ""} maxLength={30} onChange={(e) => set("assetCode", e.target.value)} className={fieldClass} />
                </label>
              </div>
              <p className="m-0 mt-2 text-xs text-slate-500">กรอกเบอร์โทรศัพท์หรือเบอร์ภายในอย่างน้อย 1 หมายเลข</p>
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <h3 className="m-0 text-lg font-semibold text-slate-950">ส่วนที่ 2 ปัญหา/อาการเสีย (Problems) *</h3>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                {PROBLEM_TYPE_OPTIONS.map((option) => (
                  <div key={option.value} className={option.value === "SOFTWARE" || option.value === "OTHER" ? "sm:col-span-2" : ""}>
                    <label className="flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={fields.problemTypes.includes(option.value)}
                        onChange={() => toggleType(option.value)}
                        className="h-4 w-4"
                      />
                      {option.th} ({option.en})
                    </label>
                    {option.value === "SOFTWARE" && fields.problemTypes.includes("SOFTWARE") && (
                      <input
                        value={fields.softwareDetail ?? ""}
                        maxLength={200}
                        placeholder="ระบุโปรแกรม"
                        onChange={(e) => set("softwareDetail", e.target.value)}
                        className={fieldClass}
                      />
                    )}
                    {option.value === "OTHER" && fields.problemTypes.includes("OTHER") && (
                      <input
                        value={fields.otherDetail ?? ""}
                        maxLength={200}
                        placeholder="ระบุปัญหา"
                        onChange={(e) => set("otherDetail", e.target.value)}
                        className={fieldClass}
                      />
                    )}
                  </div>
                ))}
              </div>
            </section>

            {editMode && (
              <section className="rounded-2xl border border-blue-200 bg-blue-50 p-4 shadow-sm">
                <label className="block text-sm font-semibold text-blue-900">
                  เหตุผลที่ขอแก้ไข *
                  <textarea
                    value={reason}
                    maxLength={500}
                    rows={3}
                    onChange={(e) => setReason(e.target.value)}
                    className={fieldClass}
                  />
                </label>
                <p className="m-0 mt-2 text-xs text-blue-900">
                  ข้อมูลจะเปลี่ยนเมื่อเจ้าหน้าที่ผู้ลงนามกดยืนยันการแก้ไขแล้วเท่านั้น
                </p>
              </section>
            )}

            {!editMode && (
              <p className="m-0 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
                เมื่อส่งข้อมูลแล้วจะแก้ไขโดยตรงไม่ได้ หากต้องการแก้ไขภายหลังต้องส่งเรื่องขอแก้ไขให้เจ้าหน้าที่ยืนยัน
              </p>
            )}

            <button
              type="submit"
              disabled={saving}
              className="inline-flex h-11 w-full items-center justify-center rounded-full bg-blue-600 px-6 text-sm font-semibold text-white hover:bg-blue-700 disabled:bg-slate-300 sm:w-auto"
            >
              {saving ? "กำลังส่ง..." : editMode ? "ส่งเรื่องขอแก้ไข" : "บันทึกและดูรายงาน"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
