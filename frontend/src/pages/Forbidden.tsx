import { Link } from "react-router-dom";
/**
 * "Access denied" page (/forbidden?reason=...). Shown after a failed login, e.g. a non-university e-mail
 * (reason=unauthorized) or an account without a role.
 */
export default function Forbidden() {
  // Query-string parameters of the current URL.
  const params = new URLSearchParams(location.search);
  // Why access was denied (set by the backend redirect).
  const reason = params.get('reason');
  // Thai message shown to the user.
  const msg =
    reason === 'unauthorized'
      ? 'กรุณาใช้บัญชีอีเมลมหาวิทยาลัยที่มีสิทธิ์เข้าใช้งาน'
      : 'บัญชีของคุณไม่มีสิทธิ์เข้าถึงหน้านี้';
  return (
    <div className="utility-page">
      <div className="utility-card">
        <p>SRU HELPDESK · ACCESS DENIED</p>
        <h1>ไม่สามารถเข้าถึงหน้านี้ได้</h1>
        <p>{msg}</p>
        <Link to="/">กลับหน้าภาพรวมระบบ</Link>
      </div>
    </div>
  );
}
