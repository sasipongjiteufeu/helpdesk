# รายงานผลการปรับปรุงระบบ Helpdesk และความปลอดภัย

วันที่จัดทำ: 12 พฤศจิกายน 2569 (2026)
ระบบ: ระบบรับเรื่องและแก้ไขปัญหาไอที มหาวิทยาลัยราชภัฏสุราษฎร์ธานี

## 1. สรุปผลดำเนินงาน

ปรับปรุงส่วนติดต่อผู้ใช้ เพิ่มประกาศ IT Support และ Sidebar ตามสิทธิ์ ปรับ Login/Logout และการจัดการ session ปิดช่องทางเปลี่ยนสิทธิ์โดยไม่ได้รับอนุญาต ตรวจไฟล์แนบและคำขอ API เพิ่มมาตรการความปลอดภัย และอัปเดต dependencies โดยนำการแก้ไขไปใช้งานใน Docker local แล้ว

| รายการ | จำนวน | หน่วยนับ |
| --- | ---: | --- |
| ฟังก์ชันที่เพิ่ม | 15 | ฟังก์ชัน/เมธอดที่มีชื่อในโค้ด |
| ฟังก์ชันที่แก้ไข | 35 | ฟังก์ชัน/เมธอดที่มีชื่อในโค้ด |
| ฟังก์ชันที่ลบ | 1 | ฟังก์ชัน/เมธอดที่มีชื่อในโค้ด |
| รวมฟังก์ชันที่เปลี่ยนแปลง | 51 | ฟังก์ชัน/เมธอด ไม่ใช่จำนวนความสามารถบนหน้าจอ |
| รายการแพ็กเกจที่ npm audit แจ้งในขอบเขต production รอบแรก | 35 | Backend 24 + Frontend 11 |
| รายการแพ็กเกจที่ยังถูกแจ้งในขอบเขต production หลังแก้ | 3 | Backend ระดับ Moderate |
| จำนวนรายการแจ้งเตือนลดลงสุทธิ | 32 | ลดลงประมาณ 91.43% จาก 35 รายการ |
| ผลทดสอบ backend ที่บันทึกไว้ | 55 | ผ่านครบ 20 test suites |

**ข้อความสรุปที่ใช้ในรายงานได้:** “ดำเนินการปรับปรุงความปลอดภัยจากผลตรวจพบรายการแพ็กเกจที่มีช่องโหว่ 35 รายการ ลดรายการแจ้งเตือนคงเหลือ 3 รายการระดับ Moderate พร้อมเพิ่มฟังก์ชันในโค้ด 15 ฟังก์ชัน ปรับปรุง 35 ฟังก์ชัน และลบ 1 ฟังก์ชัน รวม 51 ฟังก์ชัน”

ไม่ควรใช้ข้อความว่า “แก้ช่องโหว่สำเร็จครบ 35 ช่องโหว่” เพราะตัวเลข 35 เป็นรายการแพ็กเกจที่เครื่องมือแจ้ง ไม่ใช่ช่องโหว่อิสระที่ยืนยันการโจมตีได้ 35 จุด และยังมีรายการคงเหลือ จำนวนลดลงสุทธิ 32 ไม่ใช่การจับคู่ advisory เดิมกับ advisory ใหม่ทีละรายการ

## 2. ขอบเขตและเกณฑ์การนับ

- เปรียบเทียบโค้ดก่อนเริ่มงานรอบนี้ commit '93033d4' กับผลสุดท้าย commit 'e44d5bc' ซึ่งรวม UI, Login/Logout, security hardening และการคืนหัวข้อ/รายละเอียดจริงบนหน้าสาธารณะ
- นับ function declaration, class method และตัวแปรที่มีชื่อซึ่งเก็บ arrow/function expression ใน 'backend/src' และ 'frontend/src'
- React component ที่ประกาศเป็นฟังก์ชันนับเป็น 1 ฟังก์ชัน; ฟังก์ชันย่อยที่มีชื่อ เช่น 'logout' และ 'cleanup' นับแยกตาม declaration จริง
- ฟังก์ชันเดียวที่ถูกแก้หลายครั้งนับเพียงครั้งเดียวตามผลสุดท้าย และการเพิ่มฟังก์ชันใหม่ไม่ถูกนับซ้ำเป็นการแก้ไข
- ไม่รวม constructor, anonymous callback, DTO, CSS, configuration, dependencies, scripts และ test cases ในยอด 51 ฟังก์ชัน งานเหล่านี้แสดงแยกด้านล่าง
- จำนวนฟังก์ชันที่แก้ไข 35 เป็นคนละตัวเลขกับรายการแพ็กเกจที่ audit แจ้ง 35 ห้ามนำมารวมกัน
- ความสามารถที่มีอยู่ก่อน commit เริ่มต้น เช่น ระบบประเมินคะแนน/รายงานสถิติ/ผู้ร่วมงาน ไม่ถูกนับว่าเพิ่มใหม่ในรอบนี้
- หลักฐานแบบเครื่องอ่าน: [function-inventory.json](function-inventory.json); สคริปต์ตรวจนับ: [generate-change-inventory.cjs](../scripts/generate-change-inventory.cjs)

## 3. รายการฟังก์ชันที่เพิ่ม — 15 ฟังก์ชัน

| ลำดับ | ฟังก์ชัน/เมธอด | ผลการดำเนินงาน | หลักฐานโค้ด |
| ---: | --- | --- | --- |
| 1 | `GoogleLoginGuard.getAuthenticateOptions` | ให้ Google แสดงหน้าเลือกบัญชีทุกครั้งที่เริ่มเข้าสู่ระบบ | [google-login.guard.ts](../backend/src/auth/google-login.guard.ts) บรรทัด 6 |
| 2 | `MysqlSessionStore.initialize` | เตรียมตาราง session ใน MySQL และตั้งรอบล้าง session ที่หมดอายุ | [mysql-session.store.ts](../backend/src/auth/mysql-session.store.ts) บรรทัด 21 |
| 3 | `MysqlSessionStore.get` | อ่าน session ที่ยังไม่หมดอายุจากฐานข้อมูล | [mysql-session.store.ts](../backend/src/auth/mysql-session.store.ts) บรรทัด 35 |
| 4 | `MysqlSessionStore.set` | บันทึกหรือปรับปรุง session พร้อมเวลาหมดอายุ | [mysql-session.store.ts](../backend/src/auth/mysql-session.store.ts) บรรทัด 46 |
| 5 | `MysqlSessionStore.destroy` | ลบ session จากฐานข้อมูลเมื่อออกจากระบบ | [mysql-session.store.ts](../backend/src/auth/mysql-session.store.ts) บรรทัด 55 |
| 6 | `MysqlSessionStore.close` | ปิด timer และ connection pool ของ session store | [mysql-session.store.ts](../backend/src/auth/mysql-session.store.ts) บรรทัด 60 |
| 7 | `sessionSecret` | ตรวจความยาว session secret และปฏิเสธการเริ่ม production เมื่อ secret ไม่เหมาะสม | [security.ts](../backend/src/auth/security.ts) บรรทัด 4 |
| 8 | `originProtection` | ตรวจ Origin/Referer ของคำขอที่เปลี่ยนข้อมูลให้มาจากเว็บไซต์ที่กำหนด | [security.ts](../backend/src/auth/security.ts) บรรทัด 14 |
| 9 | `sessionCookieOptions` | รวมการตั้งค่า cookie ไว้จุดเดียว และตรวจว่า deployment แบบ HTTPS ใช้ Secure cookie | [session-cookie.ts](../backend/src/auth/session-cookie.ts) บรรทัด 5 |
| 10 | `detectedType` | ตรวจ signature ของไฟล์ที่รับเข้า แทนการเชื่อ MIME ที่ผู้ส่งระบุเพียงอย่างเดียว | [upload-safety.ts](../backend/src/ticket/upload-safety.ts) บรรทัด 6 |
| 11 | `safeFileHeaders` | กำหนด header ของไฟล์แนบ พร้อม no-store/nosniff/sandbox และบังคับดาวน์โหลดไฟล์ที่ไม่ใช่รูปที่อนุญาต | [upload-safety.ts](../backend/src/ticket/upload-safety.ts) บรรทัด 19 |
| 12 | `UploadSafetyInterceptor.intercept` | ตรวจไฟล์แนบก่อนส่งต่อให้ service และจัดการกรณีตรวจสอบหรือทำรายการล้มเหลว | [upload-safety.ts](../backend/src/ticket/upload-safety.ts) บรรทัด 30 |
| 13 | `UploadSafetyInterceptor.intercept.cleanup` | ลบไฟล์ที่เพิ่งอัปโหลดเมื่อคำขอถูกปฏิเสธหรือเกิดข้อผิดพลาด | [upload-safety.ts](../backend/src/ticket/upload-safety.ts) บรรทัด 32 |
| 14 | `AppSidebar` | เพิ่ม Sidebar รวมเมนูตามสิทธิ์ พร้อมเมนูเปิด/ปิดบนมือถือ | [AppSidebar.tsx](../frontend/src/components/AppSidebar.tsx) บรรทัด 8 |
| 15 | `ServiceAnnouncement` | เพิ่มประกาศ IT Support ใช้ร่วมกัน 4 หน้า พร้อมเน้นเงื่อนไขและลิงก์โทรศัพท์ | [ServiceAnnouncement.tsx](../frontend/src/components/ServiceAnnouncement.tsx) บรรทัด 1 |

## 4. รายการฟังก์ชันที่แก้ไข — 35 ฟังก์ชัน

| ลำดับ | ฟังก์ชัน/เมธอด | ผลการดำเนินงาน | หลักฐานโค้ด |
| ---: | --- | --- | --- |
| 1 | `AuthController.googleAuth` | เปลี่ยน guard ของจุดเริ่ม Google Login เพื่อส่งตัวเลือกเลือกบัญชี | [auth.controller.ts](../backend/src/auth/auth.controller.ts) บรรทัด 12 |
| 2 | `AuthController.getMe` | เพิ่ม no-store ให้ข้อมูลสถานะผู้ใช้ไม่ถูก cache | [auth.controller.ts](../backend/src/auth/auth.controller.ts) บรรทัด 16 |
| 3 | `AuthController.logout` | เปลี่ยนเป็น POST ตรวจข้อผิดพลาดการล้าง session และลบ cookie ด้วยค่าตรงกับตอนสร้าง | [auth.controller.ts](../backend/src/auth/auth.controller.ts) บรรทัด 89 |
| 4 | `AppCacheService.set` | จำกัดจำนวน cache entries และกำจัดข้อมูลหมดอายุเมื่อเขียน cache | [app-cache.service.ts](../backend/src/cache/app-cache.service.ts) บรรทัด 28 |
| 5 | `bootstrap` | เพิ่ม security headers, rate limits, Origin protection, validation, MySQL session store และการตั้งค่า proxy/host | [main.ts](../backend/src/main.ts) บรรทัด 14 |
| 6 | `RoleController.assignRole` | เพิ่มการจัดการ input ไม่ครบแบบ HTTP 400 และอยู่ภายใต้การตรวจ Login/ADMIN ที่ controller | [role.controller.ts](../backend/src/role/role.controller.ts) บรรทัด 15 |
| 7 | `RoleController.removeRoleFromUserByEmail` | เพิ่มการจัดการ input ไม่ครบแบบ HTTP 400 และอยู่ภายใต้การตรวจ Login/ADMIN ที่ controller | [role.controller.ts](../backend/src/role/role.controller.ts) บรรทัด 22 |
| 8 | `TicketController.create` | เพิ่ม interceptor ตรวจความปลอดภัยไฟล์รูปที่แนบมากับ Ticket ใหม่ | [ticket.controller.ts](../backend/src/ticket/ticket.controller.ts) บรรทัด 41 |
| 9 | `TicketController.findAll` | รับ pagination ผ่าน DTO เพื่อให้ตรวจชนิดและช่วงค่าก่อนค้นข้อมูล | [ticket.controller.ts](../backend/src/ticket/ticket.controller.ts) บรรทัด 54 |
| 10 | `TicketController.findAllPublicPost` | ตรวจ pagination ของรายการสาธารณะแบบ POST ผ่าน DTO | [ticket.controller.ts](../backend/src/ticket/ticket.controller.ts) บรรทัด 61 |
| 11 | `TicketController.findAllPublic` | ตรวจ pagination ของรายการสาธารณะแบบ GET ผ่าน DTO | [ticket.controller.ts](../backend/src/ticket/ticket.controller.ts) บรรทัด 70 |
| 12 | `TicketController.findAllMine` | ตรวจ pagination ของรายการ Ticket ของตนเองผ่าน DTO | [ticket.controller.ts](../backend/src/ticket/ticket.controller.ts) บรรทัด 84 |
| 13 | `TicketController.getPicture` | ส่งรูปหลักด้วย security headers และ no-store | [ticket.controller.ts](../backend/src/ticket/ticket.controller.ts) บรรทัด 205 |
| 14 | `TicketController.getImage` | ส่งรูปที่เลือกด้วย security headers และ no-store | [ticket.controller.ts](../backend/src/ticket/ticket.controller.ts) บรรทัด 222 |
| 15 | `TicketController.createMessage` | เพิ่มการตรวจเนื้อไฟล์จริงและการจัดการไฟล์เมื่อแนบในข้อความสนทนา | [ticket.controller.ts](../backend/src/ticket/ticket.controller.ts) บรรทัด 264 |
| 16 | `TicketController.getMessageAttachment` | ส่งไฟล์แนบข้อความด้วยนโยบายดาวน์โหลดและ security headers | [ticket.controller.ts](../backend/src/ticket/ticket.controller.ts) บรรทัด 301 |
| 17 | `TicketController.update` | ใช้ DTO สำหรับแก้ไขบางฟิลด์ พร้อมตรวจไฟล์และจำกัดจำนวนรูป | [ticket.controller.ts](../backend/src/ticket/ticket.controller.ts) บรรทัด 359 |
| 18 | `TicketController.assign` | ใช้ DTO มอบหมายงานโดยเฉพาะ และส่งตัวตนผู้เรียกไปตรวจสิทธิ์ใน service | [ticket.controller.ts](../backend/src/ticket/ticket.controller.ts) บรรทัด 373 |
| 19 | `TicketController.changeStatus` | ใช้ DTO สถานะโดยเฉพาะ ไม่บังคับให้ส่งหัวข้อ/รายละเอียดซ้ำ | [ticket.controller.ts](../backend/src/ticket/ticket.controller.ts) บรรทัด 381 |
| 20 | `TicketService.findAllPublicPost` | กำหนดรายการฟิลด์สาธารณะอย่างชัดเจน แสดงหัวข้อ/รายละเอียดจริงตามที่ผู้ใช้อนุญาต พร้อมสถานะและวันที่ | [ticket.service.ts](../backend/src/ticket/ticket.service.ts) บรรทัด 389 |
| 21 | `TicketService.findAllPublic` | ใช้ข้อมูลและเงื่อนไขเดียวกับ POST เพื่อให้นโยบายงานค้าง/งานปิดตรงกัน | [ticket.service.ts](../backend/src/ticket/ticket.service.ts) บรรทัด 452 |
| 22 | `TicketService.updateFor` | ตรวจเจ้าของ ผู้รับผิดชอบ ผู้ร่วมงาน หรือ Admin ก่อนแก้ Ticket | [ticket.service.ts](../backend/src/ticket/ticket.service.ts) บรรทัด 844 |
| 23 | `TicketService.assign` | ตรวจผู้มีสิทธิ์ย้ายงาน และยืนยันว่าผู้รับมอบหมายมีบทบาท AGENT | [ticket.service.ts](../backend/src/ticket/ticket.service.ts) บรรทัด 889 |
| 24 | `TicketService.changeStatusFor` | ปรับชนิด input ให้ใช้ DTO สถานะที่ผ่าน validation โดยคงเงื่อนไขสิทธิ์เปลี่ยนสถานะ | [ticket.service.ts](../backend/src/ticket/ticket.service.ts) บรรทัด 1239 |
| 25 | `App` | เพิ่มโครง UI กลาง และให้เส้นทางเลือกบทบาทเดิม redirect ไปหน้าภาพรวม | [App.tsx](../frontend/src/App.tsx) บรรทัด 18 |
| 26 | `AppHeader` | ปรับปุ่ม Logout ให้ใช้ POST และโหลดหน้าใหม่เมื่อสำเร็จ | [AppHeader.tsx](../frontend/src/components/AppHeader.tsx) บรรทัด 10 |
| 27 | `AppHeaderBackend` | เพิ่ม Sidebar ในส่วนหัวร่วม และปรับโครงส่วนหัวให้สอดคล้องกับ UI ใหม่ | [AppHeaderBackend.tsx](../frontend/src/components/AppHeaderBackend.tsx) บรรทัด 18 |
| 28 | `AppHeaderBackend.logout` | ใช้ POST Logout แจ้งผลล้มเหลว และโหลดหน้าใหม่เพื่อล้างข้อมูลผู้ใช้/cache ในหน่วยความจำ | [AppHeaderBackend.tsx](../frontend/src/components/AppHeaderBackend.tsx) บรรทัด 24 |
| 29 | `AgentTicketsPage` | ถอดปุ่มเลือกบทบาทซ้ำออกจากหน้ารายการงานเจ้าหน้าที่ | [AgentTicketPage.tsx](../frontend/src/pages/AgentTicketPage.tsx) บรรทัด 153 |
| 30 | `Forbidden` | ปรับหน้าไม่มีสิทธิ์เป็นภาษาไทยพร้อมปุ่มกลับหน้าภาพรวม | [Forbidden.tsx](../frontend/src/pages/Forbidden.tsx) บรรทัด 2 |
| 31 | `Home` | เพิ่มประกาศเหนือการ์ดสรุป และถอดปุ่มเลือกบทบาทซ้ำจาก Dashboard | [Home.tsx](../frontend/src/pages/Home.tsx) บรรทัด 29 |
| 32 | `UserTicketsPage` | เพิ่มประกาศในรายการ Ticket ผู้ใช้ และถอดปุ่มเลือกบทบาทซ้ำ | [User.tsx](../frontend/src/pages/User.tsx) บรรทัด 97 |
| 33 | `UserCreateTicketPage` | เพิ่มประกาศ IT Support ในหน้าสร้าง Ticket | [UserCreateTicketPage.tsx](../frontend/src/pages/UserCreateTicketPage.tsx) บรรทัด 12 |
| 34 | `UserTicketInfoPage` | เพิ่มประกาศ IT Support ในหน้ารายละเอียด Ticket ผู้ใช้ | [UserTicketInfoPage.tsx](../frontend/src/pages/UserTicketInfoPage.tsx) บรรทัด 41 |
| 35 | `Welcome` | ปรับหน้ายินดีต้อนรับและลิงก์เข้าพื้นที่การทำงานให้ไปหน้าภาพรวม | [Welcome.tsx](../frontend/src/pages/Welcome.tsx) บรรทัด 2 |

## 5. รายการฟังก์ชันที่ลบ — 1 ฟังก์ชัน

| ลำดับ | ฟังก์ชัน/เมธอด | ผลการดำเนินงาน | หลักฐานโค้ด |
| ---: | --- | --- | --- |
| 1 | `AuthController.debugSession` | ลบเมธอดและ endpoint ที่เปิดเผยโครงสร้าง session/user สำหรับ debug | [auth.controller.ts](../backend/src/auth/auth.controller.ts) — อ้างอิงก่อนแก้ 93033d4 |

## 6. รายการที่ถอดออกหรือเลิกใช้ในส่วนติดต่อ/API

ตารางนี้อธิบายพฤติกรรมที่เลิกใช้ ไม่ให้นำจำนวนมาบวกกับ 51 ฟังก์ชัน เพราะบางรายการอยู่ภายในฟังก์ชันที่แก้ไขและบางรายการตรงกับฟังก์ชันที่ลบแล้ว

| รายการ | จุดที่เปลี่ยน | สถานะหลังปรับ |
| --- | --- | --- |
| การเลือก/เปลี่ยนบทบาทแบบแยกหน้า | Sidebar, Home, User, Agent และ route /choose-role | ใช้เมนูตามสิทธิ์จาก Sidebar; route เดิมยังอยู่เพื่อ redirect และไฟล์ ChooseRole.tsx ไม่ได้ถูกลบทางกายภาพ |
| Logout ผ่าน GET | /api/auth/logout และปุ่ม Logout | ใช้ POST แทน; GET เดิมไม่เปิดให้ใช้งาน |
| Debug session endpoint | /api/auth/debug/session | ลบ endpoint และเมธอด debugSession |

## 7. งานปรับปรุงเพิ่มเติมที่ไม่รวมในยอดฟังก์ชัน

| หมวด | สิ่งที่ทำ |
| --- | --- |
| ประกาศ | ข้อความตามผู้ใช้กำหนดครบถ้วน แสดงที่ Dashboard/รายการผู้ใช้/สร้าง Ticket/รายละเอียด Ticket พร้อมลิงก์โทรศัพท์ |
| Design | ธีมร่วมทั้งระบบ ตารางและแบบฟอร์ม รูปแบบหน้ารับเข้าใช้งาน รองรับมือถือ Sidebar เต็มความสูงและเลื่อนเฉพาะเมนู |
| OAuth | แก้ callback local ให้มี /api; เพิ่ม state และ PKCE ใน GoogleStrategy constructor; การเลือกบัญชีไม่ใช่การบังคับกรอกรหัสผ่านซ้ำ |
| สิทธิ์ | เพิ่ม Login/ADMIN guards ระดับ RoleController และจำกัดการแก้ไข/มอบหมาย Ticket |
| Validation | เพิ่มและปรับ DTO ของสถานะ การมอบหมาย pagination filter และ tag พร้อม global ValidationPipe |
| Upload | จำกัดขนาด 5 MB ต่อไฟล์ จำนวน 10 ไฟล์ fields/parts และใช้ชื่อไฟล์สุ่ม UUID |
| ข้อมูลสาธารณะ | ตามคำยืนยันล่าสุด แสดงหัวข้อ/รายละเอียด Ticket จริงเพื่อให้เห็นงานค้างและคิว แต่รายการสาธารณะไม่ส่งข้อมูลบัญชี เบอร์โทร หรือไฟล์แนบ |
| Session/ฐานข้อมูล | ใช้ MySQL session store อายุ 8 ชั่วโมง; ปิด TypeORM synchronize ใน production |
| Docker/deployment | ใช้ npm ci, ตัด devDependencies จาก runtime, เพิ่ม .dockerignore และ persistent uploads; จำกัดพอร์ต MySQL/phpMyAdmin ของ local เป็น loopback |
| Headers/requests | เพิ่ม CSP, frame protection, nosniff, referrer policy, no-store, rate limits และตรวจ origin ของ mutation requests |
| Secret/config | ย้าย literal credentials ออกจาก compose ที่ Git ติดตามไป ignored environment files; สร้าง session secrets ใหม่ แต่ยังไม่ได้ revoke credentials ภายนอก |
| Dependencies | อัปเดตแพ็กเกจที่แก้ได้ รวม Nodemailer 10.5.0; ไม่ฝืนอัปเกรด TypeORM ข้าม major โดยไม่มีการทดสอบ migration ครบ |
| เครื่องมือตรวจ | เพิ่ม scripts/verify-ui, check-local-security และ secure-config; เพิ่ม regression tests และซ่อม fixture/assertion เก่า |

## 8. ผลด้านความปลอดภัยก่อนและหลังปรับปรุง

### 8.1 รายการจาก npm audit ในขอบเขต production

| ระบบ | ก่อนแก้ | หลังแก้ | ลดลงสุทธิ |
| --- | ---: | ---: | ---: |
| Backend | 24 | 3 | 21 |
| Frontend | 11 | 0 | 11 |
| รวม | 35 | 3 | 32 |

| ความรุนแรงรวมสองฝั่ง | ก่อนแก้ | หลังแก้ |
| --- | ---: | ---: |
| Critical | 1 | 0 |
| High | 24 | 0 |
| Moderate | 9 | 3 |
| Low | 1 | 0 |
| รวม | 35 | 3 |

รายการคงเหลือ 3 รายการอยู่ใน chain TypeORM → glob/minimatch มีข้อเสนอให้อัปเกรด ORM ข้าม major จึงต้องทดสอบ schema migration และ query compatibility เพิ่มเติม จำนวนตาม npm อาจเปลี่ยนตามฐานข้อมูล advisory และ dependency tree; ตารางนี้ใช้ผลที่บันทึกไว้ในรอบงาน ไม่ได้รัน audit ใหม่เพื่อจัดทำรายงานนี้

เมื่อรวมเครื่องมือ build/test ของ backend ผลล่าสุดที่บันทึกไว้คือ 29 รายการ (Moderate 24, Low 5, High/Critical 0) ซึ่งเป็นคนละขอบเขตกับยอด production 35 เดิม ไม่ให้นำมารวมซ้ำ

### 8.2 ช่องโหว่และมาตรการในโค้ด application

แยกจากตัวเลข npm audit: ปิด API แก้สิทธิ์ที่ไม่ตรวจ Login/ADMIN, เพิ่ม OAuth state/PKCE, ตรวจสิทธิ์แก้และย้าย Ticket, ตรวจชนิดไฟล์และบังคับดาวน์โหลด active content, ปิด debug session, ตรวจ Origin ของคำขอเปลี่ยนข้อมูล และปรับ session/cookie/cache/headers ผลเหล่านี้ไม่ใช่รายการที่นำไปบวกเพื่อให้ครบ 35

## 9. ผลการทดสอบและการนำไปใช้

- Backend tests ผ่าน 55 เคสใน 20 suites ตามผลการทดสอบที่บันทึกไว้ในงานก่อนหน้า
- หลังคืนหัวข้อ/รายละเอียดจริงบนหน้าสาธารณะ build backend และชุดทดสอบสิทธิ์ Ticket 7 เคสผ่าน
- Backend/frontend build และการตรวจเมนูตามสิทธิ์ผ่าน
- ตรวจ Docker local จริง: role APIs ปฏิเสธผู้ไม่ล็อกอิน, callback state ผิดถูกปฏิเสธ, Origin protection, POST logout, cookie expiry, debug 404, pagination ผิดได้ 400 และ security headers
- ตรวจแล้วว่า public API กลับมาส่งหัวข้อและรายละเอียดจริงตามข้อกำหนดล่าสุด
- นำขึ้น Docker local แล้ว ยังไม่ได้ deploy production และยังไม่ได้ทดสอบ Google Login ด้วยบัญชีจริง/ส่ง SMTP หรือ Telegram จริง

## 10. งานคงเหลือ

1. เปลี่ยน/revoke credentials เดิมใน Google, SMTP, Telegram, ฐานข้อมูล และ JWT ตามที่ใช้งานจริง เพราะการย้ายไฟล์ไม่ทำให้ค่าเดิมหมดอายุและไม่ได้ล้าง Git history
2. วางแผนอัปเกรด TypeORM และ dependencies คงเหลือ พร้อมทดสอบ migration/query บน staging
3. ตรวจ reverse proxy, HTTPS/HSTS, authorized redirect URI และ trust proxy บน production จริง
4. ทดสอบครบกระบวนการด้วยบัญชีจริงแต่ละสิทธิ์ รวมไฟล์แนบเก่า แชต คะแนน รายงาน และระบบแจ้งเตือน
5. พิจารณา malware scanning, โควตาพื้นที่ไฟล์ต่อผู้ใช้ และ audit log ถาวรเพิ่มเติม

## 11. เอกสารประกอบ

- [รายงานตรวจพบก่อนแก้](../SECURITY_REVIEW.md)
- [ผลการแก้ไขและคู่มือ deployment](../SECURITY_HARDENING.md)
- [รายการฟังก์ชันที่นับจากโค้ด](function-inventory.json)

รายงานนี้สรุปงานที่ตรวจสอบได้ในรอบสนทนานี้ ไม่ได้เป็นการรับรองว่าระบบไม่มีช่องโหว่อื่น และไม่ได้รวมผลงานจาก commits ก่อนขอบเขตที่กำหนด
