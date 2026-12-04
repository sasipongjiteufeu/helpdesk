import { ReactNode, useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { MdArrowBack, MdPrint } from "react-icons/md";
import { useRequireAuth } from "../hooks/useRequireAuth";
import {
  PROBLEM_TYPE_OPTIONS,
  RepairFormView,
  formatThaiDate,
  getRepairForm,
  versionSignatureUrl,
} from "../lib/repairFormApi";

/** Text on a dotted line, like the blanks of the paper form. */
function Blank({ children, className = "" }: { children?: ReactNode; className?: string }) {
  return <span className={`rf-blank ${className}`}>{children || " "}</span>;
}

/** "label ......value......" row. */
function Line({ th, en, children }: { th: string; en: string; children?: ReactNode }) {
  return (
    <div className="rf-line">
      <span className="rf-label">
        {th} <small>({en})</small>
      </span>
      <Blank>{children}</Blank>
    </div>
  );
}

const box = (checked: boolean) => (checked ? "☑" : "☐");

/** Keeps the report on one page: long ticket details are shortened. */
const clamp = (text: string, max: number) => (text.length > max ? `${text.slice(0, max)}…` : text);

/**
 * /ticket/:id/repair-form/report: the ARIT "แบบฟอร์มการแจ้งซ่อมคอมพิวเตอร์" filled from the LATEST
 * FROZEN VERSION (not live data), with the agent's signature, version number and fingerprint.
 * "พิมพ์ / บันทึก PDF" uses the browser's print dialog.
 */
export default function RepairFormReportPage() {
  const { user, loading: authLoading } = useRequireAuth();
  const { id } = useParams<{ id: string }>();
  const nav = useNavigate();
  const [view, setView] = useState<RepairFormView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const signatureRef = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    if (!id || !user) return;
    getRepairForm(id)
      .then(setView)
      .catch((e: Error) => setError(e.message));
  }, [id, user]);

  async function handlePrint() {
    await document.fonts.ready;
    try {
      await signatureRef.current?.decode();
    } catch {
      // image missing: print without it
    }
    window.print();
  }

  if (authLoading || !user) return <div className="repair-report-page">กำลังโหลด...</div>;

  const form = view?.repairForm;
  const s = form?.snapshot;

  return (
    <div className="repair-report-page">
      <div className="no-print rf-toolbar">
        <button type="button" onClick={() => (window.history.length > 1 ? nav(-1) : nav("/"))}>
          <MdArrowBack /> กลับ
        </button>
        <button type="button" className="rf-primary" disabled={!s} onClick={handlePrint}>
          <MdPrint /> พิมพ์ / บันทึก PDF
        </button>
      </div>

      {error && <div className="no-print rf-notice rf-danger">{error}</div>}
      {view && !form && <div className="no-print rf-notice">ยังไม่มีใบแจ้งซ่อมสำหรับ Ticket นี้</div>}
      {s && !s.user.submittedAt && (
        <div className="no-print rf-notice">ผู้แจ้งยังไม่ได้กรอกข้อมูลส่วนที่ 1 และ 2</div>
      )}

      {form && !s && <div className="rf-notice rf-danger">ข้อมูลไม่ตรงกับที่ลงนามไว้ ไม่สามารถแสดงเอกสารได้</div>}

      {form && s && (
        <article className="repair-sheet">
          <table className="rf-header">
            <tbody>
              <tr>
                <td rowSpan={2} className="rf-logo">
                  <img src="/logo-ARIT.png" alt="ARIT" />
                </td>
                <td>
                  <strong>ศูนย์คอมพิวเตอร์และสารสนเทศ สำนักวิทยบริการและเทคโนโลยีสารสนเทศ</strong>
                  <br />
                  Computer and IT Center, Academic Resources and Information Technology
                </td>
              </tr>
              <tr>
                <td>
                  <strong>แบบฟอร์มการแจ้งซ่อมคอมพิวเตอร์</strong>
                  <br />
                  Request Form for Computer Repairing
                </td>
              </tr>
            </tbody>
          </table>

          <p className="rf-salutation">
            <strong>เรียน ผู้อำนวยการสำนักวิทยบริการและเทคโนโลยีสารสนเทศ</strong>
            <br />
            <strong>Dear Director of Academic Resources and Information Technology Institution</strong>
          </p>

          <div className="rf-box">
            <div className="rf-bar">ส่วนที่ 1 ผู้แจ้งซ่อม (User)</div>
            <div className="rf-body">
              <Line th="วันที่ขอใช้บริการ" en="Date of Request">{formatThaiDate(s.ticket.createdAt)}</Line>
              <Line th="ชื่อผู้ขอใช้บริการ" en="Name of User">{s.ticket.requesterName}</Line>
              <div className="rf-row">
                <Line th="ตำแหน่ง" en="Position">{s.user.position}</Line>
                <Line th="สังกัดหน่วยงาน" en="Faculty/Department">{s.user.department}</Line>
              </div>
              <div className="rf-row">
                <Line th="โทรศัพท์" en="Mobile">{s.user.phoneTel}</Line>
                <Line th="โทรศัพท์ภายใน" en="Extension No.">{s.user.extensionTel}</Line>
              </div>
              <Line th="หมายเลขครุภัณฑ์" en="Computer ID. No.">{s.user.assetCode}</Line>
            </div>

            <div className="rf-bar">ส่วนที่ 2 รายละเอียดปัญหาที่เกิดขึ้นกับอุปกรณ์ของผู้ใช้บริการ (Details)</div>
            <div className="rf-body">
              <div>ปัญหา/อาการเสีย (Problems)</div>
              <div className="rf-checks">
                {PROBLEM_TYPE_OPTIONS.map((option) => {
                  const checked = s.user.problemTypes.includes(option.value);
                  const detail =
                    option.value === "SOFTWARE" ? s.user.softwareDetail : option.value === "OTHER" ? s.user.otherDetail : null;
                  const wide = option.value === "SOFTWARE" || option.value === "OTHER";
                  return (
                    <div key={option.value} className={wide ? "rf-check rf-wide" : "rf-check"}>
                      <span className="rf-box-mark">{box(checked)}</span> {option.th} ({option.en})
                      {wide && <Blank>{checked ? detail : ""}</Blank>}
                    </div>
                  );
                })}
              </div>
              <Line th="รายละเอียดปัญหา/อาการเสีย" en="Problem details">
                {s.ticket.title} — {clamp(s.ticket.detail, 500)}
              </Line>
              {/* The requester signs by hand: every line stays blank, with no printed name. */}
              <div className="rf-sign">
                <div>ลงชื่อ (Sign) <Blank className="rf-sign-blank" /></div>
                <div>( <Blank className="rf-sign-name" /> )</div>
                <div>วันที่ (Date) <Blank className="rf-sign-date" /></div>
              </div>
            </div>

            <div className="rf-bar">ส่วนที่ 3 ผลการให้บริการ (Service Results)</div>
            <div className="rf-body">
              <Line th="ผู้ดำเนินการ" en="Operator">{s.agent.operatorName}</Line>
              <Line th="วันที่เข้าตรวจสอบเครื่องและเข้าซ่อมบำรุง" en="Date of maintenance">
                {formatThaiDate(s.agent.maintenanceDate)}
              </Line>
              <div className="rf-result">
                <span className="rf-box-mark">{box(s.agent.isCompleted)}</span> ดำเนินการเรียบร้อย (Complete operation)
                สามารถแก้ไขปัญหาอาการเสียได้เรียบร้อย วิธีการแก้ปัญหา <small>(Able to solve the problem completely by)</small>
                <Blank className="rf-multiline">{s.agent.isCompleted ? s.agent.resultDetail : ""}</Blank>
              </div>
              <div className="rf-result">
                <span className="rf-box-mark">{box(!s.agent.isCompleted)}</span> ไม่สามารถดำเนินการซ่อมได้หรือต้องเปลี่ยนอุปกรณ์อะไหล่ ดังนี้{" "}
                <small>(Disable to solve the problem because the following equipment (s) need to be changed)</small>
                <Blank className="rf-multiline">{!s.agent.isCompleted ? s.agent.resultDetail : ""}</Blank>
              </div>
              <div className="rf-sign">
                <div className="rf-sign-image-row">
                  ลงชื่อ (sign)
                  <span className="rf-blank rf-sign-blank rf-sign-image">
                    {s.agent.signatureSha256 && (
                      <img ref={signatureRef} src={versionSignatureUrl(id!, form.versionNo)} alt="ลายเซ็นเจ้าหน้าที่" />
                    )}
                  </span>
                </div>
                <div>( <Blank className="rf-sign-name">{s.agent.operatorName}</Blank> )</div>
                <div>วันที่ (Date) <Blank className="rf-sign-date">{formatThaiDate(s.agent.signedAt)}</Blank></div>
              </div>
            </div>
          </div>

          {s.approval && (
            <p className="rf-approval">
              แก้ไขข้อมูลผู้แจ้งตามคำขอ อนุมัติโดย {s.approval.approvedByName} เมื่อ {formatThaiDate(s.approval.approvedAt)}
            </p>
          )}

          <p className="rf-footer">
            ติดต่อสอบถามรายละเอียดเพิ่มเติม ศูนย์คอมพิวเตอร์และสารสนเทศ สำนักวิทยบริการและเทคโนโลยีสารสนเทศ ชั้น ๑ อาคารทีปังกรรัศมีโชติ โทร ๕๑๐๐
          </p>
          <p className={form.integrity === "OK" ? "rf-fingerprint" : "rf-fingerprint rf-danger"}>
            {form.integrity === "OK" ? "" : "⚠ ข้อมูลไม่ตรงกับที่ลงนามไว้ · "}
            ฉบับที่ {form.versionNo} · รหัสตรวจสอบ {form.contentHash}
          </p>
        </article>
      )}
    </div>
  );
}
