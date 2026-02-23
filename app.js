const state = {
  theme: localStorage.getItem("theme") || "dark",
  user: null,
  settings: null,
  route: "dashboard",
  cache: {
    patients: [],
    measurements: [],
    appointments: [],
    users: [],
    audit: []
  }
};

const appRoot = document.getElementById("appRoot");
const toastContainer = document.getElementById("toastContainer");
const modalBackdrop = document.getElementById("modalBackdrop");
const modalBody = document.getElementById("modalBody");
const modalTitle = document.getElementById("modalTitle");
const modalCloseBtn = document.getElementById("modalCloseBtn");

modalCloseBtn.addEventListener("click", closeModal);
modalBackdrop.addEventListener("click", (e) => {
  if (e.target === modalBackdrop) closeModal();
});

function setTheme(theme) {
  state.theme = theme === "light" ? "light" : "dark";
  localStorage.setItem("theme", state.theme);
  document.body.classList.toggle("light", state.theme === "light");
}
setTheme(state.theme);

function showToast(title, desc = "", type = "success") {
  const el = document.createElement("div");
  el.className = `toast ${type}`;
  el.innerHTML = `<div class="title">${escapeHtml(title)}</div>${desc ? `<div class="desc">${escapeHtml(desc)}</div>` : ""}`;
  toastContainer.appendChild(el);
  setTimeout(() => el.remove(), 2800);
}

function openModal(title, html) {
  modalTitle.textContent = title;
  modalBody.innerHTML = html;
  modalBackdrop.classList.remove("hidden");
}
function closeModal() {
  modalBackdrop.classList.add("hidden");
  modalBody.innerHTML = "";
}

function escapeHtml(str) {
  if (str === null || str === undefined) return "";
  return String(str)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}
function fmtDate(dateStr) {
  if (!dateStr) return "-";
  try {
    const d = new Date(dateStr.length === 10 ? `${dateStr}T00:00:00` : dateStr.replace(" ", "T"));
    return d.toLocaleDateString("tr-TR");
  } catch {
    return dateStr;
  }
}
function fmtDateTime(dateStr) {
  if (!dateStr) return "-";
  try {
    const d = new Date(dateStr.replace(" ", "T"));
    return d.toLocaleString("tr-TR", { dateStyle: "short", timeStyle: "short" });
  } catch {
    return dateStr;
  }
}
function roleLabel(role) {
  return {
    admin: "Yönetici",
    audiologist: "Odyolog",
    receptionist: "Resepsiyon"
  }[role] || role;
}
function appointmentStatusTag(status) {
  const map = {
    planned: ["Planlandı", "info"],
    confirmed: ["Onaylandı", "success"],
    completed: ["Tamamlandı", "warn"],
    cancelled: ["İptal", "danger"]
  };
  const [label, cls] = map[status] || [status, "info"];
  return `<span class="tag ${cls}">${label}</span>`;
}

async function api(url, options = {}) {
  const res = await fetch(url, {
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {})
    },
    ...options
  });

  let data;
  const text = await res.text();
  try { data = text ? JSON.parse(text) : {}; } catch { data = { raw: text }; }

  if (!res.ok) {
    const err = new Error(data?.error || "İşlem başarısız");
    err.status = res.status;
    err.payload = data;
    throw err;
  }
  return data;
}

function renderLoading(message = "Yükleniyor...") {
  appRoot.innerHTML = `
    <div class="auth-shell">
      <div class="auth-card" style="max-width:720px">
        <div class="auth-panel" style="grid-column:1/-1">
          <h2>${escapeHtml(message)}</h2>
          <p class="auth-meta">Lütfen bekleyin...</p>
        </div>
      </div>
    </div>
  `;
}

function renderAuth() {
  appRoot.innerHTML = `
    <div class="auth-shell">
      <div class="auth-card">
        <div class="auth-brand">
          <div class="brand-badge">🎧 v3.5 Startup Panel</div>
          <h1>Işık Odyoloji Merkezi</h1>
          <p>
            Hasta yönetimi, ölçüm geçmişi, randevu takibi ve klinik operasyonlarını
            tek panelde toplayan profesyonel sistem.
          </p>
          <div class="card" style="margin-top:18px; padding:14px;">
            <div class="kpi-label">İletişim</div>
            <div style="margin-top:8px; font-weight:700;">0530 472 8626</div>
            <div class="brand-meta" style="margin-top:8px;">
              Aşağıkoca Mahallesi Mardin Sokak No:2 Bornova
            </div>
          </div>
          <div class="auth-footer">
            Varsayılan yönetici (ilk giriş):<br />
            <span class="mono">admin@isikodyoloji.com</span> / <span class="mono">Admin123!</span>
          </div>
        </div>

        <div class="auth-panel">
          <h2>Panele Giriş</h2>
          <div class="auth-meta">Güvenli oturum ile giriş yapın.</div>
          <form id="loginForm" class="auth-actions">
            <div class="form-group">
              <label>E-posta</label>
              <input class="input" type="email" name="email" required placeholder="admin@isikodyoloji.com" />
            </div>
            <div class="form-group">
              <label>Şifre</label>
              <input class="input" type="password" name="password" required placeholder="********" />
            </div>
            <div class="form-actions" style="justify-content:space-between;">
              <button type="button" id="themeToggleAuth" class="btn btn-secondary">🌓 Tema</button>
              <button type="submit" class="btn btn-primary">🔐 Giriş Yap</button>
            </div>
          </form>
          <div class="auth-footer">
            Not: İlk girişten sonra yönetici şifresini değiştirmeniz önerilir.
          </div>
        </div>
      </div>
    </div>
  `;

  document.getElementById("themeToggleAuth").onclick = () => {
    setTheme(state.theme === "dark" ? "light" : "dark");
    renderAuth();
  };

  document.getElementById("loginForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    try {
      renderLoading("Giriş yapılıyor...");
      const r = await api("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({
          email: fd.get("email"),
          password: fd.get("password")
        })
      });
      state.user = r.data.user;
      await loadSettings();
      showToast("Giriş başarılı", `${state.user.full_name} olarak giriş yaptınız.`);
      await renderApp();
    } catch (err) {
      renderAuth();
      showToast("Giriş başarısız", err.message, "error");
    }
  });
}

function shellTemplate(contentHtml, title = "Dashboard", subtitle = "") {
  const isAdmin = state.user?.role === "admin";
  return `
    <div class="page-shell">
      <aside class="sidebar">
        <div class="brand-box">
          <div class="brand-title">${escapeHtml(state.settings?.clinic_name || "Işık Odyoloji Merkezi")}</div>
          <div class="brand-meta">
            📞 ${escapeHtml(state.settings?.phone || "0530 472 8626")}<br />
            📍 ${escapeHtml(state.settings?.address || "Aşağıkoca Mahallesi Mardin Sokak No:2 Bornova")}
          </div>
          <div class="brand-badge">🚀 v3.5 Yönetim Sistemi</div>
        </div>

        <nav class="nav" id="sideNav">
          ${navButton("dashboard", "🏠", "Dashboard")}
          ${navButton("patients", "🧑‍⚕️", "Hastalar")}
          ${navButton("measurements", "📈", "Ölçümler")}
          ${navButton("appointments", "📅", "Randevular")}
          ${isAdmin ? navButton("users", "👥", "Kullanıcılar") : ""}
          ${isAdmin ? navButton("audit", "🧾", "Audit Log") : ""}
          ${isAdmin ? navButton("settings", "⚙️", "Ayarlar") : ""}
          ${navButton("profile", "🔒", "Hesap")}
        </nav>

        <div class="sidebar-footer">
          <div class="sidebar-user">
            <div class="name">${escapeHtml(state.user?.full_name || "")}</div>
            <div class="role">${escapeHtml(roleLabel(state.user?.role))} • ${escapeHtml(state.user?.email || "")}</div>
          </div>
          <div class="inline-actions">
            <button id="themeToggleBtn" class="btn btn-secondary">🌓 Tema</button>
            <button id="logoutBtn" class="btn btn-danger">Çıkış</button>
          </div>
        </div>
      </aside>

      <section class="content">
        <header class="topbar">
          <div class="topbar-left">
            <div>
              <h1 class="page-title">${escapeHtml(title)}</h1>
              <div class="page-sub">${escapeHtml(subtitle)}</div>
            </div>
          </div>
          <div class="topbar-actions">
            <a class="btn btn-secondary" href="/api/reports/measurements.csv" target="_blank">⬇️ CSV Export</a>
            ${state.user?.role === "admin" ? `<button id="seedDemoBtn" class="btn btn-secondary">🌱 Demo Veri</button>` : ""}
          </div>
        </header>
        <main class="main-grid">${contentHtml}</main>
      </section>
    </div>
  `;
}

function navButton(route, icon, label) {
  return `
    <button class="nav-btn ${state.route === route ? "active" : ""}" data-route="${route}">
      <span class="nav-icon">${icon}</span>
      <span>${label}</span>
    </button>
  `;
}

function bindShellCommonEvents() {
  document.querySelectorAll("[data-route]").forEach(btn => {
    btn.onclick = async () => {
      state.route = btn.dataset.route;
      await renderApp();
    };
  });

  const themeToggleBtn = document.getElementById("themeToggleBtn");
  if (themeToggleBtn) {
    themeToggleBtn.onclick = () => {
      setTheme(state.theme === "dark" ? "light" : "dark");
      renderApp();
    };
  }

  const logoutBtn = document.getElementById("logoutBtn");
  if (logoutBtn) {
    logoutBtn.onclick = async () => {
      try {
        await api("/api/auth/logout", { method: "POST" });
      } catch (_) {}
      state.user = null;
      showToast("Çıkış yapıldı");
      renderAuth();
    };
  }

  const seedBtn = document.getElementById("seedDemoBtn");
  if (seedBtn) {
    seedBtn.onclick = async () => {
      if (!confirm("Demo veri eklensin mi? (Sistemde hasta yoksa eklenir)")) return;
      try {
        await api("/api/dev/seed-demo", { method: "POST" });
        showToast("Demo veriler eklendi");
        if (state.route === "dashboard") await renderApp();
      } catch (err) {
        showToast("Demo veri eklenemedi", err.message, "error");
      }
    };
  }
}

async function loadSettings() {
  const r = await api("/api/settings");
  state.settings = r.data.settings;
}

async function bootstrap() {
  renderLoading();
  try {
    const me = await api("/api/auth/me");
    state.user = me.data.user;
    await loadSettings();
    await renderApp();
  } catch {
    renderAuth();
  }
}

async function renderApp() {
  if (!state.user) return renderAuth();

  switch (state.route) {
    case "patients":
      return renderPatientsPage();
    case "measurements":
      return renderMeasurementsPage();
    case "appointments":
      return renderAppointmentsPage();
    case "users":
      return renderUsersPage();
    case "audit":
      return renderAuditPage();
    case "settings":
      return renderSettingsPage();
    case "profile":
      return renderProfilePage();
    case "dashboard":
    default:
      return renderDashboardPage();
  }
}

/* =========================
   DASHBOARD
========================= */
async function renderDashboardPage() {
  renderLoading("Dashboard yükleniyor...");
  try {
    const r = await api("/api/dashboard/stats");
    const d = r.data;
    appRoot.innerHTML = shellTemplate(`
      <section class="cards-grid">
        <div class="card">
          <div class="kpi-label">Toplam Hasta</div>
          <div class="kpi-value">${d.stats.totalPatients}</div>
          <div class="kpi-chip">Hasta havuzu</div>
        </div>
        <div class="card">
          <div class="kpi-label">Toplam Ölçüm</div>
          <div class="kpi-value">${d.stats.totalMeasurements}</div>
          <div class="kpi-chip">Tüm zamanlar</div>
        </div>
        <div class="card">
          <div class="kpi-label">Bugünkü Randevu</div>
          <div class="kpi-value">${d.stats.todayAppointments}</div>
          <div class="kpi-chip">Planlı + onaylı</div>
        </div>
        <div class="card">
          <div class="kpi-label">Bu Ay Ölçüm</div>
          <div class="kpi-value">${d.stats.thisMonthMeasurements}</div>
          <div class="kpi-chip">Aylık üretkenlik</div>
        </div>
      </section>

      <section class="grid-2">
        <div class="card">
          <div class="split-header">
            <h3>Ölçüm Trend Grafiği</h3>
            <small class="muted">Son 12 ay</small>
          </div>
          <canvas id="trendChart" height="120"></canvas>
        </div>

        <div class="card">
          <div class="split-header">
            <h3>Yaklaşan Randevular</h3>
            <button class="btn btn-secondary" id="goAppointmentsBtn">Randevulara Git</button>
          </div>
          ${
            d.upcomingAppointments.length
              ? `<ul class="list-plain">
                  ${d.upcomingAppointments.map(a => `
                    <li class="list-item">
                      <div class="title">${escapeHtml(a.first_name)} ${escapeHtml(a.last_name)}</div>
                      <div class="meta">${fmtDateTime(a.appointment_date)} • ${escapeHtml(a.service_type || "Hizmet belirtilmedi")}</div>
                      <div style="margin-top:8px;">${appointmentStatusTag(a.status)}</div>
                    </li>
                  `).join("")}
                </ul>`
              : `<div class="empty-state">Yaklaşan randevu bulunmuyor.</div>`
          }
        </div>
      </section>

      <section class="card">
        <div class="split-header">
          <h3>Son Eklenen Ölçümler</h3>
          <button class="btn btn-secondary" id="goMeasurementsBtn">Ölçümlere Git</button>
        </div>
        ${
          d.recentMeasurements.length
            ? `<div class="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Tarih</th>
                      <th>Hasta</th>
                      <th>Tanı</th>
                      <th>Cihaz Durumu</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${d.recentMeasurements.map(m => `
                      <tr>
                        <td>${fmtDate(m.test_date)}</td>
                        <td>${escapeHtml(m.first_name)} ${escapeHtml(m.last_name)}</td>
                        <td>${escapeHtml(m.diagnosis || "-")}</td>
                        <td>${escapeHtml(m.device_status || "-")}</td>
                      </tr>
                    `).join("")}
                  </tbody>
                </table>
              </div>`
            : `<div class="empty-state">Henüz ölçüm kaydı yok.</div>`
        }
      </section>
    `, "Dashboard", "Klinik operasyonlarının genel görünümü");

    bindShellCommonEvents();

    document.getElementById("goAppointmentsBtn")?.addEventListener("click", async () => {
      state.route = "appointments";
      await renderApp();
    });
    document.getElementById("goMeasurementsBtn")?.addEventListener("click", async () => {
      state.route = "measurements";
      await renderApp();
    });

    const labels = d.monthlyMeasurementTrend.map(x => x.ym);
    const values = d.monthlyMeasurementTrend.map(x => x.count);

    const ctx = document.getElementById("trendChart");
    if (ctx) {
      new Chart(ctx, {
        type: "line",
        data: {
          labels,
          datasets: [{
            label: "Ölçüm sayısı",
            data: values,
            tension: 0.35,
            fill: true,
            borderWidth: 2
          }]
        },
        options: {
          responsive: true,
          plugins: {
            legend: { display: true }
          },
          scales: {
            y: { beginAtZero: true }
          }
        }
      });
    }
  } catch (err) {
    showToast("Dashboard yüklenemedi", err.message, "error");
  }
}

/* =========================
   PATIENTS
========================= */
async function renderPatientsPage() {
  const q = "";
  await loadPatients({ q, page: 1 });
}

async function loadPatients({ q = "", page = 1 } = {}) {
  renderLoading("Hastalar yükleniyor...");
  try {
    const r = await api(`/api/patients?q=${encodeURIComponent(q)}&page=${page}&limit=20`);
    state.cache.patients = r.data.items;
    const pg = r.data.pagination;

    appRoot.innerHTML = shellTemplate(`
      <section class="card">
        <div class="toolbar">
          <div class="search-wrap">
            <input id="patientSearchInput" class="input" placeholder="Hasta adı, telefon, TC ile ara..." value="${escapeHtml(q)}" />
          </div>
          <button id="patientSearchBtn" class="btn btn-secondary">🔎 Ara</button>
          <button id="newPatientBtn" class="btn btn-primary">➕ Yeni Hasta</button>
          <button id="refreshPatientsBtn" class="btn btn-secondary">⟳ Yenile</button>
        </div>

        ${
          state.cache.patients.length
            ? `<div class="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>ID</th>
                      <th>Ad Soyad</th>
                      <th>Telefon</th>
                      <th>Doğum</th>
                      <th>Ölçüm Sayısı</th>
                      <th>Son Test</th>
                      <th>İşlemler</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${state.cache.patients.map(p => `
                      <tr>
                        <td>${p.id}</td>
                        <td>
                          <strong>${escapeHtml(p.first_name)} ${escapeHtml(p.last_name)}</strong>
                          <div class="muted">${escapeHtml(p.gender || "-")} ${p.national_id ? "• " + escapeHtml(p.national_id) : ""}</div>
                        </td>
                        <td>${escapeHtml(p.phone || "-")}</td>
                        <td>${fmtDate(p.birth_date)}</td>
                        <td>${p.measurement_count || 0}</td>
                        <td>${fmtDate(p.last_test_date)}</td>
                        <td>
                          <div class="inline-actions">
                            <button class="btn btn-secondary btn-xs" data-action="edit-patient" data-id="${p.id}">Düzenle</button>
                            <button class="btn btn-secondary btn-xs" data-action="new-measurement" data-id="${p.id}">Ölçüm Ekle</button>
                            <button class="btn btn-secondary btn-xs" data-action="history" data-id="${p.id}">Geçmiş</button>
                            ${["admin","audiologist"].includes(state.user.role) ? `<button class="btn btn-danger btn-xs" data-action="delete-patient" data-id="${p.id}">Sil</button>` : ""}
                          </div>
                        </td>
                      </tr>
                    `).join("")}
                  </tbody>
                </table>
              </div>`
            : `<div class="empty-state">Hasta kaydı bulunamadı.</div>`
        }

        <div class="pagination">
          <div class="meta">Sayfa ${pg.page} / ${pg.totalPages || 1} • Toplam ${pg.total} kayıt</div>
          <div class="inline-actions">
            <button class="btn btn-secondary" id="prevPageBtn" ${pg.page <= 1 ? "disabled" : ""}>← Önceki</button>
            <button class="btn btn-secondary" id="nextPageBtn" ${pg.page >= pg.totalPages ? "disabled" : ""}>Sonraki →</button>
          </div>
        </div>
      </section>
    `, "Hastalar", "Hasta kayıtlarını yönetin, arayın ve ölçüm geçmişine erişin");

    bindShellCommonEvents();

    document.getElementById("patientSearchBtn").onclick = () => {
      const v = document.getElementById("patientSearchInput").value.trim();
      loadPatients({ q: v, page: 1 });
    };
    document.getElementById("patientSearchInput").addEventListener("keydown", (e) => {
      if (e.key === "Enter") document.getElementById("patientSearchBtn").click();
    });
    document.getElementById("refreshPatientsBtn").onclick = () => {
      const v = document.getElementById("patientSearchInput").value.trim();
      loadPatients({ q: v, page });
    };
    document.getElementById("newPatientBtn").onclick = () => openPatientFormModal();

    document.getElementById("prevPageBtn").onclick = () => {
      const v = document.getElementById("patientSearchInput").value.trim();
      loadPatients({ q: v, page: Math.max(1, pg.page - 1) });
    };
    document.getElementById("nextPageBtn").onclick = () => {
      const v = document.getElementById("patientSearchInput").value.trim();
      loadPatients({ q: v, page: pg.page + 1 });
    };

    document.querySelectorAll("[data-action]").forEach(btn => {
      btn.onclick = async () => {
        const id = Number(btn.dataset.id);
        const action = btn.dataset.action;
        const patient = state.cache.patients.find(p => p.id === id);
        if (!patient) return;

        if (action === "edit-patient") openPatientFormModal(patient);
        if (action === "new-measurement") openMeasurementFormModal({ patient });
        if (action === "history") await openMeasurementHistoryModal(id);
        if (action === "delete-patient") await deletePatient(id, patient);
      };
    });

  } catch (err) {
    showToast("Hastalar yüklenemedi", err.message, "error");
  }
}

function patientFormHtml(patient = null) {
  return `
    <form id="patientForm">
      <input type="hidden" name="id" value="${patient?.id || ""}" />
      <div class="form-grid">
        <div class="form-group">
          <label>Ad *</label>
          <input class="input" name="first_name" required value="${escapeHtml(patient?.first_name || "")}" />
        </div>
        <div class="form-group">
          <label>Soyad *</label>
          <input class="input" name="last_name" required value="${escapeHtml(patient?.last_name || "")}" />
        </div>
        <div class="form-group">
          <label>TC Kimlik No</label>
          <input class="input" name="national_id" value="${escapeHtml(patient?.national_id || "")}" />
        </div>
        <div class="form-group">
          <label>Doğum Tarihi</label>
          <input class="input" type="date" name="birth_date" value="${escapeHtml(patient?.birth_date || "")}" />
        </div>
        <div class="form-group">
          <label>Cinsiyet</label>
          <select class="select" name="gender">
            <option value="">Seçiniz</option>
            <option ${patient?.gender === "Kadın" ? "selected" : ""}>Kadın</option>
            <option ${patient?.gender === "Erkek" ? "selected" : ""}>Erkek</option>
            <option ${patient?.gender === "Diğer" ? "selected" : ""}>Diğer</option>
          </select>
        </div>
        <div class="form-group">
          <label>Telefon</label>
          <input class="input" name="phone" value="${escapeHtml(patient?.phone || "")}" />
        </div>
        <div class="form-group">
          <label>E-posta</label>
          <input class="input" type="email" name="email" value="${escapeHtml(patient?.email || "")}" />
        </div>
        <div class="form-group">
          <label>Adres</label>
          <input class="input" name="address" value="${escapeHtml(patient?.address || "")}" />
        </div>
      </div>
      <div class="form-group" style="margin-top:12px;">
        <label>Notlar</label>
        <textarea name="notes">${escapeHtml(patient?.notes || "")}</textarea>
      </div>
      <div class="form-actions">
        <button type="button" class="btn btn-secondary" id="cancelPatientModalBtn">İptal</button>
        <button type="submit" class="btn btn-primary">${patient ? "Kaydet" : "Hasta Oluştur"}</button>
      </div>
    </form>
  `;
}

function openPatientFormModal(patient = null) {
  openModal(patient ? "Hasta Düzenle" : "Yeni Hasta Kayıt", patientFormHtml(patient));
  document.getElementById("cancelPatientModalBtn").onclick = closeModal;

  document.getElementById("patientForm").onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const payload = Object.fromEntries(fd.entries());

    try {
      if (patient?.id) {
        await api(`/api/patients/${patient.id}`, {
          method: "PUT",
          body: JSON.stringify(payload)
        });
        showToast("Hasta güncellendi");
      } else {
        await api("/api/patients", {
          method: "POST",
          body: JSON.stringify(payload)
        });
        showToast("Hasta oluşturuldu");
      }
      closeModal();
      await renderPatientsPage();
    } catch (err) {
      showToast("İşlem başarısız", err.message, "error");
    }
  };
}

async function deletePatient(id, patient) {
  if (!confirm(`${patient.first_name} ${patient.last_name} kaydı silinsin mi?\n(Bağlı ölçüm ve randevular da silinir)`)) return;
  try {
    await api(`/api/patients/${id}`, { method: "DELETE" });
    showToast("Hasta silindi");
    await renderPatientsPage();
  } catch (err) {
    showToast("Silme başarısız", err.message, "error");
  }
}

/* =========================
   MEASUREMENTS
========================= */
async function renderMeasurementsPage() {
  renderLoading("Ölçümler yükleniyor...");
  try {
    const [mRes, pRes] = await Promise.all([
      api("/api/measurements?page=1&limit=20"),
      api("/api/patients?page=1&limit=200")
    ]);
    state.cache.measurements = mRes.data.items;
    state.cache.patients = pRes.data.items;
    const pg = mRes.data.pagination;

    appRoot.innerHTML = shellTemplate(`
      <section class="card">
        <div class="toolbar">
          <input id="measurementSearchInput" class="input" placeholder="Hasta adı / tanı / cihaz durumu ile ara..." />
          <button id="measurementSearchBtn" class="btn btn-secondary">🔎 Ara</button>
          <button id="newMeasurementBtn" class="btn btn-primary">➕ Yeni Ölçüm</button>
          <button id="refreshMeasurementBtn" class="btn btn-secondary">⟳ Yenile</button>
        </div>

        ${
          state.cache.measurements.length
            ? `<div class="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Tarih</th>
                      <th>Hasta</th>
                      <th>PTA (R/L)</th>
                      <th>SRT (R/L)</th>
                      <th>SDS (R/L)</th>
                      <th>Tanı</th>
                      <th>Cihaz Durumu</th>
                      <th>İşlemler</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${state.cache.measurements.map(m => `
                      <tr>
                        <td>${fmtDate(m.test_date)}</td>
                        <td>
                          <strong>${escapeHtml(m.first_name)} ${escapeHtml(m.last_name)}</strong>
                          <div class="muted">${escapeHtml(m.phone || "-")}</div>
                        </td>
                        <td>${fmtRL(m.right_pta, m.left_pta)}</td>
                        <td>${fmtRL(m.srt_right, m.srt_left)}</td>
                        <td>${fmtRL(m.sds_right, m.sds_left)}</td>
                        <td>${escapeHtml(m.diagnosis || "-")}</td>
                        <td>${escapeHtml(m.device_status || "-")}</td>
                        <td>
                          <div class="inline-actions">
                            <button class="btn btn-secondary" data-action="edit-measurement" data-id="${m.id}">Düzenle</button>
                            <button class="btn btn-secondary" data-action="history-patient" data-patient-id="${m.patient_id}">Geçmiş</button>
                            ${["admin","audiologist"].includes(state.user.role) ? `<button class="btn btn-danger" data-action="delete-measurement" data-id="${m.id}">Sil</button>` : ""}
                          </div>
                        </td>
                      </tr>
                    `).join("")}
                  </tbody>
                </table>
              </div>`
            : `<div class="empty-state">Ölçüm kaydı bulunamadı.</div>`
        }

        <div class="pagination">
          <div class="meta">Sayfa ${pg.page} / ${pg.totalPages || 1} • Toplam ${pg.total} kayıt</div>
          <div class="inline-actions">
            <button class="btn btn-secondary" id="prevMeasurementPageBtn" ${pg.page <= 1 ? "disabled" : ""}>← Önceki</button>
            <button class="btn btn-secondary" id="nextMeasurementPageBtn" ${pg.page >= pg.totalPages ? "disabled" : ""}>Sonraki →</button>
          </div>
        </div>
      </section>
    `, "Ölçümler", "Geçmiş ölçümleri takip edin, yeni odyolojik ölçüm kayıtları oluşturun");

    bindShellCommonEvents();

    const searchLoad = async (pageNo = 1) => {
      const q = document.getElementById("measurementSearchInput").value.trim();
      const r = await api(`/api/measurements?q=${encodeURIComponent(q)}&page=${pageNo}&limit=20`);
      state.cache.measurements = r.data.items;
      renderMeasurementsPageFromState(r.data.pagination, q);
    };

    document.getElementById("measurementSearchBtn").onclick = () => searchLoad(1);
    document.getElementById("measurementSearchInput").addEventListener("keydown", (e) => {
      if (e.key === "Enter") searchLoad(1);
    });
    document.getElementById("refreshMeasurementBtn").onclick = () => renderMeasurementsPage();
    document.getElementById("newMeasurementBtn").onclick = () => openMeasurementFormModal();

    document.getElementById("prevMeasurementPageBtn").onclick = async () => {
      const q = document.getElementById("measurementSearchInput").value.trim();
      const r = await api(`/api/measurements?q=${encodeURIComponent(q)}&page=${Math.max(1, pg.page - 1)}&limit=20`);
      state.cache.measurements = r.data.items;
      renderMeasurementsPageFromState(r.data.pagination, q);
    };
    document.getElementById("nextMeasurementPageBtn").onclick = async () => {
      const q = document.getElementById("measurementSearchInput").value.trim();
      const r = await api(`/api/measurements?q=${encodeURIComponent(q)}&page=${pg.page + 1}&limit=20`);
      state.cache.measurements = r.data.items;
      renderMeasurementsPageFromState(r.data.pagination, q);
    };

    document.querySelectorAll("[data-action]").forEach(btn => {
      btn.onclick = async () => {
        const action = btn.dataset.action;
        if (action === "edit-measurement") {
          const id = Number(btn.dataset.id);
          const m = state.cache.measurements.find(x => x.id === id);
          if (m) openMeasurementFormModal({ measurement: m });
        }
        if (action === "delete-measurement") {
          const id = Number(btn.dataset.id);
          const m = state.cache.measurements.find(x => x.id === id);
          if (m) await deleteMeasurement(id, m);
        }
        if (action === "history-patient") {
          const pid = Number(btn.dataset.patientId);
          await openMeasurementHistoryModal(pid);
        }
      };
    });

  } catch (err) {
    showToast("Ölçümler yüklenemedi", err.message, "error");
  }
}

function renderMeasurementsPageFromState(pg, q) {
  // hızlı re-render için basit yol: sayfayı yeniden çiz
  appRoot.innerHTML = shellTemplate(`
    <section class="card">
      <div class="toolbar">
        <input id="measurementSearchInput" class="input" placeholder="Hasta adı / tanı / cihaz durumu ile ara..." value="${escapeHtml(q || "")}" />
        <button id="measurementSearchBtn" class="btn btn-secondary">🔎 Ara</button>
        <button id="newMeasurementBtn" class="btn btn-primary">➕ Yeni Ölçüm</button>
        <button id="refreshMeasurementBtn" class="btn btn-secondary">⟳ Yenile</button>
      </div>

      ${
        state.cache.measurements.length
          ? `<div class="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Tarih</th>
                    <th>Hasta</th>
                    <th>PTA (R/L)</th>
                    <th>SRT (R/L)</th>
                    <th>SDS (R/L)</th>
                    <th>Tanı</th>
                    <th>Cihaz Durumu</th>
                    <th>İşlemler</th>
                  </tr>
                </thead>
                <tbody>
                  ${state.cache.measurements.map(m => `
                    <tr>
                      <td>${fmtDate(m.test_date)}</td>
                      <td>
                        <strong>${escapeHtml(m.first_name)} ${escapeHtml(m.last_name)}</strong>
                        <div class="muted">${escapeHtml(m.phone || "-")}</div>
                      </td>
                      <td>${fmtRL(m.right_pta, m.left_pta)}</td>
                      <td>${fmtRL(m.srt_right, m.srt_left)}</td>
                      <td>${fmtRL(m.sds_right, m.sds_left)}</td>
                      <td>${escapeHtml(m.diagnosis || "-")}</td>
                      <td>${escapeHtml(m.device_status || "-")}</td>
                      <td>
                        <div class="inline-actions">
                          <button class="btn btn-secondary" data-action="edit-measurement" data-id="${m.id}">Düzenle</button>
                          <button class="btn btn-secondary" data-action="history-patient" data-patient-id="${m.patient_id}">Geçmiş</button>
                          ${["admin","audiologist"].includes(state.user.role) ? `<button class="btn btn-danger" data-action="delete-measurement" data-id="${m.id}">Sil</button>` : ""}
                        </div>
                      </td>
                    </tr>
                  `).join("")}
                </tbody>
              </table>
            </div>`
          : `<div class="empty-state">Ölçüm kaydı bulunamadı.</div>`
      }

      <div class="pagination">
        <div class="meta">Sayfa ${pg.page} / ${pg.totalPages || 1} • Toplam ${pg.total} kayıt</div>
        <div class="inline-actions">
          <button class="btn btn-secondary" id="prevMeasurementPageBtn" ${pg.page <= 1 ? "disabled" : ""}>← Önceki</button>
          <button class="btn btn-secondary" id="nextMeasurementPageBtn" ${pg.page >= pg.totalPages ? "disabled" : ""}>Sonraki →</button>
        </div>
      </div>
    </section>
  `, "Ölçümler", "Geçmiş ölçümleri takip edin, yeni odyolojik ölçüm kayıtları oluşturun");

  bindShellCommonEvents();

  document.getElementById("measurementSearchBtn").onclick = async () => {
    const qv = document.getElementById("measurementSearchInput").value.trim();
    const r = await api(`/api/measurements?q=${encodeURIComponent(qv)}&page=1&limit=20`);
    state.cache.measurements = r.data.items;
    renderMeasurementsPageFromState(r.data.pagination, qv);
  };
  document.getElementById("measurementSearchInput").addEventListener("keydown", async (e) => {
    if (e.key !== "Enter") return;
    const qv = document.getElementById("measurementSearchInput").value.trim();
    const r = await api(`/api/measurements?q=${encodeURIComponent(qv)}&page=1&limit=20`);
    state.cache.measurements = r.data.items;
    renderMeasurementsPageFromState(r.data.pagination, qv);
  });
  document.getElementById("refreshMeasurementBtn").onclick = () => renderMeasurementsPage();
  document.getElementById("newMeasurementBtn").onclick = () => openMeasurementFormModal();

  document.getElementById("prevMeasurementPageBtn").onclick = async () => {
    const qv = document.getElementById("measurementSearchInput").value.trim();
    const r = await api(`/api/measurements?q=${encodeURIComponent(qv)}&page=${Math.max(1, pg.page - 1)}&limit=20`);
    state.cache.measurements = r.data.items;
    renderMeasurementsPageFromState(r.data.pagination, qv);
  };
  document.getElementById("nextMeasurementPageBtn").onclick = async () => {
    const qv = document.getElementById("measurementSearchInput").value.trim();
    const r = await api(`/api/measurements?q=${encodeURIComponent(qv)}&page=${pg.page + 1}&limit=20`);
    state.cache.measurements = r.data.items;
    renderMeasurementsPageFromState(r.data.pagination, qv);
  };

  document.querySelectorAll("[data-action]").forEach(btn => {
    btn.onclick = async () => {
      const action = btn.dataset.action;
      if (action === "edit-measurement") {
        const id = Number(btn.dataset.id);
        const m = state.cache.measurements.find(x => x.id === id);
        if (m) openMeasurementFormModal({ measurement: m });
      }
      if (action === "delete-measurement") {
        const id = Number(btn.dataset.id);
        const m = state.cache.measurements.find(x => x.id === id);
        if (m) await deleteMeasurement(id, m);
      }
      if (action === "history-patient") {
        const pid = Number(btn.dataset.patientId);
        await openMeasurementHistoryModal(pid);
      }
    };
  });
}

function fmtRL(r, l) {
  return `R: ${r ?? "-"} / L: ${l ?? "-"}`;
}

function measurementFormHtml({ measurement = null, patient = null } = {}) {
  const patientsOptions = state.cache.patients.map(p => `
    <option value="${p.id}" ${(patient?.id === p.id || measurement?.patient_id === p.id) ? "selected" : ""}>
      ${escapeHtml(p.first_name)} ${escapeHtml(p.last_name)} ${p.phone ? "• " + escapeHtml(p.phone) : ""}
    </option>
  `).join("");

  return `
    <form id="measurementForm">
      <input type="hidden" name="id" value="${measurement?.id || ""}" />

      <div class="form-grid">
        <div class="form-group">
          <label>Hasta *</label>
          <select class="select" name="patient_id" ${measurement ? "disabled" : ""} required>
            <option value="">Hasta seçiniz</option>
            ${patientsOptions}
          </select>
          ${measurement ? `<small class="muted">Ölçüm düzenlemede hasta değiştirilemez.</small>` : ""}
        </div>
        <div class="form-group">
          <label>Test Tarihi *</label>
          <input class="input" type="date" name="test_date" required value="${escapeHtml(measurement?.test_date || new Date().toISOString().slice(0,10))}" />
        </div>
      </div>

      <hr class="sep"/>

      <div class="form-grid-3">
        <div class="form-group"><label>PTA Sağ</label><input class="input" type="number" step="0.1" name="right_pta" value="${measurement?.right_pta ?? ""}" /></div>
        <div class="form-group"><label>PTA Sol</label><input class="input" type="number" step="0.1" name="left_pta" value="${measurement?.left_pta ?? ""}" /></div>
        <div class="form-group"><label>Cihaz Durumu</label><input class="input" name="device_status" value="${escapeHtml(measurement?.device_status || "")}" placeholder="Örn: Cihaz uyumu iyi / önerildi" /></div>

        <div class="form-group"><label>SRT Sağ</label><input class="input" type="number" step="0.1" name="srt_right" value="${measurement?.srt_right ?? ""}" /></div>
        <div class="form-group"><label>SRT Sol</label><input class="input" type="number" step="0.1" name="srt_left" value="${measurement?.srt_left ?? ""}" /></div>
        <div class="form-group"><label>Tanı</label><input class="input" name="diagnosis" value="${escapeHtml(measurement?.diagnosis || "")}" /></div>

        <div class="form-group"><label>SDS Sağ</label><input class="input" type="number" step="0.1" name="sds_right" value="${measurement?.sds_right ?? ""}" /></div>
        <div class="form-group"><label>SDS Sol</label><input class="input" type="number" step="0.1" name="sds_left" value="${measurement?.sds_left ?? ""}" /></div>
        <div class="form-group"><label>Öneri</label><input class="input" name="recommendation" value="${escapeHtml(measurement?.recommendation || "")}" /></div>

        <div class="form-group"><label>Timpanogram Sağ</label><input class="input" name="tympanogram_right" value="${escapeHtml(measurement?.tympanogram_right || "")}" placeholder="A / As / Ad / B / C" /></div>
        <div class="form-group"><label>Timpanogram Sol</label><input class="input" name="tympanogram_left" value="${escapeHtml(measurement?.tympanogram_left || "")}" placeholder="A / As / Ad / B / C" /></div>
      </div>

      <div class="form-group" style="margin-top:12px;">
        <label>Notlar</label>
        <textarea name="notes">${escapeHtml(measurement?.notes || "")}</textarea>
      </div>

      <div class="form-actions">
        <button type="button" class="btn btn-secondary" id="cancelMeasurementModalBtn">İptal</button>
        <button type="submit" class="btn btn-primary">${measurement ? "Ölçümü Güncelle" : "Ölçüm Kaydet"}</button>
      </div>
    </form>
  `;
}

async function openMeasurementFormModal({ measurement = null, patient = null } = {}) {
  if (!state.cache.patients.length) {
    try {
      const pRes = await api("/api/patients?page=1&limit=300");
      state.cache.patients = pRes.data.items;
    } catch (err) {
      showToast("Hasta listesi alınamadı", err.message, "error");
      return;
    }
  }

  openModal(measurement ? "Ölçüm Düzenle" : "Yeni Ölçüm Kaydı", measurementFormHtml({ measurement, patient }));
  document.getElementById("cancelMeasurementModalBtn").onclick = closeModal;

  document.getElementById("measurementForm").onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const payload = Object.fromEntries(fd.entries());

    if (measurement) payload.patient_id = measurement.patient_id;

    try {
      if (measurement?.id) {
        await api(`/api/measurements/${measurement.id}`, {
          method: "PUT",
          body: JSON.stringify(payload)
        });
        showToast("Ölçüm güncellendi");
      } else {
        await api("/api/measurements", {
          method: "POST",
          body: JSON.stringify(payload)
        });
        showToast("Ölçüm kaydı oluşturuldu");
      }
      closeModal();
      await renderMeasurementsPage();
    } catch (err) {
      showToast("İşlem başarısız", err.message, "error");
    }
  };
}

async function deleteMeasurement(id, m) {
  if (!confirm(`Bu ölçüm kaydı silinsin mi? (${m.first_name} ${m.last_name} - ${fmtDate(m.test_date)})`)) return;
  try {
    await api(`/api/measurements/${id}`, { method: "DELETE" });
    showToast("Ölçüm silindi");
    await renderMeasurementsPage();
  } catch (err) {
    showToast("Silme başarısız", err.message, "error");
  }
}

async function openMeasurementHistoryModal(patientId) {
  try {
    const r = await api(`/api/measurements/history/${patientId}`);
    const { patient, history } = r.data;

    openModal(
      `Geçmiş Ölçümler — ${patient.first_name} ${patient.last_name}`,
      `
      <div class="note">
        Hasta: <strong>${escapeHtml(patient.first_name)} ${escapeHtml(patient.last_name)}</strong>
        ${patient.phone ? `• ${escapeHtml(patient.phone)}` : ""}
        ${patient.birth_date ? `• Doğum: ${fmtDate(patient.birth_date)}` : ""}
      </div>
      <hr class="sep" />
      ${
        history.length
          ? `<div class="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Tarih</th>
                    <th>PTA R/L</th>
                    <th>SRT R/L</th>
                    <th>SDS R/L</th>
                    <th>Timpanogram R/L</th>
                    <th>Tanı</th>
                    <th>Cihaz Durumu</th>
                    <th>Kaydeden</th>
                  </tr>
                </thead>
                <tbody>
                  ${history.map(m => `
                    <tr>
                      <td>${fmtDate(m.test_date)}</td>
                      <td>${fmtRL(m.right_pta, m.left_pta)}</td>
                      <td>${fmtRL(m.srt_right, m.srt_left)}</td>
                      <td>${fmtRL(m.sds_right, m.sds_left)}</td>
                      <td>R: ${escapeHtml(m.tympanogram_right || "-")} / L: ${escapeHtml(m.tympanogram_left || "-")}</td>
                      <td>${escapeHtml(m.diagnosis || "-")}</td>
                      <td>${escapeHtml(m.device_status || "-")}</td>
                      <td>${escapeHtml(m.created_by_name || "-")}</td>
                    </tr>
                    ${m.notes ? `<tr><td colspan="8" class="muted">Not: ${escapeHtml(m.notes)}</td></tr>` : ""}
                  `).join("")}
                </tbody>
              </table>
            </div>`
          : `<div class="empty-state">Bu hastaya ait ölçüm geçmişi yok.</div>`
      }
      `
    );
  } catch (err) {
    showToast("Geçmiş ölçümler alınamadı", err.message, "error");
  }
}

/* =========================
   APPOINTMENTS
========================= */
async function renderAppointmentsPage() {
  renderLoading("Randevular yükleniyor...");
  try {
    const [aRes, pRes] = await Promise.all([
      api("/api/appointments"),
      api("/api/patients?page=1&limit=300")
    ]);
    state.cache.appointments = aRes.data.items;
    state.cache.patients = pRes.data.items;

    appRoot.innerHTML = shellTemplate(`
      <section class="card">
        <div class="toolbar compact">
          <input id="appointmentFilterInput" class="input" placeholder="Hasta adına göre filtre (görsel filtre)" />
          <button id="newAppointmentBtn" class="btn btn-primary">➕ Yeni Randevu</button>
          <button id="refreshAppointmentBtn" class="btn btn-secondary">⟳ Yenile</button>
        </div>

        ${
          state.cache.appointments.length
            ? `<div class="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Tarih/Saat</th>
                      <th>Hasta</th>
                      <th>Telefon</th>
                      <th>Hizmet</th>
                      <th>Durum</th>
                      <th>Not</th>
                      <th>İşlemler</th>
                    </tr>
                  </thead>
                  <tbody id="appointmentsTbody">
                    ${state.cache.appointments.map(a => appointmentRowHtml(a)).join("")}
                  </tbody>
                </table>
              </div>`
            : `<div class="empty-state">Randevu kaydı bulunmuyor.</div>`
        }
      </section>
    `, "Randevular", "Planlama, takip ve durum yönetimi");

    bindShellCommonEvents();

    document.getElementById("newAppointmentBtn").onclick = () => openAppointmentFormModal();
    document.getElementById("refreshAppointmentBtn").onclick = () => renderAppointmentsPage();

    document.getElementById("appointmentFilterInput").addEventListener("input", (e) => {
      const q = e.target.value.toLowerCase().trim();
      const filtered = state.cache.appointments.filter(a =>
        `${a.first_name} ${a.last_name}`.toLowerCase().includes(q)
      );
      document.getElementById("appointmentsTbody").innerHTML = filtered.map(a => appointmentRowHtml(a)).join("");
      bindAppointmentRowEvents();
    });

    bindAppointmentRowEvents();

  } catch (err) {
    showToast("Randevular yüklenemedi", err.message, "error");
  }
}

function appointmentRowHtml(a) {
  return `
    <tr>
      <td>${fmtDateTime(a.appointment_date)}</td>
      <td><strong>${escapeHtml(a.first_name)} ${escapeHtml(a.last_name)}</strong></td>
      <td>${escapeHtml(a.phone || "-")}</td>
      <td>${escapeHtml(a.service_type || "-")}</td>
      <td>${appointmentStatusTag(a.status)}</td>
      <td>${escapeHtml(a.notes || "-")}</td>
      <td>
        <div class="inline-actions">
          <button class="btn btn-secondary" data-action="edit-appointment" data-id="${a.id}">Düzenle</button>
          <button class="btn btn-danger" data-action="delete-appointment" data-id="${a.id}">Sil</button>
        </div>
      </td>
    </tr>
  `;
}

function bindAppointmentRowEvents() {
  document.querySelectorAll('[data-action="edit-appointment"]').forEach(btn => {
    btn.onclick = () => {
      const id = Number(btn.dataset.id);
      const a = state.cache.appointments.find(x => x.id === id);
      if (a) openAppointmentFormModal(a);
    };
  });
  document.querySelectorAll('[data-action="delete-appointment"]').forEach(btn => {
    btn.onclick = async () => {
      const id = Number(btn.dataset.id);
      if (!confirm("Randevu silinsin mi?")) return;
      try {
        await api(`/api/appointments/${id}`, { method: "DELETE" });
        showToast("Randevu silindi");
        await renderAppointmentsPage();
      } catch (err) {
        showToast("Silme başarısız", err.message, "error");
      }
    };
  });
}

function appointmentFormHtml(appointment = null) {
  const patientOptions = state.cache.patients.map(p => `
    <option value="${p.id}" ${appointment?.patient_id === p.id ? "selected" : ""}>
      ${escapeHtml(p.first_name)} ${escapeHtml(p.last_name)} ${p.phone ? "• "+escapeHtml(p.phone) : ""}
    </option>
  `).join("");

  const dtValue = appointment
    ? String(appointment.appointment_date).replace(" ", "T").slice(0, 16)
    : new Date(Date.now() + 3600_000).toISOString().slice(0, 16);

  return `
    <form id="appointmentForm">
      <div class="form-grid">
        <div class="form-group">
          <label>Hasta *</label>
          <select class="select" name="patient_id" ${appointment ? "disabled" : ""} required>
            <option value="">Hasta seçiniz</option>
            ${patientOptions}
          </select>
          ${appointment ? `<small class="muted">Randevu düzenlemede hasta değiştirilemez.</small>` : ""}
        </div>
        <div class="form-group">
          <label>Tarih & Saat *</label>
          <input class="input" type="datetime-local" name="appointment_date" required value="${dtValue}" />
        </div>
        <div class="form-group">
          <label>Hizmet Türü</label>
          <input class="input" name="service_type" value="${escapeHtml(appointment?.service_type || "")}" placeholder="Örn: İşitme testi / Cihaz kontrolü" />
        </div>
        <div class="form-group">
          <label>Durum</label>
          <select class="select" name="status">
            <option value="planned" ${appointment?.status === "planned" ? "selected" : ""}>Planlandı</option>
            <option value="confirmed" ${appointment?.status === "confirmed" ? "selected" : ""}>Onaylandı</option>
            <option value="completed" ${appointment?.status === "completed" ? "selected" : ""}>Tamamlandı</option>
            <option value="cancelled" ${appointment?.status === "cancelled" ? "selected" : ""}>İptal</option>
          </select>
        </div>
      </div>
      <div class="form-group" style="margin-top:12px;">
        <label>Notlar</label>
        <textarea name="notes">${escapeHtml(appointment?.notes || "")}</textarea>
      </div>
      <div class="form-actions">
        <button type="button" id="cancelAppointmentBtn" class="btn btn-secondary">İptal</button>
        <button type="submit" class="btn btn-primary">${appointment ? "Randevu Güncelle" : "Randevu Oluştur"}</button>
      </div>
    </form>
  `;
}

function openAppointmentFormModal(appointment = null) {
  openModal(appointment ? "Randevu Düzenle" : "Yeni Randevu", appointmentFormHtml(appointment));
  document.getElementById("cancelAppointmentBtn").onclick = closeModal;

  document.getElementById("appointmentForm").onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const payload = Object.fromEntries(fd.entries());
    if (appointment) payload.patient_id = appointment.patient_id;

    try {
      if (appointment) {
        await api(`/api/appointments/${appointment.id}`, {
          method: "PUT",
          body: JSON.stringify(payload)
        });
        showToast("Randevu güncellendi");
      } else {
        await api("/api/appointments", {
          method: "POST",
          body: JSON.stringify(payload)
        });
        showToast("Randevu oluşturuldu");
      }
      closeModal();
      await renderAppointmentsPage();
    } catch (err) {
      showToast("İşlem başarısız", err.message, "error");
    }
  };
}

/* =========================
   USERS (ADMIN)
========================= */
async function renderUsersPage() {
  if (state.user.role !== "admin") {
    state.route = "dashboard";
    return renderApp();
  }
  renderLoading("Kullanıcılar yükleniyor...");
  try {
    const r = await api("/api/users");
    state.cache.users = r.data.users;

    appRoot.innerHTML = shellTemplate(`
      <section class="grid-2-equal">
        <div class="card">
          <h3>Yeni Kullanıcı Oluştur</h3>
          <form id="createUserForm">
            <div class="form-grid">
              <div class="form-group">
                <label>Ad Soyad *</label>
                <input class="input" name="full_name" required />
              </div>
              <div class="form-group">
                <label>E-posta *</label>
                <input class="input" type="email" name="email" required />
              </div>
              <div class="form-group">
                <label>Şifre *</label>
                <input class="input" type="password" name="password" required minlength="8" />
              </div>
              <div class="form-group">
                <label>Rol *</label>
                <select class="select" name="role" required>
                  <option value="audiologist">Odyolog</option>
                  <option value="receptionist">Resepsiyon</option>
                  <option value="admin">Yönetici</option>
                </select>
              </div>
            </div>
            <div class="form-actions">
              <button class="btn btn-primary" type="submit">➕ Kullanıcı Ekle</button>
            </div>
          </form>
        </div>

        <div class="card">
          <h3>Rol Modeli</h3>
          <ul class="list-plain">
            <li class="list-item">
              <div class="title">Yönetici (admin)</div>
              <div class="meta">Tüm modüller + ayarlar + audit + kullanıcı yönetimi</div>
            </li>
            <li class="list-item">
              <div class="title">Odyolog (audiologist)</div>
              <div class="meta">Hasta/ölçüm/randevu yönetimi, klinik operasyon akışı</div>
            </li>
            <li class="list-item">
              <div class="title">Resepsiyon (receptionist)</div>
              <div class="meta">Hasta giriş ve randevu planlama, sınırlı operasyon erişimi</div>
            </li>
          </ul>
        </div>
      </section>

      <section class="card">
        <div class="split-header">
          <h3>Kullanıcı Listesi</h3>
          <small class="muted">${state.cache.users.length} kullanıcı</small>
        </div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>ID</th>
                <th>Ad Soyad</th>
                <th>E-posta</th>
                <th>Rol</th>
                <th>Durum</th>
                <th>Son Giriş</th>
                <th>Oluşturma</th>
                <th>İşlemler</th>
              </tr>
            </thead>
            <tbody>
              ${state.cache.users.map(u => `
                <tr>
                  <td>${u.id}</td>
                  <td>${escapeHtml(u.full_name)}</td>
                  <td>${escapeHtml(u.email)}</td>
                  <td><span class="tag info">${escapeHtml(roleLabel(u.role))}</span></td>
                  <td>${u.is_active ? `<span class="tag success">Aktif</span>` : `<span class="tag danger">Pasif</span>`}</td>
                  <td>${u.last_login_at ? fmtDateTime(u.last_login_at) : "-"}</td>
                  <td>${fmtDateTime(u.created_at)}</td>
                  <td>
                    <div class="inline-actions">
                      <button class="btn btn-secondary" data-action="edit-user" data-id="${u.id}">Düzenle</button>
                      <button class="btn btn-secondary" data-action="reset-pass" data-id="${u.id}">Şifre Sıfırla</button>
                    </div>
                  </td>
                </tr>
              `).join("")}
            </tbody>
          </table>
        </div>
      </section>
    `, "Kullanıcılar", "Rol bazlı erişim ve ekip yönetimi");

    bindShellCommonEvents();

    document.getElementById("createUserForm").onsubmit = async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const payload = Object.fromEntries(fd.entries());
      try {
        await api("/api/users", { method: "POST", body: JSON.stringify(payload) });
        showToast("Kullanıcı oluşturuldu");
        await renderUsersPage();
      } catch (err) {
        showToast("Kullanıcı oluşturulamadı", err.message, "error");
      }
    };

    document.querySelectorAll("[data-action='edit-user']").forEach(btn => {
      btn.onclick = () => {
        const user = state.cache.users.find(u => u.id === Number(btn.dataset.id));
        if (user) openUserEditModal(user);
      };
    });
    document.querySelectorAll("[data-action='reset-pass']").forEach(btn => {
      btn.onclick = () => {
        const user = state.cache.users.find(u => u.id === Number(btn.dataset.id));
        if (user) openResetPasswordModal(user);
      };
    });

  } catch (err) {
    showToast("Kullanıcılar yüklenemedi", err.message, "error");
  }
}

function openUserEditModal(user) {
  openModal("Kullanıcı Düzenle", `
    <form id="editUserForm">
      <div class="form-grid">
        <div class="form-group">
          <label>Ad Soyad</label>
          <input class="input" name="full_name" value="${escapeHtml(user.full_name)}" required />
        </div>
        <div class="form-group">
          <label>E-posta</label>
          <input class="input" value="${escapeHtml(user.email)}" disabled />
        </div>
        <div class="form-group">
          <label>Rol</label>
          <select class="select" name="role">
            <option value="audiologist" ${user.role === "audiologist" ? "selected" : ""}>Odyolog</option>
            <option value="receptionist" ${user.role === "receptionist" ? "selected" : ""}>Resepsiyon</option>
            <option value="admin" ${user.role === "admin" ? "selected" : ""}>Yönetici</option>
          </select>
        </div>
        <div class="form-group">
          <label>Durum</label>
          <select class="select" name="is_active">
            <option value="1" ${user.is_active ? "selected" : ""}>Aktif</option>
            <option value="0" ${!user.is_active ? "selected" : ""}>Pasif</option>
          </select>
        </div>
      </div>
      <div class="form-actions">
        <button type="button" class="btn btn-secondary" id="cancelEditUserBtn">İptal</button>
        <button type="submit" class="btn btn-primary">Kaydet</button>
      </div>
    </form>
  `);
  document.getElementById("cancelEditUserBtn").onclick = closeModal;
  document.getElementById("editUserForm").onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const payload = {
      full_name: fd.get("full_name"),
      role: fd.get("role"),
      is_active: fd.get("is_active") === "1"
    };
    try {
      await api(`/api/users/${user.id}`, { method: "PUT", body: JSON.stringify(payload) });
      showToast("Kullanıcı güncellendi");
      closeModal();
      await renderUsersPage();
    } catch (err) {
      showToast("Güncelleme başarısız", err.message, "error");
    }
  };
}

function openResetPasswordModal(user) {
  openModal("Şifre Sıfırla", `
    <div class="note"><strong>${escapeHtml(user.full_name)}</strong> (${escapeHtml(user.email)}) için yeni şifre belirleyin.</div>
    <form id="resetPassForm" style="margin-top:12px;">
      <div class="form-group">
        <label>Yeni Şifre (min 8 karakter)</label>
        <input class="input" type="password" name="newPassword" required minlength="8" />
      </div>
      <div class="form-actions">
        <button type="button" class="btn btn-secondary" id="cancelResetPassBtn">İptal</button>
        <button type="submit" class="btn btn-primary">Şifreyi Sıfırla</button>
      </div>
    </form>
  `);
  document.getElementById("cancelResetPassBtn").onclick = closeModal;
  document.getElementById("resetPassForm").onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    try {
      await api(`/api/users/${user.id}/reset-password`, {
        method: "POST",
        body: JSON.stringify({ newPassword: fd.get("newPassword") })
      });
      showToast("Şifre sıfırlandı");
      closeModal();
    } catch (err) {
      showToast("Şifre sıfırlanamadı", err.message, "error");
    }
  };
}

/* =========================
   AUDIT (ADMIN)
========================= */
async function renderAuditPage() {
  if (state.user.role !== "admin") {
    state.route = "dashboard";
    return renderApp();
  }
  renderLoading("Audit log yükleniyor...");
  try {
    const r = await api("/api/audit?limit=150");
    state.cache.audit = r.data.items;

    appRoot.innerHTML = shellTemplate(`
      <section class="card">
        <div class="split-header">
          <h3>Audit Log</h3>
          <small class="muted">Son 150 işlem</small>
        </div>
        ${
          state.cache.audit.length
            ? `<div class="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Tarih</th>
                      <th>Kullanıcı</th>
                      <th>Aksiyon</th>
                      <th>Varlık</th>
                      <th>ID</th>
                      <th>Meta</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${state.cache.audit.map(l => `
                      <tr>
                        <td>${fmtDateTime(l.created_at)}</td>
                        <td>${escapeHtml(l.full_name || "-")}<div class="muted">${escapeHtml(l.email || "")}</div></td>
                        <td><span class="tag info">${escapeHtml(l.action)}</span></td>
                        <td>${escapeHtml(l.entity_type)}</td>
                        <td>${l.entity_id ?? "-"}</td>
                        <td class="mono">${escapeHtml(JSON.stringify(l.meta || {}))}</td>
                      </tr>
                    `).join("")}
                  </tbody>
                </table>
              </div>`
            : `<div class="empty-state">Audit kaydı bulunamadı.</div>`
        }
      </section>
    `, "Audit Log", "Sistemde yapılan işlemlerin kayıtları");

    bindShellCommonEvents();
  } catch (err) {
    showToast("Audit log yüklenemedi", err.message, "error");
  }
}

/* =========================
   SETTINGS (ADMIN)
========================= */
async function renderSettingsPage() {
  if (state.user.role !== "admin") {
    state.route = "dashboard";
    return renderApp();
  }

  appRoot.innerHTML = shellTemplate(`
    <section class="grid-2-equal">
      <div class="card">
        <h3>Klinik Bilgileri</h3>
        <form id="settingsForm">
          <div class="form-group">
            <label>Klinik Adı</label>
            <input class="input" name="clinic_name" value="${escapeHtml(state.settings?.clinic_name || "")}" required />
          </div>
          <div class="form-group">
            <label>Telefon</label>
            <input class="input" name="phone" value="${escapeHtml(state.settings?.phone || "")}" required />
          </div>
          <div class="form-group">
            <label>Adres</label>
            <textarea name="address" required>${escapeHtml(state.settings?.address || "")}</textarea>
          </div>
          <div class="form-actions">
            <button class="btn btn-primary" type="submit">Kaydet</button>
          </div>
        </form>
      </div>

      <div class="card">
        <h3>Arayüz Notları</h3>
        <ul class="list-plain">
          <li class="list-item">
            <div class="title">Startup görünümü</div>
            <div class="meta">Cam efekti (glassmorphism), dashboard KPI kartları, modern tablo tasarımı</div>
          </li>
          <li class="list-item">
            <div class="title">Operasyon modülleri</div>
            <div class="meta">Hastalar, ölçümler, geçmiş ölçüm tabloları, randevu planlama, audit log</div>
          </li>
          <li class="list-item">
            <div class="title">Geliştirilebilir alanlar (v4)</div>
            <div class="meta">SMS entegrasyonu, e-Nabız veri akışı, PDF rapor üretimi, çoklu şube, cihaz envanteri</div>
          </li>
        </ul>
      </div>
    </section>
  `, "Ayarlar", "Klinik bilgileri ve sistem görünüm konfigürasyonu");

  bindShellCommonEvents();

  document.getElementById("settingsForm").onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const payload = Object.fromEntries(fd.entries());
    try {
      const r = await api("/api/settings", { method: "PUT", body: JSON.stringify(payload) });
      state.settings = r.data.settings;
      showToast("Ayarlar güncellendi");
      await renderSettingsPage();
    } catch (err) {
      showToast("Ayarlar kaydedilemedi", err.message, "error");
    }
  };
}

/* =========================
   PROFILE / PASSWORD
========================= */
async function renderProfilePage() {
  appRoot.innerHTML = shellTemplate(`
    <section class="grid-2-equal">
      <div class="card">
        <h3>Hesap Bilgileri</h3>
        <div class="list-item">
          <div class="title">${escapeHtml(state.user.full_name)}</div>
          <div class="meta">${escapeHtml(state.user.email)}</div>
          <div style="margin-top:8px;"><span class="tag info">${escapeHtml(roleLabel(state.user.role))}</span></div>
        </div>
      </div>
      <div class="card">
        <h3>Şifre Değiştir</h3>
        <form id="changePasswordForm">
          <div class="form-group">
            <label>Mevcut Şifre</label>
            <input class="input" type="password" name="currentPassword" required />
          </div>
          <div class="form-group">
            <label>Yeni Şifre</label>
            <input class="input" type="password" name="newPassword" required minlength="8" />
          </div>
          <div class="form-actions">
            <button class="btn btn-primary" type="submit">Şifreyi Güncelle</button>
          </div>
        </form>
      </div>
    </section>
  `, "Hesap", "Oturum bilgileri ve güvenlik");

  bindShellCommonEvents();

  document.getElementById("changePasswordForm").onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    try {
      await api("/api/auth/change-password", {
        method: "POST",
        body: JSON.stringify({
          currentPassword: fd.get("currentPassword"),
          newPassword: fd.get("newPassword")
        })
      });
      showToast("Şifre güncellendi");
      e.target.reset();
    } catch (err) {
      showToast("Şifre değiştirilemedi", err.message, "error");
    }
  };
}

bootstrap();