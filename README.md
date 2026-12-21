# Teacher Exam Lab — Prototype v0.3

เว็บต้นแบบฝึกสอบครูผู้ช่วย ภาค ก พัฒนาด้วย HTML, CSS และ JavaScript แบบไม่ใช้ framework ใช้โทนฟ้า–ม่วงลาเวนเดอร์ พื้นหลังสว่าง การ์ดมุมมน และ Hero carousel 3 สไลด์

## วิธีเปิดใน Windows 11

1. แตกไฟล์ ZIP
2. เปิดโฟลเดอร์ `teacher-exam-lab-v0.3` ด้วย Visual Studio Code
3. ติดตั้งส่วนขยาย **Live Server** หากยังไม่มี
4. คลิกขวา `index.html` แล้วเลือก **Open with Live Server**
5. เว็บไซต์จะเปิดใน Edge หรือ Chrome

แนะนำให้ใช้ Live Server แทนการเปิดไฟล์ `index.html` โดยตรง เพราะโปรเจกต์ใช้ JavaScript modules

## ฟังก์ชันใน v0.3

- Dashboard โทนฟ้า–ม่วง พร้อม Hero carousel 3 สไลด์
- เมนูแนวนอนและเมนูย่อสำหรับหน้าจอมือถือ
- แบบทดสอบ English Vocabulary Diagnostic 10 ข้อ พร้อมตัวจับเวลา 15 นาที
- หมวดใหม่ **โคตรพ่อโคตรแม่คำศัพท์**: คลังทดลอง 578 คำศัพท์อังกฤษ–ไทย
- สุ่มคำถามได้สองทิศทาง: อังกฤษ → ไทย และไทย → อังกฤษ
- สุ่มลำดับตัวเลือก A–D ทุกข้อ และมี E = “ไม่รู้” เป็นตัวเลือกสุดท้าย
- ระบบคะแนน: ตอบถูก +1, ตอบผิด −0.5, ไม่รู้ 0
- Toggle **เฉลยเลย**: เปิดแล้วเฉลยทันทีเมื่อเลือกคำตอบ; ปิดแล้วกด “เฉลยคำตอบ” เพื่อแสดงเฉลยก่อนจึงไปข้อต่อไป และสามารถเปลี่ยนคำตอบก่อนเฉลยได้
- เลือกจำนวนข้อได้ 10, 20, 50, 100 หรือทั้งคลัง
- สรุปคะแนนสุทธิ จำนวนข้อถูก/ผิด/ไม่รู้ พร้อมเฉลยรายข้อ
- ปุ่ม **กูแค้น ไอ้เหี้ยกูแค้น** เริ่มรอบใหม่เฉพาะข้อที่ตอบผิดหรือไม่รู้ และสุ่มรูปแบบคำถาม/ตัวเลือกใหม่
- ดาวน์โหลดรายการคำศัพท์เป็น CSV ได้จากหน้า A1 Vocabulary
- บันทึกประวัติการฝึกและผลสอบใน LocalStorage
- สถิติ คะแนนเฉลี่ย คะแนนสูงสุด และกราฟคะแนนย้อนหลัง
- โปรไฟล์ผู้ใช้ในเครื่อง และ Export / Import JSON
- แยกชั้นการเข้าถึงข้อมูลไว้ใน `js/dataService.js` เพื่อเตรียมเชื่อมฐานข้อมูลในอนาคต

## ขอบเขตของคลัง A1

CEFR กำหนดความสามารถทางภาษาและช่วงคำศัพท์ในลักษณะคำ/วลีพื้นฐานที่เกี่ยวข้องกับสถานการณ์รูปธรรม ไม่ได้กำหนดคลังศัพท์ภาษาอังกฤษ A1 ชุดเดียวที่ทุกแหล่งต้องใช้ตรงกัน Oxford Learner’s Dictionaries อธิบายว่า CEFR ไม่ได้จัดระดับคำศัพท์รายคำโดยตรง ส่วน Cambridge English Vocabulary Profile ให้ข้อมูลเกี่ยวกับคำ ความหมาย และวลีที่สัมพันธ์กับระดับผู้เรียน

คลัง 578 คำในต้นแบบนี้เป็น **ชุดรวบรวมเพื่อทดลอง** โดยคัดเลือกคำพื้นฐานจาก A1 CEFR Word List ของ ESL Lounge และเสริมคำศัพท์ชีวิตประจำวันในหมวดที่เกี่ยวข้อง คำแปลไทยเป็น gloss สั้น ๆ เพื่อใช้ฝึก ไม่ใช่คำอธิบายครบทุกบริบท จึงไม่ควรอ้างว่าเป็นบัญชีคำศัพท์ A1 ที่ครบถ้วนอย่างเป็นทางการ

แหล่งอ้างอิง:
- ESL Lounge — A1 CEFR Vocabulary Word List: https://www.esl-lounge.com/student/reference/a1-cefr-vocabulary-word-list.php
- Cambridge — English Vocabulary Profile: https://englishprofile.org/?menu=english-vocabulary-profile
- Oxford Learner’s Dictionaries — About the CEFR wordlists: https://www.oxfordlearnersdictionaries.com/about/wordlists/cefr
- Council of Europe — Reference Level Descriptions: https://www.coe.int/en/web/common-european-framework-reference-languages/reference-level-descriptions

ดูรายละเอียดและดาวน์โหลดคำศัพท์ได้ใน `data/A1-VOCABULARY-SOURCES.md` และ `data/a1-vocabulary.csv`

## ทดสอบระบบ

- รันชุดทดสอบ logic: `npm test` (ต้องติดตั้ง Node.js)
- ตรวจขั้นตอนใช้งานจริงใน `TESTING.md`
- ควรทดสอบทั้งบนคอมพิวเตอร์และมือถือ รวมถึงทดลองรอบแก้มือก่อนเผยแพร่

## เผยแพร่ด้วย GitHub Pages

1. สร้าง Repository ใหม่บน GitHub
2. อัปโหลดไฟล์และโฟลเดอร์ทั้งหมด โดยให้ `index.html` อยู่ที่ root ของ repository
3. เข้า **Settings → Pages**
4. ในส่วน Build and deployment เลือก **Deploy from a branch**
5. เลือก branch `main` และ folder `/ (root)` แล้วกด Save
6. เปิด URL ที่ GitHub Pages แสดงให้หลังเผยแพร่

## ติดตั้งและใช้งานแบบ PWA

- เผยแพร่ผ่าน GitHub Pages หรือ HTTPS ก่อน (ระหว่างพัฒนาสามารถใช้ `localhost`)
- Android: เปิดเว็บไซต์ด้วย Chrome แล้วเลือก **Install app** หรือ **Add to Home screen**
- iPhone/iPad: เปิดด้วย Safari เลือก **Share → Add to Home Screen**
- การใช้งาน Offline ต้องเปิดเว็บขณะออนไลน์และรอให้ Service Worker ติดตั้งก่อน การเปิดครั้งแรกขณะ Offline ยังไม่สามารถติดตั้งหรือดาวน์โหลดไฟล์แอปได้
- ไฟล์ของแอปและคลังข้อสอบจะถูกแคชไว้ ส่วนโปรไฟล์และผลสอบยังอยู่ใน LocalStorage เดิม ไม่ถูกส่งหรือบันทึกลง Cache Storage
- รูปโปรไฟล์จัดเก็บแยกใน IndexedDB ตาม `profileId` โดยบันทึกภาพที่ครอบและย่อแล้วเป็น JPEG 512×512; ไม่เพิ่มข้อมูลรูปลง LocalStorage และยังไม่รวมรูปในไฟล์ JSON สำรอง
- ขนาดตัวอักษรและธีมสีตั้งค่าแยกตาม `profileId` ใน LocalStorage key `tel_settings_v1`; ไม่เปลี่ยน schema โปรไฟล์/คะแนน/ประวัติ และไม่ถูกรวมในไฟล์สำรองเดิม
- สีเริ่มต้นของ System UI ใช้สี Light จาก Manifest; เมื่อเปลี่ยน Light/Dark Mode หรือธีมสี หน้าเว็บจะอัปเดต `theme-color` ให้ตรงกับสีพื้นหลังของธีม เบราว์เซอร์หรือระบบปฏิบัติการอาจปรับสีไอคอน Status Bar เอง
- โดยปกติ Service Worker ใหม่จะรอให้ผู้ใช้ยืนยันผ่านแบนเนอร์หรือปุ่มอัปเดตใน Settings เมื่อเผยแพร่การเปลี่ยนแปลงใน Service Worker หรือไฟล์ที่แคช ให้เพิ่ม `cacheVersion` ใน `service-worker.js` ด้วย มิฉะนั้น Service Worker เดิมอาจไม่ตรวจพบไฟล์ใหม่
- เมื่อพบ Service Worker เวอร์ชันใหม่ หน้าเว็บจะแสดงแบนเนอร์ให้เลือกอัปเดตหรือไว้ภายหลัง และ Settings มีปุ่มตรวจสอบ/อัปเดตด้วย การอัปเดตจะรอจนจบข้อสอบหรือการฝึกก่อนเปิดใช้งาน Worker ใหม่และโหลดหน้าอีกครั้ง; ข้อมูล LocalStorage และรูปใน IndexedDB ไม่ถูกล้าง
- ไฟล์ Manifest และ Service Worker ใช้ path สัมพัทธ์ จึงรองรับทั้งโดเมน root และ GitHub Project Pages เช่น `/teacher-exam-lab/`

## ข้อจำกัดสำคัญ

- LocalStorage เก็บข้อมูลเฉพาะ browser profile และอุปกรณ์นั้น
- GitHub Pages เป็น static hosting ไม่ใช่ฐานข้อมูล
- ผู้ใช้แต่ละคนที่เปิดเว็บไซต์จะมีข้อมูล LocalStorage ของตนเอง
- ผู้ใช้สามารถแก้ไขข้อมูลใน browser ของตนเองได้ จึงไม่ควรใช้คะแนนนี้เป็นผลสอบที่มีผลอย่างเป็นทางการ
- Repository แบบ public ทำให้ source code และคลังคำศัพท์ใน JavaScript มองเห็นได้
- เวอร์ชันนี้ยังไม่มีระบบสมาชิก การยืนยันตัวตน หรือการซิงก์ข้อมูลระหว่างอุปกรณ์
- คำแปล A1 บางคำอาจมีความหมายอื่นตามบริบท คลังนี้ใช้คำแปลหลักหนึ่งรายการต่อคำเพื่อให้รูปแบบข้อสอบกระชับ

## โครงสร้างโปรเจกต์

```text
teacher-exam-lab-v0.3/
├── index.html
├── manifest.webmanifest
├── service-worker.js
├── offline.html
├── README.md
├── TESTING.md
├── package.json
├── css/
│   └── styles.css
├── icons/
│   ├── icon-192.png
│   ├── icon-512.png
│   ├── icon-maskable-512.png
│   └── apple-touch-icon.png
├── data/
│   ├── A1-VOCABULARY-SOURCES.md
│   └── a1-vocabulary.csv
├── tests/
│   └── vocab-engine.test.js
└── js/
    ├── app.js
    ├── profileImageStore.js
    ├── questions.js
    ├── vocab.js
    ├── vocabEngine.js
    ├── storage.js
    ├── dataService.js
    └── pwa.js
```

`dataService.js` เป็นชั้นกลางระหว่างหน้าจอกับระบบจัดเก็บข้อมูล เพื่อช่วยให้เปลี่ยนไปใช้ฐานข้อมูลออนไลน์ได้ง่ายขึ้น อย่างไรก็ตาม การเพิ่มระบบออนไลน์ยังต้องพัฒนาเรื่อง asynchronous operations, authentication, security rules และ data migration เพิ่มเติม

`profileImageStore.js` แยกการจัดเก็บรูปออกจากข้อมูลโปรไฟล์เดิม โดยใช้ `profileId` และเวลาแก้ไขเป็น metadata เพื่อให้ต่อยอดการซิงก์รูปขึ้น Cloud ได้ภายหลัง
