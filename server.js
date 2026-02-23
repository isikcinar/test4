const express = require("express");
const path = require("path");
const fs = require("fs");
const helmet = require("helmet");
const morgan = require("morgan");
const compression = require("compression");
const rateLimit = require("express-rate-limit");
const cookieParser = require("cookie-parser");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const Database = require("better-sqlite3");

const app = express();
const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET || "degistir_bunu_super_secret_v35";
const DB_FILE = path.join(__dirname, "isik_odyoloji_v35.db");

if (!fs.existsSync(path.join(__dirname, "public"))) {
  fs.mkdirSync(path.join(__dirname, "public"), { recursive: true });
}

const db = new Database(DB_FILE);
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

function initDb() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      clinic_name TEXT NOT NULL DEFAULT 'Işık Odyoloji Merkezi',
      phone TEXT NOT NULL DEFAULT '0530 472 8626',
      address TEXT NOT NULL DEFAULT 'Aşağıkoca Mahallesi Mardin Sokak No:2 Bornova',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    INSERT INTO settings (id, clinic_name, phone, address)
    VALUES (1, 'Işık Odyoloji Merkezi', '0530 472 8626', 'Aşağıkoca Mahallesi Mardin Sokak No:2 Bornova')
    ON CONFLICT(id) DO NOTHING;

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('admin','audiologist','receptionist')) DEFAULT 'audiologist',
      is_active INTEGER NOT NULL DEFAULT 1,
      last_login_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS patients (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      first_name TEXT NOT NULL,
      last_name TEXT NOT NULL,
      national_id TEXT,
      birth_date TEXT,
      gender TEXT,
      phone TEXT,
      email TEXT,
      address TEXT,
      notes TEXT,
      created_by INTEGER,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS measurements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      patient_id INTEGER NOT NULL,
      test_date TEXT NOT NULL,
      right_pta REAL,
      left_pta REAL,
      srt_right REAL,
      srt_left REAL,
      sds_right REAL,
      sds_left REAL,
      tympanogram_right TEXT,
      tympanogram_left TEXT,
      diagnosis TEXT,
      recommendation TEXT,
      device_status TEXT,
      notes TEXT,
      created_by INTEGER,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE CASCADE,
      FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS appointments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      patient_id INTEGER NOT NULL,
      appointment_date TEXT NOT NULL,
      service_type TEXT,
      status TEXT NOT NULL CHECK(status IN ('planned','confirmed','completed','cancelled')) DEFAULT 'planned',
      notes TEXT,
      created_by INTEGER,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE CASCADE,
      FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER,
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id INTEGER,
      meta_json TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE INDEX IF NOT EXISTS idx_patients_name ON patients(last_name, first_name);
    CREATE INDEX IF NOT EXISTS idx_measurements_patient_date ON measurements(patient_id, test_date DESC);
    CREATE INDEX IF NOT EXISTS idx_appointments_date ON appointments(appointment_date);
    CREATE INDEX IF NOT EXISTS idx_audit_created_at ON audit_logs(created_at DESC);
  `);

  const adminExists = db.prepare("SELECT id FROM users WHERE email = ?").get("admin@isikodyoloji.com");
  if (!adminExists) {
    const passwordHash = bcrypt.hashSync("Admin123!", 10);
    db.prepare(`
      INSERT INTO users (full_name, email, password_hash, role)
      VALUES (?, ?, ?, ?)
    `).run("Sistem Yöneticisi", "admin@isikodyoloji.com", passwordHash, "admin");
    console.log("✅ Varsayılan admin oluşturuldu: admin@isikodyoloji.com / Admin123!");
  }
}
initDb();

function sanitizeText(value, max = 5000) {
  if (value === undefined || value === null) return null;
  const s = String(value).trim();
  return s.length > max ? s.slice(0, max) : s;
}
function sanitizeEmail(email) {
  const e = sanitizeText(email, 255);
  if (!e) return null;
  const ok = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
  return ok ? e.toLowerCase() : null;
}
function sanitizeDate(d) {
  if (!d) return null;
  const s = String(d).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  return null;
}
function sanitizeDateTime(d) {
  if (!d) return null;
  const s = String(d).trim();
  // YYYY-MM-DDTHH:mm (frontend datetime-local)
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(s)) return s;
  // already sqlite-ish
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}/.test(s)) return s;
  return null;
}
function numOrNull(v) {
  if (v === "" || v === null || v === undefined) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}
function signToken(user) {
  return jwt.sign(
    { id: user.id, role: user.role, full_name: user.full_name, email: user.email },
    JWT_SECRET,
    { expiresIn: "12h" }
  );
}
function setAuthCookie(res, token) {
  res.cookie("auth_token", token, {
    httpOnly: true,
    sameSite: "lax",
    secure: false, // production'da HTTPS varsa true
    maxAge: 12 * 60 * 60 * 1000
  });
}
function clearAuthCookie(res) {
  res.clearCookie("auth_token");
}
function auth(requiredRoles = []) {
  return (req, res, next) => {
    try {
      const token = req.cookies.auth_token;
      if (!token) return res.status(401).json({ error: "Oturum bulunamadı." });
      const payload = jwt.verify(token, JWT_SECRET);
      req.user = payload;
      if (requiredRoles.length && !requiredRoles.includes(payload.role)) {
        return res.status(403).json({ error: "Bu işlem için yetkiniz yok." });
      }
      next();
    } catch (e) {
      return res.status(401).json({ error: "Geçersiz oturum." });
    }
  };
}
function logAudit(userId, action, entityType, entityId = null, meta = {}) {
  try {
    db.prepare(`
      INSERT INTO audit_logs (user_id, action, entity_type, entity_id, meta_json)
      VALUES (?, ?, ?, ?, ?)
    `).run(userId || null, action, entityType, entityId, JSON.stringify(meta || {}));
  } catch (e) {
    console.error("Audit log error:", e.message);
  }
}
function ok(res, data = {}, message = null) {
  return res.json({ ok: true, message, data });
}
function bad(res, message = "Geçersiz istek", code = 400) {
  return res.status(code).json({ error: message });
}

app.use(helmet({
  contentSecurityPolicy: false // CDN Chart.js kullandığımız için kapatıldı (isteğe bağlı sıkılaştırılır)
}));
app.use(compression());
app.use(morgan("dev"));
app.use(express.json({ limit: "2mb" }));
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());

const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 180,
  standardHeaders: true,
  legacyHeaders: false
});
app.use("/api", apiLimiter);

app.use(express.static(path.join(__dirname, "public")));

/* =========================
   AUTH
========================= */
app.post("/api/auth/login", (req, res) => {
  const email = sanitizeEmail(req.body.email);
  const password = String(req.body.password || "");
  if (!email || !password) return bad(res, "E-posta ve şifre zorunlu.");

  const user = db.prepare(`
    SELECT id, full_name, email, role, password_hash, is_active
    FROM users WHERE email = ?
  `).get(email);

  if (!user) return bad(res, "Kullanıcı bulunamadı.", 401);
  if (!user.is_active) return bad(res, "Hesap pasif durumda.", 403);

  const isMatch = bcrypt.compareSync(password, user.password_hash);
  if (!isMatch) return bad(res, "Şifre hatalı.", 401);

  db.prepare("UPDATE users SET last_login_at = datetime('now'), updated_at = datetime('now') WHERE id = ?")
    .run(user.id);

  const token = signToken(user);
  setAuthCookie(res, token);
  logAudit(user.id, "LOGIN", "auth", null, { email: user.email });

  return ok(res, {
    user: {
      id: user.id,
      full_name: user.full_name,
      email: user.email,
      role: user.role
    }
  }, "Giriş başarılı.");
});

app.post("/api/auth/logout", auth(), (req, res) => {
  clearAuthCookie(res);
  logAudit(req.user.id, "LOGOUT", "auth");
  return ok(res, {}, "Çıkış yapıldı.");
});

app.get("/api/auth/me", auth(), (req, res) => {
  const user = db.prepare(`
    SELECT id, full_name, email, role, is_active, last_login_at, created_at
    FROM users WHERE id = ?
  `).get(req.user.id);
  if (!user) return bad(res, "Kullanıcı bulunamadı.", 404);
  return ok(res, { user });
});

app.post("/api/auth/change-password", auth(), (req, res) => {
  const currentPassword = String(req.body.currentPassword || "");
  const newPassword = String(req.body.newPassword || "");
  if (!currentPassword || !newPassword) return bad(res, "Mevcut ve yeni şifre zorunlu.");
  if (newPassword.length < 8) return bad(res, "Yeni şifre en az 8 karakter olmalı.");

  const user = db.prepare("SELECT id, password_hash FROM users WHERE id = ?").get(req.user.id);
  if (!user) return bad(res, "Kullanıcı bulunamadı.", 404);

  const okCurrent = bcrypt.compareSync(currentPassword, user.password_hash);
  if (!okCurrent) return bad(res, "Mevcut şifre yanlış.", 401);

  const hash = bcrypt.hashSync(newPassword, 10);
  db.prepare("UPDATE users SET password_hash = ?, updated_at = datetime('now') WHERE id = ?")
    .run(hash, req.user.id);

  logAudit(req.user.id, "CHANGE_PASSWORD", "users", req.user.id);
  return ok(res, {}, "Şifre güncellendi.");
});

/* =========================
   SETTINGS
========================= */
app.get("/api/settings", auth(), (req, res) => {
  const settings = db.prepare("SELECT * FROM settings WHERE id = 1").get();
  return ok(res, { settings });
});

app.put("/api/settings", auth(["admin"]), (req, res) => {
  const clinic_name = sanitizeText(req.body.clinic_name, 200);
  const phone = sanitizeText(req.body.phone, 50);
  const address = sanitizeText(req.body.address, 500);

  if (!clinic_name || !phone || !address) return bad(res, "Klinik adı, telefon ve adres zorunlu.");

  db.prepare(`
    UPDATE settings
    SET clinic_name = ?, phone = ?, address = ?, updated_at = datetime('now')
    WHERE id = 1
  `).run(clinic_name, phone, address);

  logAudit(req.user.id, "UPDATE", "settings", 1, { clinic_name, phone });
  return ok(res, { settings: db.prepare("SELECT * FROM settings WHERE id = 1").get() }, "Ayarlar güncellendi.");
});

/* =========================
   USERS (Admin)
========================= */
app.get("/api/users", auth(["admin"]), (req, res) => {
  const users = db.prepare(`
    SELECT id, full_name, email, role, is_active, last_login_at, created_at
    FROM users
    ORDER BY created_at DESC
  `).all();
  return ok(res, { users });
});

app.post("/api/users", auth(["admin"]), (req, res) => {
  const full_name = sanitizeText(req.body.full_name, 120);
  const email = sanitizeEmail(req.body.email);
  const password = String(req.body.password || "");
  const role = ["admin", "audiologist", "receptionist"].includes(req.body.role) ? req.body.role : "audiologist";

  if (!full_name || !email || password.length < 8) {
    return bad(res, "Ad soyad, geçerli e-posta ve min. 8 karakter şifre zorunlu.");
  }

  const exists = db.prepare("SELECT id FROM users WHERE email = ?").get(email);
  if (exists) return bad(res, "Bu e-posta zaten kayıtlı.");

  const hash = bcrypt.hashSync(password, 10);
  const result = db.prepare(`
    INSERT INTO users (full_name, email, password_hash, role)
    VALUES (?, ?, ?, ?)
  `).run(full_name, email, hash, role);

  logAudit(req.user.id, "CREATE", "users", result.lastInsertRowid, { email, role });
  return ok(res, { id: result.lastInsertRowid }, "Kullanıcı oluşturuldu.");
});

app.put("/api/users/:id", auth(["admin"]), (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return bad(res, "Geçersiz kullanıcı ID.");

  const user = db.prepare("SELECT * FROM users WHERE id = ?").get(id);
  if (!user) return bad(res, "Kullanıcı bulunamadı.", 404);

  const full_name = sanitizeText(req.body.full_name, 120) || user.full_name;
  const role = ["admin", "audiologist", "receptionist"].includes(req.body.role) ? req.body.role : user.role;
  const is_active = req.body.is_active === undefined ? user.is_active : (req.body.is_active ? 1 : 0);

  db.prepare(`
    UPDATE users
    SET full_name = ?, role = ?, is_active = ?, updated_at = datetime('now')
    WHERE id = ?
  `).run(full_name, role, is_active, id);

  logAudit(req.user.id, "UPDATE", "users", id, { full_name, role, is_active });
  return ok(res, {}, "Kullanıcı güncellendi.");
});

app.post("/api/users/:id/reset-password", auth(["admin"]), (req, res) => {
  const id = Number(req.params.id);
  const newPassword = String(req.body.newPassword || "");
  if (!Number.isInteger(id)) return bad(res, "Geçersiz kullanıcı ID.");
  if (newPassword.length < 8) return bad(res, "Yeni şifre en az 8 karakter olmalı.");

  const user = db.prepare("SELECT id FROM users WHERE id = ?").get(id);
  if (!user) return bad(res, "Kullanıcı bulunamadı.", 404);

  const hash = bcrypt.hashSync(newPassword, 10);
  db.prepare("UPDATE users SET password_hash = ?, updated_at = datetime('now') WHERE id = ?")
    .run(hash, id);

  logAudit(req.user.id, "RESET_PASSWORD", "users", id);
  return ok(res, {}, "Şifre sıfırlandı.");
});

/* =========================
   PATIENTS
========================= */
app.get("/api/patients", auth(), (req, res) => {
  const q = sanitizeText(req.query.q, 100) || "";
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
  const offset = (page - 1) * limit;

  const params = [];
  let where = "";
  if (q) {
    where = `
      WHERE (
        lower(first_name) LIKE ? OR
        lower(last_name) LIKE ? OR
        lower(COALESCE(phone,'')) LIKE ? OR
        lower(COALESCE(national_id,'')) LIKE ?
      )
    `;
    const like = `%${q.toLowerCase()}%`;
    params.push(like, like, like, like);
  }

  const total = db.prepare(`SELECT COUNT(*) as c FROM patients ${where}`).get(...params).c;
  const rows = db.prepare(`
    SELECT p.*,
      (SELECT COUNT(*) FROM measurements m WHERE m.patient_id = p.id) as measurement_count,
      (SELECT MAX(test_date) FROM measurements m WHERE m.patient_id = p.id) as last_test_date
    FROM patients p
    ${where}
    ORDER BY p.updated_at DESC, p.id DESC
    LIMIT ? OFFSET ?
  `).all(...params, limit, offset);

  return ok(res, {
    items: rows,
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit) }
  });
});

app.post("/api/patients", auth(), (req, res) => {
  const first_name = sanitizeText(req.body.first_name, 80);
  const last_name = sanitizeText(req.body.last_name, 80);

  if (!first_name || !last_name) return bad(res, "Ad ve soyad zorunlu.");

  const data = {
    first_name,
    last_name,
    national_id: sanitizeText(req.body.national_id, 20),
    birth_date: sanitizeDate(req.body.birth_date),
    gender: sanitizeText(req.body.gender, 20),
    phone: sanitizeText(req.body.phone, 30),
    email: sanitizeEmail(req.body.email),
    address: sanitizeText(req.body.address, 500),
    notes: sanitizeText(req.body.notes, 5000),
    created_by: req.user.id
  };

  const result = db.prepare(`
    INSERT INTO patients
    (first_name, last_name, national_id, birth_date, gender, phone, email, address, notes, created_by)
    VALUES (@first_name, @last_name, @national_id, @birth_date, @gender, @phone, @email, @address, @notes, @created_by)
  `).run(data);

  logAudit(req.user.id, "CREATE", "patients", result.lastInsertRowid, { first_name, last_name });
  return ok(res, { id: result.lastInsertRowid }, "Hasta kaydı oluşturuldu.");
});

app.put("/api/patients/:id", auth(), (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return bad(res, "Geçersiz hasta ID.");

  const p = db.prepare("SELECT * FROM patients WHERE id = ?").get(id);
  if (!p) return bad(res, "Hasta bulunamadı.", 404);

  const data = {
    id,
    first_name: sanitizeText(req.body.first_name, 80) || p.first_name,
    last_name: sanitizeText(req.body.last_name, 80) || p.last_name,
    national_id: sanitizeText(req.body.national_id, 20) ?? p.national_id,
    birth_date: sanitizeDate(req.body.birth_date) ?? p.birth_date,
    gender: sanitizeText(req.body.gender, 20) ?? p.gender,
    phone: sanitizeText(req.body.phone, 30) ?? p.phone,
    email: sanitizeEmail(req.body.email) ?? p.email,
    address: sanitizeText(req.body.address, 500) ?? p.address,
    notes: sanitizeText(req.body.notes, 5000) ?? p.notes
  };

  db.prepare(`
    UPDATE patients
    SET first_name=@first_name, last_name=@last_name, national_id=@national_id, birth_date=@birth_date,
        gender=@gender, phone=@phone, email=@email, address=@address, notes=@notes,
        updated_at = datetime('now')
    WHERE id=@id
  `).run(data);

  logAudit(req.user.id, "UPDATE", "patients", id, { first_name: data.first_name, last_name: data.last_name });
  return ok(res, {}, "Hasta kaydı güncellendi.");
});

app.delete("/api/patients/:id", auth(["admin", "audiologist"]), (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return bad(res, "Geçersiz hasta ID.");

  const p = db.prepare("SELECT id, first_name, last_name FROM patients WHERE id = ?").get(id);
  if (!p) return bad(res, "Hasta bulunamadı.", 404);

  db.prepare("DELETE FROM patients WHERE id = ?").run(id);
  logAudit(req.user.id, "DELETE", "patients", id, { name: `${p.first_name} ${p.last_name}` });
  return ok(res, {}, "Hasta kaydı silindi.");
});

/* =========================
   MEASUREMENTS
========================= */
app.get("/api/measurements", auth(), (req, res) => {
  const q = sanitizeText(req.query.q, 100) || "";
  const patientId = req.query.patient_id ? Number(req.query.patient_id) : null;
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
  const offset = (page - 1) * limit;

  const clauses = [];
  const params = [];

  if (q) {
    clauses.push(`(
      lower(p.first_name) LIKE ? OR
      lower(p.last_name) LIKE ? OR
      lower(COALESCE(m.diagnosis,'')) LIKE ? OR
      lower(COALESCE(m.device_status,'')) LIKE ?
    )`);
    const like = `%${q.toLowerCase()}%`;
    params.push(like, like, like, like);
  }

  if (Number.isInteger(patientId)) {
    clauses.push(`m.patient_id = ?`);
    params.push(patientId);
  }

  const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";

  const total = db.prepare(`
    SELECT COUNT(*) as c
    FROM measurements m
    JOIN patients p ON p.id = m.patient_id
    ${where}
  `).get(...params).c;

  const items = db.prepare(`
    SELECT m.*,
           p.first_name, p.last_name, p.phone
    FROM measurements m
    JOIN patients p ON p.id = m.patient_id
    ${where}
    ORDER BY m.test_date DESC, m.id DESC
    LIMIT ? OFFSET ?
  `).all(...params, limit, offset);

  return ok(res, {
    items,
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit) }
  });
});

app.get("/api/measurements/history/:patientId", auth(), (req, res) => {
  const patientId = Number(req.params.patientId);
  if (!Number.isInteger(patientId)) return bad(res, "Geçersiz hasta ID.");

  const patient = db.prepare("SELECT * FROM patients WHERE id = ?").get(patientId);
  if (!patient) return bad(res, "Hasta bulunamadı.", 404);

  const history = db.prepare(`
    SELECT m.*, u.full_name as created_by_name
    FROM measurements m
    LEFT JOIN users u ON u.id = m.created_by
    WHERE m.patient_id = ?
    ORDER BY m.test_date DESC, m.id DESC
  `).all(patientId);

  return ok(res, { patient, history });
});

app.post("/api/measurements", auth(), (req, res) => {
  const patient_id = Number(req.body.patient_id);
  const test_date = sanitizeDate(req.body.test_date);
  if (!Number.isInteger(patient_id)) return bad(res, "Geçerli hasta seçiniz.");
  if (!test_date) return bad(res, "Test tarihi zorunlu.");

  const patient = db.prepare("SELECT id FROM patients WHERE id = ?").get(patient_id);
  if (!patient) return bad(res, "Hasta bulunamadı.", 404);

  const data = {
    patient_id,
    test_date,
    right_pta: numOrNull(req.body.right_pta),
    left_pta: numOrNull(req.body.left_pta),
    srt_right: numOrNull(req.body.srt_right),
    srt_left: numOrNull(req.body.srt_left),
    sds_right: numOrNull(req.body.sds_right),
    sds_left: numOrNull(req.body.sds_left),
    tympanogram_right: sanitizeText(req.body.tympanogram_right, 30),
    tympanogram_left: sanitizeText(req.body.tympanogram_left, 30),
    diagnosis: sanitizeText(req.body.diagnosis, 500),
    recommendation: sanitizeText(req.body.recommendation, 1000),
    device_status: sanitizeText(req.body.device_status, 200),
    notes: sanitizeText(req.body.notes, 5000),
    created_by: req.user.id
  };

  const result = db.prepare(`
    INSERT INTO measurements (
      patient_id, test_date, right_pta, left_pta, srt_right, srt_left,
      sds_right, sds_left, tympanogram_right, tympanogram_left,
      diagnosis, recommendation, device_status, notes, created_by
    ) VALUES (
      @patient_id, @test_date, @right_pta, @left_pta, @srt_right, @srt_left,
      @sds_right, @sds_left, @tympanogram_right, @tympanogram_left,
      @diagnosis, @recommendation, @device_status, @notes, @created_by
    )
  `).run(data);

  logAudit(req.user.id, "CREATE", "measurements", result.lastInsertRowid, { patient_id, test_date });
  return ok(res, { id: result.lastInsertRowid }, "Ölçüm kaydı oluşturuldu.");
});

app.put("/api/measurements/:id", auth(), (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return bad(res, "Geçersiz ölçüm ID.");

  const m = db.prepare("SELECT * FROM measurements WHERE id = ?").get(id);
  if (!m) return bad(res, "Ölçüm bulunamadı.", 404);

  const data = {
    id,
    test_date: sanitizeDate(req.body.test_date) || m.test_date,
    right_pta: req.body.right_pta === undefined ? m.right_pta : numOrNull(req.body.right_pta),
    left_pta: req.body.left_pta === undefined ? m.left_pta : numOrNull(req.body.left_pta),
    srt_right: req.body.srt_right === undefined ? m.srt_right : numOrNull(req.body.srt_right),
    srt_left: req.body.srt_left === undefined ? m.srt_left : numOrNull(req.body.srt_left),
    sds_right: req.body.sds_right === undefined ? m.sds_right : numOrNull(req.body.sds_right),
    sds_left: req.body.sds_left === undefined ? m.sds_left : numOrNull(req.body.sds_left),
    tympanogram_right: req.body.tympanogram_right === undefined ? m.tympanogram_right : sanitizeText(req.body.tympanogram_right, 30),
    tympanogram_left: req.body.tympanogram_left === undefined ? m.tympanogram_left : sanitizeText(req.body.tympanogram_left, 30),
    diagnosis: req.body.diagnosis === undefined ? m.diagnosis : sanitizeText(req.body.diagnosis, 500),
    recommendation: req.body.recommendation === undefined ? m.recommendation : sanitizeText(req.body.recommendation, 1000),
    device_status: req.body.device_status === undefined ? m.device_status : sanitizeText(req.body.device_status, 200),
    notes: req.body.notes === undefined ? m.notes : sanitizeText(req.body.notes, 5000)
  };

  db.prepare(`
    UPDATE measurements
    SET test_date=@test_date,
        right_pta=@right_pta, left_pta=@left_pta,
        srt_right=@srt_right, srt_left=@srt_left,
        sds_right=@sds_right, sds_left=@sds_left,
        tympanogram_right=@tympanogram_right, tympanogram_left=@tympanogram_left,
        diagnosis=@diagnosis, recommendation=@recommendation, device_status=@device_status,
        notes=@notes,
        updated_at = datetime('now')
    WHERE id=@id
  `).run(data);

  logAudit(req.user.id, "UPDATE", "measurements", id, { test_date: data.test_date });
  return ok(res, {}, "Ölçüm güncellendi.");
});

app.delete("/api/measurements/:id", auth(["admin", "audiologist"]), (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return bad(res, "Geçersiz ölçüm ID.");

  const m = db.prepare("SELECT id, patient_id FROM measurements WHERE id = ?").get(id);
  if (!m) return bad(res, "Ölçüm bulunamadı.", 404);

  db.prepare("DELETE FROM measurements WHERE id = ?").run(id);
  logAudit(req.user.id, "DELETE", "measurements", id, { patient_id: m.patient_id });
  return ok(res, {}, "Ölçüm silindi.");
});

/* =========================
   APPOINTMENTS
========================= */
app.get("/api/appointments", auth(), (req, res) => {
  const status = sanitizeText(req.query.status, 20);
  const start = sanitizeDate(req.query.start);
  const end = sanitizeDate(req.query.end);

  const clauses = [];
  const params = [];

  if (status && ["planned","confirmed","completed","cancelled"].includes(status)) {
    clauses.push("a.status = ?");
    params.push(status);
  }
  if (start) {
    clauses.push("date(a.appointment_date) >= date(?)");
    params.push(start);
  }
  if (end) {
    clauses.push("date(a.appointment_date) <= date(?)");
    params.push(end);
  }

  const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";

  const items = db.prepare(`
    SELECT a.*,
           p.first_name, p.last_name, p.phone
    FROM appointments a
    JOIN patients p ON p.id = a.patient_id
    ${where}
    ORDER BY a.appointment_date ASC, a.id DESC
    LIMIT 300
  `).all(...params);

  return ok(res, { items });
});

app.post("/api/appointments", auth(), (req, res) => {
  const patient_id = Number(req.body.patient_id);
  const appointment_date = sanitizeDateTime(req.body.appointment_date);
  const status = ["planned","confirmed","completed","cancelled"].includes(req.body.status)
    ? req.body.status
    : "planned";

  if (!Number.isInteger(patient_id)) return bad(res, "Geçerli hasta seçiniz.");
  if (!appointment_date) return bad(res, "Randevu tarihi/saati zorunlu.");

  const patient = db.prepare("SELECT id FROM patients WHERE id = ?").get(patient_id);
  if (!patient) return bad(res, "Hasta bulunamadı.", 404);

  const result = db.prepare(`
    INSERT INTO appointments (patient_id, appointment_date, service_type, status, notes, created_by)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(
    patient_id,
    appointment_date.replace("T", " "),
    sanitizeText(req.body.service_type, 120),
    status,
    sanitizeText(req.body.notes, 2000),
    req.user.id
  );

  logAudit(req.user.id, "CREATE", "appointments", result.lastInsertRowid, { patient_id, appointment_date });
  return ok(res, { id: result.lastInsertRowid }, "Randevu oluşturuldu.");
});

app.put("/api/appointments/:id", auth(), (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return bad(res, "Geçersiz randevu ID.");

  const a = db.prepare("SELECT * FROM appointments WHERE id = ?").get(id);
  if (!a) return bad(res, "Randevu bulunamadı.", 404);

  const appointment_date = req.body.appointment_date
    ? sanitizeDateTime(req.body.appointment_date)
    : a.appointment_date.replace(" ", "T").slice(0, 16);

  if (!appointment_date) return bad(res, "Geçerli randevu tarihi/saati giriniz.");

  const status = ["planned","confirmed","completed","cancelled"].includes(req.body.status)
    ? req.body.status
    : a.status;

  db.prepare(`
    UPDATE appointments
    SET appointment_date = ?, service_type = ?, status = ?, notes = ?, updated_at = datetime('now')
    WHERE id = ?
  `).run(
    appointment_date.replace("T", " "),
    sanitizeText(req.body.service_type, 120) ?? a.service_type,
    status,
    sanitizeText(req.body.notes, 2000) ?? a.notes,
    id
  );

  logAudit(req.user.id, "UPDATE", "appointments", id, { status });
  return ok(res, {}, "Randevu güncellendi.");
});

app.delete("/api/appointments/:id", auth(["admin", "audiologist", "receptionist"]), (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return bad(res, "Geçersiz randevu ID.");

  const a = db.prepare("SELECT id FROM appointments WHERE id = ?").get(id);
  if (!a) return bad(res, "Randevu bulunamadı.", 404);

  db.prepare("DELETE FROM appointments WHERE id = ?").run(id);
  logAudit(req.user.id, "DELETE", "appointments", id);
  return ok(res, {}, "Randevu silindi.");
});

/* =========================
   DASHBOARD / REPORTS
========================= */
app.get("/api/dashboard/stats", auth(), (req, res) => {
  const totalPatients = db.prepare("SELECT COUNT(*) as c FROM patients").get().c;
  const totalMeasurements = db.prepare("SELECT COUNT(*) as c FROM measurements").get().c;
  const todayAppointments = db.prepare(`
    SELECT COUNT(*) as c FROM appointments
    WHERE date(appointment_date) = date('now', 'localtime')
      AND status IN ('planned','confirmed')
  `).get().c;
  const thisMonthMeasurements = db.prepare(`
    SELECT COUNT(*) as c FROM measurements
    WHERE strftime('%Y-%m', test_date) = strftime('%Y-%m', 'now', 'localtime')
  `).get().c;

  const monthlyMeasurementTrend = db.prepare(`
    SELECT strftime('%Y-%m', test_date) as ym, COUNT(*) as count
    FROM measurements
    WHERE date(test_date) >= date('now', '-11 months')
    GROUP BY ym
    ORDER BY ym ASC
  `).all();

  const recentMeasurements = db.prepare(`
    SELECT m.id, m.test_date, m.diagnosis, m.device_status,
           p.first_name, p.last_name
    FROM measurements m
    JOIN patients p ON p.id = m.patient_id
    ORDER BY m.created_at DESC
    LIMIT 8
  `).all();

  const upcomingAppointments = db.prepare(`
    SELECT a.id, a.appointment_date, a.status, a.service_type,
           p.first_name, p.last_name, p.phone
    FROM appointments a
    JOIN patients p ON p.id = a.patient_id
    WHERE datetime(a.appointment_date) >= datetime('now', 'localtime')
      AND a.status IN ('planned','confirmed')
    ORDER BY a.appointment_date ASC
    LIMIT 10
  `).all();

  return ok(res, {
    stats: {
      totalPatients,
      totalMeasurements,
      todayAppointments,
      thisMonthMeasurements
    },
    monthlyMeasurementTrend,
    recentMeasurements,
    upcomingAppointments
  });
});

app.get("/api/reports/measurements.csv", auth(), (req, res) => {
  const rows = db.prepare(`
    SELECT m.id, m.test_date,
           p.first_name || ' ' || p.last_name AS patient_name,
           p.phone,
           m.right_pta, m.left_pta,
           m.srt_right, m.srt_left,
           m.sds_right, m.sds_left,
           m.tympanogram_right, m.tympanogram_left,
           m.diagnosis, m.device_status, m.recommendation
    FROM measurements m
    JOIN patients p ON p.id = m.patient_id
    ORDER BY m.test_date DESC, m.id DESC
  `).all();

  const headers = [
    "id","test_date","patient_name","phone","right_pta","left_pta",
    "srt_right","srt_left","sds_right","sds_left",
    "tympanogram_right","tympanogram_left","diagnosis","device_status","recommendation"
  ];

  const escapeCsv = (val) => {
    if (val === null || val === undefined) return "";
    const s = String(val);
    if (s.includes(",") || s.includes('"') || s.includes("\n")) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };

  const csv = [
    headers.join(","),
    ...rows.map(r => headers.map(h => escapeCsv(r[h])).join(","))
  ].join("\n");

  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="isik-odyoloji-olcumler.csv"`);
  return res.send("\uFEFF" + csv);
});

/* =========================
   AUDIT LOGS (Admin)
========================= */
app.get("/api/audit", auth(["admin"]), (req, res) => {
  const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 100));
  const logs = db.prepare(`
    SELECT a.*, u.full_name, u.email
    FROM audit_logs a
    LEFT JOIN users u ON u.id = a.user_id
    ORDER BY a.created_at DESC, a.id DESC
    LIMIT ?
  `).all(limit);

  return ok(res, { items: logs.map(l => ({
    ...l,
    meta: (() => { try { return JSON.parse(l.meta_json || "{}"); } catch { return {}; } })()
  })) });
});

/* =========================
   Seed Demo Data (Optional endpoint: admin only)
========================= */
app.post("/api/dev/seed-demo", auth(["admin"]), (req, res) => {
  const countPatients = db.prepare("SELECT COUNT(*) as c FROM patients").get().c;
  if (countPatients > 0) return bad(res, "Demo veri eklenmedi: sistemde zaten hasta kayıtları var.");

  const insertPatient = db.prepare(`
    INSERT INTO patients (first_name, last_name, phone, gender, birth_date, notes, created_by)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  const insertMeasurement = db.prepare(`
    INSERT INTO measurements (
      patient_id, test_date, right_pta, left_pta, srt_right, srt_left,
      sds_right, sds_left, tympanogram_right, tympanogram_left,
      diagnosis, recommendation, device_status, notes, created_by
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insertAppointment = db.prepare(`
    INSERT INTO appointments (patient_id, appointment_date, service_type, status, notes, created_by)
    VALUES (?, ?, ?, ?, ?, ?)
  `);

  const tx = db.transaction(() => {
    const names = [
      ["Ayşe","Demir"], ["Mehmet","Kaya"], ["Elif","Şahin"], ["Ahmet","Yıldız"],
      ["Zeynep","Acar"], ["Mustafa","Çelik"], ["Fatma","Yılmaz"], ["Emine","Koç"]
    ];
    names.forEach((n, i) => {
      const p = insertPatient.run(
        n[0], n[1], `0530 000 00${10 + i}`, i % 2 ? "Erkek" : "Kadın",
        `19${80 + i}-0${(i % 9) + 1}-1${i % 9}`, "Demo hasta kaydı", req.user.id
      );
      const pid = p.lastInsertRowid;
      for (let k = 0; k < 2 + (i % 3); k++) {
        const day = String(10 + k).padStart(2, "0");
        insertMeasurement.run(
          pid,
          `2026-02-${day}`,
          15 + i + k, 18 + i + k,
          20 + i, 22 + i,
          88 - k, 85 - k,
          "A", "A",
          i % 2 ? "Sensörinöral işitme kaybı (hafif)" : "Normal/izlem",
          "6 ay sonra kontrol",
          i % 2 ? "Cihaz uyumlu - takip gerekli" : "Cihaz gereksinimi yok",
          "Demo ölçüm notu",
          req.user.id
        );
      }
      insertAppointment.run(
        pid,
        `2026-02-${String(23 + (i % 5)).padStart(2, "0")} 1${i % 5}:00`,
        "Odyometrik değerlendirme",
        i % 3 === 0 ? "confirmed" : "planned",
        "Demo randevu",
        req.user.id
      );
    });
  });

  tx();
  logAudit(req.user.id, "SEED_DEMO", "system");
  return ok(res, {}, "Demo veriler eklendi.");
});

/* =========================
   FALLBACK / ERROR
========================= */
app.get("*", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

app.use((err, req, res, next) => {
  console.error(err);
  return res.status(500).json({ error: "Sunucu hatası oluştu." });
});

app.listen(PORT, () => {
  console.log(`🚀 Işık Odyoloji Merkezi v3.5 çalışıyor: http://localhost:${PORT}`);
});