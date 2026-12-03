/** Fixed notice telling users who to call if a request is not handled within 3 days or is closed too early. */
export default function ServiceAnnouncement() {
  return (
    <aside className="service-announcement" aria-label="ประกาศแจ้งผู้ใช้บริการ IT Support">
      <span className="announcement-icon" aria-hidden="true">⚠️</span>
      <div>
        <h2>ประกาศแจ้งผู้ใช้บริการ IT Support</h2>
        <p>กรณีแจ้งขอรับบริการผ่านระบบแล้วไม่ได้รับการดำเนินการให้แล้วเสร็จภายใน <strong>3 วัน</strong> หรือพบว่ามีการ <strong>เปลี่ยนสถานะเป็น “ปิดงาน” ทั้งที่ยังดำเนินการไม่แล้วเสร็จ</strong> กรุณาแจ้งหัวหน้างานศูนย์คอมพิวเตอร์ (น้องโมจิ) โทร. <a href="tel:0876898672"><strong>087-689-8672</strong></a> เพื่อประสานงาน ติดตาม และตรวจสอบการดำเนินงานต่อไป</p>
      </div>
    </aside>
  );
}
