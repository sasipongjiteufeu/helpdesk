import { FormEvent, useEffect, useRef, useState } from "react";
import { MdClose, MdDraw, MdUpload } from "react-icons/md";
import SignaturePad, { SignaturePadHandle } from "./SignaturePad";
import {
  RepairFormApiError,
  RepairFormView,
  RepairSnapshot,
  createRepairForm,
  getMySignature,
  getRepairForm,
  mySignatureImageUrl,
  resignRepairForm,
  saveMySignature,
  todayLocalIso,
} from "../lib/repairFormApi";
import { cx } from "./helpdesk-ui";

const MAX_SIGNATURE_BYTES = 1024 * 1024;

/**
 * แจ้งซ่อม / แก้ไขและลงนามใหม่ popup: Section 3 fields plus the agent's saved signature (draw or upload
 * to set it). Saving signs the form: a new frozen version is created on the server.
 */
export default function RepairFormAgentModal({
  open,
  ticketId,
  mode,
  snapshot,
  defaultOperatorName,
  onClose,
  onSaved,
}: {
  open: boolean;
  ticketId: number;
  mode: "create" | "resign";
  snapshot: RepairSnapshot | null;
  defaultOperatorName: string;
  onClose: () => void;
  onSaved: (view: RepairFormView) => void;
}) {
  const [operatorName, setOperatorName] = useState("");
  const [maintenanceDate, setMaintenanceDate] = useState(todayLocalIso());
  const [isCompleted, setIsCompleted] = useState(true);
  const [resultDetail, setResultDetail] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Saved signature state: null while loading.
  const [signature, setSignature] = useState<{ hasSignature: boolean; updatedAt: string | null } | null>(null);
  // Signature editor (draw/upload) open?
  const [editingSignature, setEditingSignature] = useState(false);
  const [signatureTab, setSignatureTab] = useState<"draw" | "upload">("draw");
  const [hasInk, setHasInk] = useState(false);
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadPreview, setUploadPreview] = useState<string | null>(null);
  const [signatureSaving, setSignatureSaving] = useState(false);
  const padRef = useRef<SignaturePadHandle | null>(null);

  // Reset the fields whenever the popup opens.
  useEffect(() => {
    if (!open) return;
    const agent = snapshot?.agent;
    setOperatorName(agent?.operatorName ?? defaultOperatorName);
    setMaintenanceDate(agent?.maintenanceDate ?? todayLocalIso());
    setIsCompleted(agent?.isCompleted ?? true);
    setResultDetail(agent?.resultDetail ?? "");
    setError(null);
    setSignature(null);
    setEditingSignature(false);
    getMySignature()
      .then((data) => {
        setSignature(data);
        if (!data.hasSignature) setEditingSignature(true);
      })
      .catch((e: Error) => setError(e.message));
  }, [open, snapshot, defaultOperatorName]);

  // Frees the upload preview URL.
  useEffect(() => () => { if (uploadPreview) URL.revokeObjectURL(uploadPreview); }, [uploadPreview]);

  if (!open) return null;

  function chooseUpload(file: File | null) {
    setError(null);
    if (!file) return;
    if (!["image/png", "image/jpeg"].includes(file.type)) {
      setError("ลายเซ็นต้องเป็นไฟล์ PNG หรือ JPG");
      return;
    }
    if (file.size > MAX_SIGNATURE_BYTES) {
      setError("ไฟล์ลายเซ็นต้องมีขนาดไม่เกิน 1 MB");
      return;
    }
    setUploadFile(file);
    setUploadPreview(URL.createObjectURL(file));
  }

  async function handleSaveSignature() {
    try {
      setSignatureSaving(true);
      setError(null);
      let blob: Blob | null = null;
      let name = "signature.png";
      if (signatureTab === "draw") {
        blob = (await padRef.current?.toBlob()) ?? null;
        if (!blob) throw new Error("กรุณาวาดลายเซ็นก่อนบันทึก");
      } else {
        if (!uploadFile) throw new Error("กรุณาเลือกไฟล์ลายเซ็น");
        blob = uploadFile;
        name = uploadFile.name;
      }
      const saved = await saveMySignature(blob, name);
      setSignature(saved);
      setEditingSignature(false);
      setUploadFile(null);
      setUploadPreview(null);
      padRef.current?.clear();
    } catch (e: any) {
      setError(e.message ?? "บันทึกลายเซ็นไม่สำเร็จ");
    } finally {
      setSignatureSaving(false);
    }
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    if (!signature?.hasSignature) {
      setError("กรุณาตั้งค่าลายเซ็นก่อนลงนาม");
      return;
    }
    const input = {
      operatorName: operatorName.trim(),
      maintenanceDate,
      isCompleted,
      resultDetail: resultDetail.trim(),
    };
    if (!input.operatorName || !input.resultDetail || !input.maintenanceDate) {
      setError("กรุณากรอกข้อมูลให้ครบ");
      return;
    }
    try {
      setSaving(true);
      setError(null);
      const view = mode === "create" ? await createRepairForm(ticketId, input) : await resignRepairForm(ticketId, input);
      onSaved(view);
    } catch (e: any) {
      // A double click or another agent already created it: show the existing form instead of an error.
      if (e instanceof RepairFormApiError && e.status === 409 && mode === "create") {
        onSaved(await getRepairForm(ticketId));
        return;
      }
      setError(e.message ?? "บันทึกไม่สำเร็จ");
    } finally {
      setSaving(false);
    }
  }

  const fieldClass =
    "w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100";

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 p-4 sm:items-center">
      <form
        role="dialog"
        aria-modal="true"
        onSubmit={handleSubmit}
        className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-5 py-4">
          <div>
            <h3 className="m-0 text-lg font-bold text-slate-950">
              {mode === "create" ? "แจ้งซ่อม" : "แก้ไขและลงนามใหม่"}
            </h3>
            <p className="m-0 mt-1 text-sm text-slate-500">ส่วนที่ 3 ผลการให้บริการ (Service Results)</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-slate-200 text-slate-600 hover:bg-slate-50"
            aria-label="ปิด"
          >
            <MdClose />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>
          )}

          <label className="block text-sm font-semibold text-slate-700">
            ชื่อเจ้าหน้าที่ (Operator name)
            <input value={operatorName} maxLength={120} onChange={(e) => setOperatorName(e.target.value)} className={cx(fieldClass, "mt-1")} />
          </label>

          <label className="block text-sm font-semibold text-slate-700">
            วันที่เข้าตรวจสอบเครื่องและเข้าซ่อมบำรุง (Date of maintenance)
            <input type="date" value={maintenanceDate} onChange={(e) => setMaintenanceDate(e.target.value)} className={cx(fieldClass, "mt-1")} />
          </label>

          <fieldset className="space-y-2">
            <legend className="text-sm font-semibold text-slate-700">ผลการดำเนินการ</legend>
            <label className="flex items-start gap-2 text-sm">
              <input type="radio" name="isCompleted" checked={isCompleted} onChange={() => setIsCompleted(true)} className="mt-1" />
              <span>ดำเนินการเรียบร้อย (Complete operation)</span>
            </label>
            <label className="flex items-start gap-2 text-sm">
              <input type="radio" name="isCompleted" checked={!isCompleted} onChange={() => setIsCompleted(false)} className="mt-1" />
              <span>ไม่สามารถดำเนินการซ่อมได้หรือต้องเปลี่ยนอุปกรณ์อะไหล่</span>
            </label>
          </fieldset>

          <label className="block text-sm font-semibold text-slate-700">
            {isCompleted ? "วิธีการแก้ปัญหา" : "อุปกรณ์ที่ต้องเปลี่ยน / สาเหตุ"}
            <textarea
              value={resultDetail}
              maxLength={600}
              rows={4}
              onChange={(e) => setResultDetail(e.target.value)}
              className={cx(fieldClass, "mt-1 resize-y")}
            />
            <span className="block text-right text-xs font-normal text-slate-400">{resultDetail.length}/600</span>
          </label>

          <section className="rounded-2xl border border-slate-200 bg-slate-50 p-3">
            <div className="flex items-center justify-between gap-2">
              <div className="text-sm font-semibold text-slate-700">ลายเซ็น</div>
              {signature?.hasSignature && !editingSignature && (
                <button
                  type="button"
                  onClick={() => setEditingSignature(true)}
                  className="rounded-full border border-slate-300 bg-white px-3 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                >
                  เปลี่ยนลายเซ็น
                </button>
              )}
            </div>

            {signature === null ? (
              <div className="py-4 text-sm text-slate-500">กำลังโหลดลายเซ็น...</div>
            ) : !editingSignature ? (
              <img
                src={mySignatureImageUrl(signature.updatedAt ?? "")}
                alt="ลายเซ็นของคุณ"
                className="mt-2 h-24 w-full rounded-xl border border-slate-200 bg-white object-contain"
              />
            ) : (
              <div className="mt-2 space-y-3">
                {!signature.hasSignature && (
                  <p className="m-0 text-xs text-slate-600">ยังไม่มีลายเซ็น วาดหรืออัปโหลดลายเซ็นครั้งเดียว ระบบจะใช้ซ้ำในใบแจ้งซ่อมถัดไป</p>
                )}
                <div className="flex gap-2">
                  {(["draw", "upload"] as const).map((tab) => (
                    <button
                      key={tab}
                      type="button"
                      onClick={() => setSignatureTab(tab)}
                      className={cx(
                        "inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold",
                        signatureTab === tab ? "bg-blue-600 text-white" : "border border-slate-300 bg-white text-slate-700",
                      )}
                    >
                      {tab === "draw" ? <><MdDraw /> วาด</> : <><MdUpload /> อัปโหลด</>}
                    </button>
                  ))}
                </div>

                {signatureTab === "draw" ? (
                  <div>
                    <SignaturePad ref={padRef} onChange={setHasInk} />
                    <div className="mt-1 flex justify-end">
                      <button type="button" onClick={() => padRef.current?.clear()} className="text-xs font-semibold text-slate-600 hover:underline">
                        ล้าง
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <input
                      type="file"
                      accept="image/png,image/jpeg"
                      onChange={(e) => chooseUpload(e.target.files?.[0] ?? null)}
                      className="block w-full text-sm"
                    />
                    <p className="m-0 text-xs text-slate-500">ไฟล์ PNG หรือ JPG ขนาดไม่เกิน 1 MB (แนะนำพื้นหลังโปร่งใสหรือสีขาว)</p>
                    {uploadPreview && (
                      <img src={uploadPreview} alt="ตัวอย่างลายเซ็น" className="h-24 w-full rounded-xl border border-slate-200 bg-white object-contain" />
                    )}
                  </div>
                )}

                <div className="flex justify-end gap-2">
                  {signature.hasSignature && (
                    <button
                      type="button"
                      onClick={() => setEditingSignature(false)}
                      className="rounded-full border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700"
                    >
                      ใช้ลายเซ็นเดิม
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={signatureSaving || (signatureTab === "draw" ? !hasInk : !uploadFile)}
                    onClick={handleSaveSignature}
                    className="rounded-full bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white disabled:bg-slate-300"
                  >
                    {signatureSaving ? "กำลังบันทึก..." : "บันทึกลายเซ็น"}
                  </button>
                </div>
              </div>
            )}
          </section>

          <p className="m-0 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
            เมื่อลงนามแล้วจะแก้ไขโดยตรงไม่ได้ การแก้ไขภายหลังจะบันทึกเป็นฉบับใหม่ และเก็บฉบับเดิมไว้ในประวัติเอกสาร
          </p>
        </div>

        <div className="flex gap-2 border-t border-slate-100 px-5 py-4">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-10 flex-1 items-center justify-center rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            ยกเลิก
          </button>
          <button
            type="submit"
            disabled={saving || !signature?.hasSignature || editingSignature}
            className="inline-flex h-10 flex-1 items-center justify-center rounded-xl bg-blue-600 text-sm font-semibold text-white hover:bg-blue-700 disabled:bg-slate-300"
          >
            {saving ? "กำลังบันทึก..." : "บันทึกและลงนาม"}
          </button>
        </div>
      </form>
    </div>
  );
}
