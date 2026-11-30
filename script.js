const rawDB = {
  workbook: null,
  pegawai: [],
  absensi: [],
  kinerja: [],
  evaluasi: [],
  cuti: [],
  aktivitas: [],
  sessionAktivitas: [],
  direktori: [],
  rekrutmen: [],
  posisi: [],
  hasUnsavedChanges: false
};

const filters = {
  bulan: "2025-06",
  divisi: "ALL",
  dirSearch: "",
  dirPage: 1,
  dirPageSize: 10,
  cutiStatus: "ALL"
};

const state = {
  periodeLabel: "Juni 2025",
  ringkasanKpi: {
    totalKaryawan: 0,
    deltaKaryawan: "0 dari bulan lalu",
    kehadiran: "0,0%",
    deltaKehadiran: "0,0% dari bulan lalu",
    kinerja: "0,0",
    deltaKinerja: "0,0 dari bulan lalu",
    posisiAktif: 0,
    infoPosisi: "0 prioritas perlu diisi"
  },
  trenBulanan: {
    labels: [],
    kehadiran: [],
    kinerja: []
  },
  pipeline: [],
  aktivitas: [],
  pengajuanTerbaru: [],
  jadwalCuti: [],
  direktori: [],
  kinerjaDetail: {
    diAtasTarget: "0%",
    evaluasiSelesai: 0,
    distribusiLabel: ["1,0–1,9", "2,0–2,9", "3,0–3,9", "4,0–4,4", "4,5–5,0"],
    distribusiNilai: [0, 0, 0, 0, 0],
    rataDivisi: []
  },
  posisiPrioritas: [],
  absensiDetail: {
    sedangCuti: 0,
    menungguTinjauan: 0
  }
};

let activeCharts = [];
let currentPage = "ringkasan";
let lastFileSignature = "";
let isManualFile = false;

const NAMA_BULAN = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
const NAMA_BULAN_LENGKAP = [
  "Januari", "Februari", "Maret", "April", "Mei", "Juni",
  "Juli", "Agustus", "September", "Oktober", "November", "Desember"
];

function formatLabelBulan(kodeBulan) {
  const parts = String(kodeBulan || "").split("-");
  if (parts.length === 2) {
    const idx = parseInt(parts[1], 10) - 1;
    if (idx >= 0 && idx < 12) return `${NAMA_BULAN_LENGKAP[idx]} ${parts[0]}`;
  }
  return String(kodeBulan || "-");
}

function parseTanggalExcel(val) {
  if (val === undefined || val === null || val === "") return null;
  if (typeof val === "number" && val > 20000 && val < 80000) {
    const utcDays = Math.floor(val - 25569);
    return new Date(utcDays * 86400 * 1000);
  }
  const parsed = new Date(val);
  return isNaN(parsed.getTime()) ? null : parsed;
}

function formatTanggalSingkat(val) {
  const dt = parseTanggalExcel(val);
  if (!dt) return String(val || "-");
  const tgl = dt.getUTCDate();
  const bln = NAMA_BULAN[dt.getUTCMonth()];
  const thn = dt.getUTCFullYear();
  return `${tgl} ${bln} ${thn}`;
}

function getKodeBulanDariTanggal(val) {
  const dt = parseTanggalExcel(val);
  if (!dt) return "";
  const thn = dt.getUTCFullYear();
  const bln = String(dt.getUTCMonth() + 1).padStart(2, "0");
  return `${thn}-${bln}`;
}

function formatRentangCuti(mulaiVal, selesaiVal) {
  const dtMulai = parseTanggalExcel(mulaiVal);
  const dtSelesai = parseTanggalExcel(selesaiVal);

  if (dtMulai && dtSelesai) {
    const tgl1 = dtMulai.getUTCDate();
    const bln1 = NAMA_BULAN[dtMulai.getUTCMonth()];
    const tgl2 = dtSelesai.getUTCDate();
    const bln2 = NAMA_BULAN[dtSelesai.getUTCMonth()];

    if (tgl1 === tgl2 && bln1 === bln2) return `${tgl1} ${bln1}`;
    if (bln1 === bln2) return `${tgl1}–${tgl2} ${bln1}`;
    return `${tgl1} ${bln1}–${tgl2} ${bln2}`;
  }

  if (dtMulai) return `${dtMulai.getUTCDate()} ${NAMA_BULAN[dtMulai.getUTCMonth()]}`;
  return String(mulaiVal || "-");
}

function parseAngka(val) {
  if (typeof val === "number") return val;
  if (typeof val === "string") {
    const num = parseFloat(val.replace("%", "").replace(",", ".").trim());
    return isNaN(num) ? NaN : num;
  }
  return NaN;
}

function formatAngkaID(num, desimal = 1) {
  if (isNaN(num)) return "0";
  return num.toFixed(desimal).replace(".", ",");
}

function formatDelta(selisih, desimal = 1, akhiran = "") {
  if (isNaN(selisih) || Math.abs(selisih) < 0.05) {
    return `0${desimal > 0 ? ",0" : ""}${akhiran} dari bulan lalu`;
  }
  const tanda = selisih > 0 ? "+" : "-";
  const nilai = desimal > 0 ? formatAngkaID(Math.abs(selisih), desimal) : Math.abs(Math.round(selisih));
  return `${tanda}${nilai}${akhiran} dari bulan lalu`;
}

function getInitials(name) {
  return String(name || "HR")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join("");
}

function getAvatarColor(index) {
  const colors = ["av-peach", "av-mint", "av-blue"];
  return colors[index % colors.length];
}

function showToast(pesan) {
  const container = document.getElementById("toastContainer");
  if (!container) return;
  const item = document.createElement("div");
  item.className = "toast-item";
  item.textContent = pesan;
  container.appendChild(item);
  setTimeout(() => {
    item.remove();
  }, 3200);
}

function destroyCharts() {
  activeCharts.forEach((c) => c.destroy());
  activeCharts = [];
}

function navigasiKe(page) {
  document.querySelectorAll(".nav-btn").forEach((b) => {
    b.classList.toggle("active", b.dataset.page === page);
  });
  renderPage(page);
}

function getStatusBadgeClass(status) {
  const s = String(status || "").toLowerCase();
  if (s.includes("setuju")) return "badge-ok";
  if (s.includes("tolak")) return "badge-no";
  return "badge-wait";
}

function ubahStatusCuti(leaveId, statusBaru) {
  const target = rawDB.cuti.find((c) => String(c.Leave_ID) === String(leaveId));
  if (!target) return;

  target.Status_Pengajuan = statusBaru;
  rawDB.hasUnsavedChanges = true;

  const exportBtn = document.getElementById("exportExcelBtn");
  if (exportBtn) exportBtn.classList.add("has-changes");

  const empInfo = rawDB.pegawai.find((p) => String(p.Employee_ID).trim() === String(target.Employee_ID).trim());
  const divisiEmp = empInfo?.Divisi || empInfo?.Departemen || "ALL";

  const entriBaru = {
    Judul_Aktivitas: `Cuti ${target.Nama_Pegawai} ${statusBaru.toLowerCase()}`,
    Deskripsi: `${target.Jenis_Cuti} (${formatRentangCuti(target.Tanggal_Mulai, target.Tanggal_Selesai)})`,
    Waktu_Relatif: "Baru saja",
    Divisi: divisiEmp,
    tipe: statusBaru.toLowerCase() === "disetujui" ? "icon-green" : "icon-amber",
    sortKey: Date.now()
  };

  rawDB.sessionAktivitas.unshift(entriBaru);
  rawDB.aktivitas.unshift({
    Judul_Aktivitas: entriBaru.Judul_Aktivitas,
    Deskripsi: entriBaru.Deskripsi,
    Waktu_Relatif: entriBaru.Waktu_Relatif
  });

  showToast(`Pengajuan cuti ${target.Nama_Pegawai} telah ${statusBaru.toLowerCase()}.`);
  hitungStateDariFilter();
}

function eksporWorkbookKeExcel() {
  if (!rawDB.workbook) {
    showToast("Data Excel belum dimuat.");
    return;
  }

  if (rawDB.cuti.length > 0 && rawDB.workbook.Sheets["Pengajuan_Cuti"]) {
    rawDB.workbook.Sheets["Pengajuan_Cuti"] = XLSX.utils.json_to_sheet(rawDB.cuti);
  }

  if (rawDB.aktivitas.length > 0 && rawDB.workbook.Sheets["Aktivitas_Terbaru"]) {
    rawDB.workbook.Sheets["Aktivitas_Terbaru"] = XLSX.utils.json_to_sheet(rawDB.aktivitas);
  }

  XLSX.writeFile(rawDB.workbook, "data_hr.xlsx");
  rawDB.hasUnsavedChanges = false;
  const exportBtn = document.getElementById("exportExcelBtn");
  if (exportBtn) exportBtn.classList.remove("has-changes");
  showToast("File data_hr.xlsx berhasil diunduh.");
}

function bukaModalKaryawan(empId) {
  const emp = state.direktori.find((e) => e.id === empId);
  if (!emp) return;

  const modal = document.getElementById("employeeModal");
  const headerInfo = document.getElementById("modalHeaderInfo");
  const body = document.getElementById("modalBody");

  const evalEmp = rawDB.evaluasi.find((ev) => String(ev.Employee_ID).trim() === empId);
  const skorEval = evalEmp
    ? `${formatAngkaID(parseAngka(evalEmp.Skor_Kinerja), 1)} / 5 (${evalEmp.Kategori_Penilaian || "-"})`
    : "Belum dievaluasi";

  const riwayatHadir = rawDB.absensi
    .filter((a) => String(a.Employee_ID).trim() === empId)
    .sort((a, b) => String(a.Bulan).localeCompare(String(b.Bulan)));

  headerInfo.innerHTML = `
    <div class="avatar-circle av-blue">${getInitials(emp.nama)}</div>
    <div>
      <div class="list-title" style="font-size:1.05rem">${emp.nama}</div>
      <div class="list-desc">${emp.id} · ${emp.jabatan}</div>
    </div>
  `;

  body.innerHTML = `
    <div class="modal-grid">
      <div class="modal-field">
        <div class="modal-field-label">Divisi / Departemen</div>
        <div class="modal-field-val">${emp.divisi}</div>
      </div>
      <div class="modal-field">
        <div class="modal-field-label">Status &amp; Tipe</div>
        <div class="modal-field-val">${emp.status} · ${emp.jenisKaryawan}</div>
      </div>
      <div class="modal-field">
        <div class="modal-field-label">Lokasi Kerja</div>
        <div class="modal-field-val">${emp.kota}, ${emp.wilayah}</div>
      </div>
      <div class="modal-field">
        <div class="modal-field-label">Masa Kerja</div>
        <div class="modal-field-val">${emp.masaKerja} tahun</div>
      </div>
      <div class="modal-field">
        <div class="modal-field-label">Rata-rata Kehadiran</div>
        <div class="modal-field-val">${emp.kehadiran}</div>
      </div>
      <div class="modal-field">
        <div class="modal-field-label">Evaluasi Kinerja Q2</div>
        <div class="modal-field-val">${skorEval}</div>
      </div>
    </div>

    <div class="list-title" style="font-size:0.86rem">Riwayat Kehadiran per Bulan</div>
    <div class="mini-bars">
      ${
        riwayatHadir.length > 0
          ? riwayatHadir
              .map((r) => {
                const idx = parseInt(String(r.Bulan).split("-")[1], 10) - 1;
                const bln = idx >= 0 && idx < 12 ? NAMA_BULAN[idx] : r.Bulan;
                return `
                  <div class="mini-bar-item">
                    <div class="mini-bar-val">${Math.round(parseAngka(r.Persentase_Kehadiran))}%</div>
                    <div class="mini-bar-lbl">${bln}</div>
                  </div>`;
              })
              .join("")
          : `<div class="list-desc">Tidak ada riwayat absensi bulanan.</div>`
      }
    </div>
  `;

  modal.hidden = false;
}

function renderDirectoryRows() {
  const tbody = document.getElementById("directoryBody");
  const infoEl = document.getElementById("dirPageInfo");
  const prevBtn = document.getElementById("dirPrevBtn");
  const nextBtn = document.getElementById("dirNextBtn");
  if (!tbody) return;

  const kw = filters.dirSearch.toLowerCase();
  const filtered = state.direktori.filter(
    (emp) =>
      emp.nama.toLowerCase().includes(kw) ||
      emp.divisi.toLowerCase().includes(kw) ||
      emp.jabatan.toLowerCase().includes(kw) ||
      emp.id.toLowerCase().includes(kw)
  );

  const totalPages = Math.max(1, Math.ceil(filtered.length / filters.dirPageSize));
  if (filters.dirPage > totalPages) filters.dirPage = totalPages;

  const startIdx = (filters.dirPage - 1) * filters.dirPageSize;
  const pageItems = filtered.slice(startIdx, startIdx + filters.dirPageSize);

  if (infoEl) {
    infoEl.textContent =
      filtered.length > 0
        ? `Menampilkan ${startIdx + 1}–${Math.min(startIdx + filters.dirPageSize, filtered.length)} dari ${filtered.length} karyawan (klik baris untuk detail)`
        : "Tidak ada data karyawan yang sesuai";
  }
  if (prevBtn) prevBtn.disabled = filters.dirPage <= 1;
  if (nextBtn) nextBtn.disabled = filters.dirPage >= totalPages;

  if (pageItems.length === 0) {
    tbody.innerHTML = `<tr><td colspan="4" style="text-align:center;color:#94a3b8;padding:20px;">Data karyawan tidak ditemukan.</td></tr>`;
    return;
  }

  tbody.innerHTML = pageItems
    .map(
      (emp, i) => `
      <tr data-emp-id="${emp.id}">
        <td>
          <div class="emp-cell">
            <div class="avatar-circle ${getAvatarColor(startIdx + i)}">${getInitials(emp.nama)}</div>
            <div>
              <div>${emp.nama}</div>
              <div class="emp-sub-id">${emp.id}</div>
            </div>
          </div>
        </td>
        <td>${emp.divisi}</td>
        <td>${emp.jabatan}</td>
        <td><strong>${emp.kehadiran}</strong></td>
      </tr>`
    )
    .join("");

  tbody.querySelectorAll("tr[data-emp-id]").forEach((tr) => {
    tr.addEventListener("click", () => bukaModalKaryawan(tr.dataset.empId));
  });
}

function renderDeltaSpan(text) {
  const parts = text.split(" ");
  const nilai = parts[0];
  const sisa = parts.slice(1).join(" ");
  const isNeg = nilai.startsWith("-");
  const cls = isNeg ? "trend-down" : "trend-up";
  const panah = isNeg ? "↘" : "↗";
  return `<span class="${cls}">${panah} ${nilai}</span> ${sisa}`;
}

function renderPage(page) {
  currentPage = page;
  destroyCharts();

  const titleEl = document.getElementById("pageTitle");
  const subEl = document.getElementById("pageSubtitle");
  const container = document.getElementById("pageContainer");

  const divisiTag = filters.divisi === "ALL" ? "Seluruh Divisi" : `Divisi ${filters.divisi}`;

  if (page === "ringkasan") {
    titleEl.textContent = "Selamat datang, Tim HR 👋";
    subEl.textContent = `Gambaran HC Dalam Satu Tempat · ${divisiTag} (${state.periodeLabel}).`;
    const pipeTop = state.pipeline.slice(0, 4);
    const maxPipe = Math.max(...pipeTop.map((p) => p.jumlah), 1);
    const infoPosParts = state.ringkasanKpi.infoPosisi.split(" ");

    container.innerHTML = `
      <div class="section-head">
        <h2>Ringkasan organisasi</h2>
        <p>Klik kartu indikator untuk melihat rincian tiap bagian</p>
      </div>

      <div class="kpi-grid-4">
        <div class="kpi-card clickable" data-goto="ringkasan-dir">
          <div class="kpi-icon icon-blue">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path>
              <circle cx="9" cy="7" r="4"></circle>
            </svg>
          </div>
          <div class="kpi-label">Total karyawan</div>
          <div class="kpi-number">${state.ringkasanKpi.totalKaryawan}</div>
          <div class="kpi-foot">${renderDeltaSpan(state.ringkasanKpi.deltaKaryawan)}</div>
        </div>

        <div class="kpi-card clickable" data-goto="absensi">
          <div class="kpi-icon icon-green">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path>
              <circle cx="8.5" cy="7" r="4"></circle>
              <polyline points="17 11 19 13 23 9"></polyline>
            </svg>
          </div>
          <div class="kpi-label">Tingkat kehadiran</div>
          <div class="kpi-number">${state.ringkasanKpi.kehadiran}</div>
          <div class="kpi-foot">${renderDeltaSpan(state.ringkasanKpi.deltaKehadiran)}</div>
        </div>

        <div class="kpi-card clickable" data-goto="kinerja">
          <div class="kpi-icon icon-purple">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <circle cx="12" cy="8" r="6"></circle>
              <path d="M15.477 12.89 17 22l-5-3-5 3 1.523-9.11"></path>
            </svg>
          </div>
          <div class="kpi-label">Rata-rata kinerja</div>
          <div class="kpi-number">${state.ringkasanKpi.kinerja}<small>/5</small></div>
          <div class="kpi-foot">${renderDeltaSpan(state.ringkasanKpi.deltaKinerja)}</div>
        </div>

        <div class="kpi-card clickable" data-goto="rekrutmen">
          <div class="kpi-icon icon-amber">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <rect x="2" y="7" width="20" height="14" rx="2"></rect>
              <path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"></path>
            </svg>
          </div>
          <div class="kpi-label">Posisi aktif</div>
          <div class="kpi-number">${state.ringkasanKpi.posisiAktif}</div>
          <div class="kpi-foot"><span class="trend-warn">• ${infoPosParts.slice(0, 2).join(" ")}</span> ${infoPosParts.slice(2).join(" ")}</div>
        </div>
      </div>

      <div class="grid-2-asym">
        <div class="card">
          <div class="card-header">
            <div>
              <div class="card-title">Tren kinerja &amp; kehadiran</div>
              <div class="card-sub">Perbandingan dalam 6 bulan terakhir (${divisiTag})</div>
            </div>
          </div>
          <div class="chart-box">
            <canvas id="trendDualChart"></canvas>
          </div>
        </div>

        <div class="card">
          <div class="card-header">
            <div>
              <div class="card-title">Pipeline rekrutmen</div>
              <div class="card-sub">Pergerakan kandidat bulan ini</div>
            </div>
          </div>
          <div class="progress-list">
            ${pipeTop
              .map(
                (item) => `
                <div class="progress-row">
                  <span class="progress-name">${item.tahap}</span>
                  <div class="progress-track">
                    <div class="progress-fill ${item.warna}" style="width:${Math.round((item.jumlah / maxPipe) * 100)}%"></div>
                  </div>
                  <span class="progress-val">${item.jumlah}</span>
                </div>`
              )
              .join("")}
          </div>
        </div>
      </div>

      <div class="grid-2-equal">
        <div class="card">
          <div class="card-header">
            <div>
              <div class="card-title">Aktivitas terbaru</div>
              <div class="card-sub">Pembaruan otomatis dari data HR (${divisiTag})</div>
            </div>
          </div>
          <div class="item-list">
            ${
              state.aktivitas.length > 0
                ? state.aktivitas
                    .slice(0, 4)
                    .map(
                      (act) => `
                      <div class="list-row">
                        <div class="list-left">
                          <div class="kpi-icon ${act.tipe}" style="margin-bottom:0">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                              <circle cx="12" cy="12" r="9"></circle>
                              <polyline points="12 7 12 12 15 15"></polyline>
                            </svg>
                          </div>
                          <div>
                            <div class="list-title">${act.judul}</div>
                            <div class="list-desc">${act.deskripsi}</div>
                          </div>
                        </div>
                        <span class="list-time">${act.waktu}</span>
                      </div>`
                    )
                    .join("")
                : `<div class="list-desc">Belum ada aktivitas tercatat untuk filter terpilih.</div>`
            }
          </div>
        </div>

        <div class="card">
          <div class="card-header">
            <div>
              <div class="card-title">Pengajuan cuti</div>
              <div class="card-sub">Tinjau dan setujui pengajuan terbaru</div>
            </div>
          </div>
          <div class="item-list">
            ${
              state.pengajuanTerbaru.length > 0
                ? state.pengajuanTerbaru
                    .slice(0, 4)
                    .map(
                      (cuti, idx) => `
                      <div class="list-row">
                        <div class="list-left">
                          <div class="avatar-circle ${getAvatarColor(idx)}">${getInitials(cuti.nama)}</div>
                          <div>
                            <div class="list-title">${cuti.nama}</div>
                            <div class="list-desc">${cuti.jenis} · ${cuti.tanggal}</div>
                          </div>
                        </div>
                        ${
                          cuti.status.toLowerCase() === "menunggu"
                            ? `<div class="action-group">
                                <button type="button" class="btn-act btn-approve" data-leave-id="${cuti.leaveId}" data-action="Disetujui">Setujui</button>
                                <button type="button" class="btn-act btn-reject" data-leave-id="${cuti.leaveId}" data-action="Ditolak">Tolak</button>
                              </div>`
                            : `<span class="badge-pill ${getStatusBadgeClass(cuti.status)}">${cuti.status}</span>`
                        }
                      </div>`
                    )
                    .join("")
                : `<div class="list-desc">Tidak ada pengajuan cuti untuk filter terpilih.</div>`
            }
          </div>
        </div>
      </div>

      <div class="card" id="directoryCard">
        <div class="card-header">
          <div>
            <div class="card-title">Direktori karyawan</div>
            <div class="card-sub" id="dirPageInfo">Memuat direktori...</div>
          </div>
          <div class="table-controls">
            <div class="search-box">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <circle cx="11" cy="11" r="8"></circle>
                <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
              </svg>
              <input type="text" id="dirSearchInput" value="${filters.dirSearch}" placeholder="Cari nama, ID, atau jabatan..." />
            </div>
          </div>
        </div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>KARYAWAN</th>
                <th>DIVISI</th>
                <th>JABATAN</th>
                <th>KEHADIRAN</th>
              </tr>
            </thead>
            <tbody id="directoryBody"></tbody>
          </table>
        </div>
        <div class="pagination-bar">
          <span class="list-desc">Klik baris karyawan untuk melihat profil lengkap</span>
          <div class="pagination-btns">
            <button type="button" class="page-btn" id="dirPrevBtn">← Sebelumnya</button>
            <button type="button" class="page-btn" id="dirNextBtn">Berikutnya →</button>
          </div>
        </div>
      </div>
    `;

    container.querySelectorAll(".kpi-card[data-goto]").forEach((card) => {
      card.addEventListener("click", () => {
        const dest = card.dataset.goto;
        if (dest === "ringkasan-dir") {
          document.getElementById("directoryCard")?.scrollIntoView({ behavior: "smooth" });
        } else {
          navigasiKe(dest);
        }
      });
    });

    container.querySelectorAll("button[data-leave-id]").forEach((btn) => {
      btn.addEventListener("click", () => {
        ubahStatusCuti(btn.dataset.leaveId, btn.dataset.action);
      });
    });

    renderDirectoryRows();
    document.getElementById("dirSearchInput").addEventListener("input", (e) => {
      filters.dirSearch = e.target.value;
      filters.dirPage = 1;
      renderDirectoryRows();
    });

    document.getElementById("dirPrevBtn").addEventListener("click", () => {
      if (filters.dirPage > 1) {
        filters.dirPage -= 1;
        renderDirectoryRows();
      }
    });

    document.getElementById("dirNextBtn").addEventListener("click", () => {
      filters.dirPage += 1;
      renderDirectoryRows();
    });

    const minHadir =
      state.trenBulanan.kehadiran.length > 0
        ? Math.max(0, Math.floor(Math.min(...state.trenBulanan.kehadiran) - 3))
        : 90;

    const dualChart = new Chart(document.getElementById("trendDualChart"), {
      type: "line",
      data: {
        labels: state.trenBulanan.labels,
        datasets: [
          {
            label: "Kehadiran (%)",
            data: state.trenBulanan.kehadiran,
            borderColor: "#3b82f6",
            backgroundColor: "rgba(59, 130, 246, 0.08)",
            fill: true,
            tension: 0.4,
            pointRadius: 4,
            yAxisID: "y"
          },
          {
            label: "Kinerja (/5)",
            data: state.trenBulanan.kinerja,
            borderColor: "#10b981",
            backgroundColor: "transparent",
            tension: 0.4,
            pointRadius: 4,
            yAxisID: "y1"
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: "index", intersect: false },
        plugins: { legend: { position: "top", align: "end" } },
        scales: {
          y: { min: minHadir, max: 100, ticks: { callback: (v) => v + "%" }, grid: { color: "#f1f5f9" } },
          y1: { min: 3.5, max: 5, display: false },
          x: { grid: { display: false } }
        }
      }
    });
    activeCharts.push(dualChart);
  }

  if (page === "kinerja") {
    titleEl.textContent = "Kinerja karyawan";
    subEl.textContent = `Pencapaian dan distribusi evaluasi · ${divisiTag}.`;

    container.innerHTML = `
      <div class="section-head">
        <h2>Kinerja karyawan</h2>
        <p>Gambaran penilaian dan perkembangan performa tim.</p>
      </div>

      <div class="kpi-grid-3">
        <div class="kpi-card">
          <div class="kpi-label">Rata-rata penilaian</div>
          <div class="kpi-number">${state.ringkasanKpi.kinerja} / 5</div>
          <div class="kpi-foot">${divisiTag}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Di atas target</div>
          <div class="kpi-number">${state.kinerjaDetail.diAtasTarget}</div>
          <div class="kpi-foot">Dari karyawan yang dinilai</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Evaluasi selesai</div>
          <div class="kpi-number">${state.kinerjaDetail.evaluasiSelesai}</div>
          <div class="kpi-foot">Dari ${state.ringkasanKpi.totalKaryawan} karyawan</div>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <div class="card-title">Distribusi penilaian</div>
            <div class="card-sub">Proporsi hasil evaluasi terbaru</div>
          </div>
        </div>
        <div class="chart-box">
          <canvas id="distribusiChart"></canvas>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <div class="card-title">Rata-rata per divisi</div>
            <div class="card-sub">Klik baris divisi untuk memfilter dashboard</div>
          </div>
        </div>
        <div class="progress-list">
          ${state.kinerjaDetail.rataDivisi
            .map(
              (d) => `
              <div class="progress-row" style="cursor:pointer" data-filter-div="${d.divisi}">
                <span class="progress-name">${d.divisi}</span>
                <div class="progress-track">
                  <div class="progress-fill fill-teal" style="width:${Math.min(100, Math.round((d.skor / 5) * 100))}%"></div>
                </div>
                <span class="progress-val">${formatAngkaID(d.skor, 2)}</span>
              </div>`
            )
            .join("")}
        </div>
      </div>
    `;

    container.querySelectorAll("[data-filter-div]").forEach((row) => {
      row.addEventListener("click", () => {
        const div = row.dataset.filterDiv;
        filters.divisi = filters.divisi === div ? "ALL" : div;
        const sel = document.getElementById("divisionSelect");
        if (sel) sel.value = filters.divisi;
        showToast(filters.divisi === "ALL" ? "Menampilkan semua divisi." : `Filter aktif: Divisi ${div}`);
        hitungStateDariFilter();
      });
    });

    const distChart = new Chart(document.getElementById("distribusiChart"), {
      type: "bar",
      data: {
        labels: state.kinerjaDetail.distribusiLabel,
        datasets: [
          {
            label: "Jumlah Pegawai",
            data: state.kinerjaDetail.distribusiNilai,
            backgroundColor: ["#dbeafe", "#bfdbfe", "#93c5fd", "#4f7df3", "#14b8a6"],
            borderRadius: 8,
            barPercentage: 0.45
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          y: { beginAtZero: true, grid: { color: "#f1f5f9" } },
          x: { grid: { display: false } }
        }
      }
    });
    activeCharts.push(distChart);
  }

  if (page === "rekrutmen") {
    titleEl.textContent = "Rekrutmen";
    subEl.textContent = "Lihat perjalanan kandidat dan kebutuhan talenta.";
    const maxPipe = Math.max(...state.pipeline.map((p) => p.jumlah), 1);
    const penawaranObj = state.pipeline.find((p) => p.tahap.toLowerCase().includes("tawar"));

    container.innerHTML = `
      <div class="section-head">
        <h2>Rekrutmen</h2>
        <p>Pantau kebutuhan posisi dan perjalanan kandidat.</p>
      </div>

      <div class="kpi-grid-3">
        <div class="kpi-card">
          <div class="kpi-label">Posisi aktif</div>
          <div class="kpi-number">${state.ringkasanKpi.posisiAktif}</div>
          <div class="kpi-foot">${state.ringkasanKpi.infoPosisi}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Kandidat aktif</div>
          <div class="kpi-number">${state.pipeline[0]?.jumlah || 0}</div>
          <div class="kpi-foot">Dalam seluruh tahapan</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Penawaran terkirim</div>
          <div class="kpi-number">${penawaranObj ? penawaranObj.jumlah : 0}</div>
          <div class="kpi-foot">Pada tahap akhir</div>
        </div>
      </div>

      <div class="grid-2-asym">
        <div class="card">
          <div class="card-header">
            <div>
              <div class="card-title">Tahapan kandidat</div>
              <div class="card-sub">Jumlah kandidat menurut tahap seleksi</div>
            </div>
          </div>
          <div class="progress-list">
            ${state.pipeline
              .map(
                (item) => `
                <div class="progress-row">
                  <span class="progress-name">${item.tahap}</span>
                  <div class="progress-track">
                    <div class="progress-fill ${item.warna}" style="width:${Math.round((item.jumlah / maxPipe) * 100)}%"></div>
                  </div>
                  <span class="progress-val">${item.jumlah}</span>
                </div>`
              )
              .join("")}
          </div>
        </div>

        <div class="card">
          <div class="card-header">
            <div>
              <div class="card-title">Posisi prioritas</div>
              <div class="card-sub">Kebutuhan tim paling mendesak</div>
            </div>
          </div>
          <div class="divider-list">
            ${state.posisiPrioritas
              .map(
                (pos) => `
                <div class="divider-row">
                  <div class="list-title">${pos.posisi}</div>
                  <div class="list-desc">${pos.info}</div>
                </div>`
              )
              .join("")}
          </div>
        </div>
      </div>
    `;
  }

  if (page === "absensi") {
    titleEl.textContent = "Absensi & cuti";
    subEl.textContent = `Pantau kehadiran dan kelola pengajuan cuti · ${divisiTag}.`;
    const minHadir =
      state.trenBulanan.kehadiran.length > 0
        ? Math.max(0, Math.floor(Math.min(...state.trenBulanan.kehadiran) - 3))
        : 90;

    const cutiFiltered = state.jadwalCuti.filter((c) => {
      if (filters.cutiStatus === "ALL") return true;
      return c.status.toLowerCase() === filters.cutiStatus.toLowerCase();
    });

    container.innerHTML = `
      <div class="section-head">
        <h2>Absensi &amp; cuti</h2>
        <p>Ringkasan kehadiran dan persetujuan jadwal cuti karyawan.</p>
      </div>

      <div class="kpi-grid-3">
        <div class="kpi-card">
          <div class="kpi-label">Tingkat kehadiran</div>
          <div class="kpi-number">${state.ringkasanKpi.kehadiran}</div>
          <div class="kpi-foot">${state.periodeLabel}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Sedang cuti</div>
          <div class="kpi-number">${state.absensiDetail.sedangCuti}</div>
          <div class="kpi-foot">Pengajuan disetujui</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Menunggu tinjauan</div>
          <div class="kpi-number">${state.absensiDetail.menungguTinjauan}</div>
          <div class="kpi-foot">Perlu persetujuan HR</div>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <div class="card-title">Tren kehadiran</div>
            <div class="card-sub">Persentase kehadiran enam bulan terakhir (${divisiTag})</div>
          </div>
        </div>
        <div class="chart-box">
          <canvas id="kehadiranBarChart"></canvas>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <div class="card-title">Jadwal cuti mendatang</div>
            <div class="card-sub">Menampilkan ${cutiFiltered.length} pengajuan cuti</div>
          </div>
          <div class="filter-tabs">
            ${["ALL", "Menunggu", "Disetujui", "Ditolak"]
              .map(
                (st) => `
                <button type="button" class="tab-pill ${filters.cutiStatus === st ? "active" : ""}" data-cuti-tab="${st}">
                  ${st === "ALL" ? "Semua" : st}
                </button>`
              )
              .join("")}
          </div>
        </div>
        <div class="divider-list">
          ${
            cutiFiltered.length > 0
              ? cutiFiltered
                  .map(
                    (c) => `
                    <div class="divider-row list-row">
                      <div>
                        <div class="list-title">${c.nama}</div>
                        <div class="list-desc">${c.tanggal} · ${c.jenis} (${c.durasi} hari)</div>
                      </div>
                      ${
                        c.status.toLowerCase() === "menunggu"
                          ? `<div class="action-group">
                              <button type="button" class="btn-act btn-approve" data-leave-id="${c.leaveId}" data-action="Disetujui">Setujui</button>
                              <button type="button" class="btn-act btn-reject" data-leave-id="${c.leaveId}" data-action="Ditolak">Tolak</button>
                            </div>`
                          : `<span class="badge-pill ${getStatusBadgeClass(c.status)}">${c.status}</span>`
                      }
                    </div>`
                  )
                  .join("")
              : `<div class="list-desc">Tidak ada data cuti pada kategori status ini.</div>`
          }
        </div>
      </div>
    `;

    container.querySelectorAll("[data-cuti-tab]").forEach((tab) => {
      tab.addEventListener("click", () => {
        filters.cutiStatus = tab.dataset.cutiTab;
        renderPage("absensi");
      });
    });

    container.querySelectorAll("button[data-leave-id]").forEach((btn) => {
      btn.addEventListener("click", () => {
        ubahStatusCuti(btn.dataset.leaveId, btn.dataset.action);
      });
    });

    const barChart = new Chart(document.getElementById("kehadiranBarChart"), {
      type: "bar",
      data: {
        labels: state.trenBulanan.labels,
        datasets: [
          {
            label: "Kehadiran (%)",
            data: state.trenBulanan.kehadiran,
            backgroundColor: "#5b8def",
            borderRadius: 8,
            barPercentage: 0.35
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          y: { min: minHadir, max: 100, ticks: { callback: (v) => v + "%" }, grid: { color: "#f1f5f9" } },
          x: { grid: { display: false } }
        }
      }
    });
    activeCharts.push(barChart);
  }
}

function getSheetRows(workbook, sheetName) {
  const sheet = workbook.Sheets[sheetName];
  return sheet ? XLSX.utils.sheet_to_json(sheet) : [];
}

function isiDropdownFilter() {
  const divSelect = document.getElementById("divisionSelect");
  const periodSelect = document.getElementById("periodSelect");

  if (divSelect) {
    const divSet = new Set();
    rawDB.pegawai.forEach((p) => {
      if (p.Divisi) divSet.add(String(p.Divisi).trim());
    });
    const sortedDivs = Array.from(divSet).sort();
    divSelect.innerHTML =
      `<option value="ALL">Semua Divisi</option>` +
      sortedDivs.map((d) => `<option value="${d}">${d}</option>`).join("");
    divSelect.value = sortedDivs.includes(filters.divisi) ? filters.divisi : "ALL";
  }

  if (periodSelect) {
    const blnSet = new Set();
    rawDB.absensi.forEach((a) => {
      if (a.Bulan) blnSet.add(String(a.Bulan).trim());
    });
    const sortedBlns = Array.from(blnSet).sort();
    if (sortedBlns.length > 0) {
      periodSelect.innerHTML = sortedBlns
        .map((b) => `<option value="${b}">${formatLabelBulan(b)}</option>`)
        .join("");
      if (!sortedBlns.includes(filters.bulan)) {
        filters.bulan = sortedBlns[sortedBlns.length - 1];
      }
      periodSelect.value = filters.bulan;
    }
  }
}

function hitungStateDariFilter() {
  const empMap = new Map();
  rawDB.pegawai.forEach((r) => {
    const id = String(r.Employee_ID || "").trim();
    if (!id) return;
    empMap.set(id, {
      id,
      nama: r.Nama_Pegawai || id,
      divisi: r.Divisi || r.Departemen || "-",
      jabatan: r.Jabatan || "-",
      wilayah: r.Wilayah || "-",
      kota: r.Kota || "-",
      jenisKaryawan: r.Jenis_Karyawan || "Tetap",
      masaKerja: r.Masa_Kerja_Tahun || 0,
      status: r.Status_Pegawai || "Aktif",
      tglMasuk: r.Tanggal_Bergabung || r.Tanggal_Masuk || null
    });
  });

  rawDB.direktori.forEach((r) => {
    const id = String(r.Employee_ID || "").trim();
    if (id && !empMap.has(id)) {
      empMap.set(id, {
        id,
        nama: r.Nama_Pegawai || id,
        divisi: r.Divisi || "-",
        jabatan: r.Jabatan || "-",
        wilayah: r.Wilayah || "-",
        kota: r.Kota || "-",
        jenisKaryawan: "Tetap",
        masaKerja: r.Masa_Kerja_Tahun || 0,
        status: r.Status || "Aktif",
        tglMasuk: null
      });
    }
  });

  // Filter pegawai sesuai dropdown divisi
  const allowedEmpIds = new Set();
  empMap.forEach((info, id) => {
    const matchDiv = filters.divisi === "ALL" || info.divisi === filters.divisi;
    if (matchDiv && String(info.status).toLowerCase() === "aktif") {
      allowedEmpIds.add(id);
    }
  });

  state.ringkasanKpi.totalKaryawan = allowedEmpIds.size;
  state.periodeLabel = formatLabelBulan(filters.bulan);

  // 1. Kehadiran & Tren Bulanan
  const absensiPerBulan = new Map();
  const absensiPerPegawai = new Map();

  rawDB.absensi.forEach((r) => {
    const empId = String(r.Employee_ID || "").trim();
    if (!allowedEmpIds.has(empId)) return;

    const bln = String(r.Bulan || "").trim();
    const persen = parseAngka(r.Persentase_Kehadiran);
    if (bln && !isNaN(persen)) {
      if (!absensiPerBulan.has(bln)) absensiPerBulan.set(bln, { sum: 0, count: 0 });
      const entry = absensiPerBulan.get(bln);
      entry.sum += persen;
      entry.count += 1;
    }

    if (!isNaN(persen)) {
      if (!absensiPerPegawai.has(empId)) absensiPerPegawai.set(empId, { sum: 0, count: 0 });
      const ep = absensiPerPegawai.get(empId);
      ep.sum += persen;
      ep.count += 1;
    }
  });

  const bulanUrut = Array.from(absensiPerBulan.keys()).sort();
  const idxTerpilih = bulanUrut.indexOf(filters.bulan);

  if (idxTerpilih >= 0) {
    const curr = absensiPerBulan.get(bulanUrut[idxTerpilih]);
    const avgCurr = curr.sum / curr.count;
    state.ringkasanKpi.kehadiran = `${formatAngkaID(avgCurr, 1)}%`;

    if (idxTerpilih >= 1) {
      const prev = absensiPerBulan.get(bulanUrut[idxTerpilih - 1]);
      const avgPrev = prev.sum / prev.count;
      state.ringkasanKpi.deltaKehadiran = formatDelta(avgCurr - avgPrev, 1, "%");
      state.ringkasanKpi.deltaKaryawan = formatDelta(curr.count - prev.count, 0);
    } else {
      state.ringkasanKpi.deltaKehadiran = formatDelta(0, 1, "%");
      state.ringkasanKpi.deltaKaryawan = formatDelta(0, 0);
    }
  }

  // Direktori karyawan
  state.direktori = Array.from(allowedEmpIds).map((id) => {
    const info = empMap.get(id);
    const h = absensiPerPegawai.get(id);
    return {
      ...info,
      kehadiran: h ? `${Math.round(h.sum / h.count)}%` : "96%"
    };
  });

  // 2. Kinerja Bulanan & Evaluasi Q2
  const kinerjaPerBulan = new Map();
  rawDB.kinerja.forEach((r) => {
    const empId = String(r.Employee_ID || "").trim();
    if (!allowedEmpIds.has(empId)) return;
    const bln = String(r.Bulan || "").trim();
    const skor = parseAngka(r.Skor_Kinerja);
    if (bln && !isNaN(skor)) {
      if (!kinerjaPerBulan.has(bln)) kinerjaPerBulan.set(bln, { sum: 0, count: 0 });
      const entry = kinerjaPerBulan.get(bln);
      entry.sum += skor;
      entry.count += 1;
    }
  });

  const semuaBulan = Array.from(new Set([...absensiPerBulan.keys(), ...kinerjaPerBulan.keys()]))
    .sort()
    .slice(-6);

  state.trenBulanan.labels = semuaBulan.map((b) => {
    const idx = parseInt(b.split("-")[1], 10) - 1;
    return idx >= 0 && idx < 12 ? NAMA_BULAN[idx] : b;
  });
  state.trenBulanan.kehadiran = semuaBulan.map((b) => {
    const item = absensiPerBulan.get(b);
    return item ? Number((item.sum / item.count).toFixed(2)) : 0;
  });
  state.trenBulanan.kinerja = semuaBulan.map((b) => {
    const item = kinerjaPerBulan.get(b);
    return item ? Number((item.sum / item.count).toFixed(2)) : 0;
  });

  if (idxTerpilih >= 1) {
    const kCurr = kinerjaPerBulan.get(bulanUrut[idxTerpilih]);
    const kPrev = kinerjaPerBulan.get(bulanUrut[idxTerpilih - 1]);
    if (kCurr && kPrev) {
      state.ringkasanKpi.deltaKinerja = formatDelta(kCurr.sum / kCurr.count - kPrev.sum / kPrev.count, 1);
    }
  }

  // Evaluasi Kinerja (Q2)
  const evalFiltered = rawDB.evaluasi.filter((e) => {
    if (filters.divisi === "ALL") return true;
    return String(e.Divisi || "") === filters.divisi;
  });

  if (evalFiltered.length > 0) {
    let sumSkor = 0;
    let countSkor = 0;
    let countSelesai = 0;
    let countDiAtas = 0;
    const buckets = [0, 0, 0, 0, 0];

    evalFiltered.forEach((e) => {
      const skor = parseAngka(e.Skor_Kinerja);
      if (String(e.Status_Evaluasi || "Selesai").toLowerCase() === "selesai") countSelesai += 1;
      if (String(e.Di_Atas_Target || "").toLowerCase() === "ya" || (!isNaN(skor) && skor >= 4.0)) countDiAtas += 1;

      if (!isNaN(skor)) {
        sumSkor += skor;
        countSkor += 1;
        if (skor < 2.0) buckets[0] += 1;
        else if (skor < 3.0) buckets[1] += 1;
        else if (skor < 4.0) buckets[2] += 1;
        else if (skor < 4.5) buckets[3] += 1;
        else buckets[4] += 1;
      }
    });

    const latestBln = bulanUrut[bulanUrut.length - 1];
    if (filters.bulan === latestBln && countSkor > 0) {
      state.ringkasanKpi.kinerja = formatAngkaID(sumSkor / countSkor, 1);
    } else if (kinerjaPerBulan.has(filters.bulan)) {
      const kb = kinerjaPerBulan.get(filters.bulan);
      state.ringkasanKpi.kinerja = formatAngkaID(kb.sum / kb.count, 1);
    }

    state.kinerjaDetail.evaluasiSelesai = countSelesai;
    state.kinerjaDetail.diAtasTarget = `${Math.round((countDiAtas / evalFiltered.length) * 100)}%`;
    state.kinerjaDetail.distribusiNilai = buckets;
  }

  // Rata-rata per divisi
  const divAllMap = {};
  rawDB.evaluasi.forEach((e) => {
    const div = e.Divisi || "Lainnya";
    const skor = parseAngka(e.Skor_Kinerja);
    if (!isNaN(skor)) {
      if (!divAllMap[div]) divAllMap[div] = { sum: 0, count: 0 };
      divAllMap[div].sum += skor;
      divAllMap[div].count += 1;
    }
  });
  state.kinerjaDetail.rataDivisi = Object.keys(divAllMap)
    .map((d) => ({ divisi: d, skor: Number((divAllMap[d].sum / divAllMap[d].count).toFixed(2)) }))
    .sort((a, b) => b.skor - a.skor);

  // 3. Rekrutmen & Posisi Aktif
  if (rawDB.rekrutmen.length > 0) {
    let seleksiAwal = 0;
    let wawancara = 0;
    let penawaran = 0;
    let diterima = 0;

    rawDB.rekrutmen.forEach((r) => {
      const tahap = String(r.Tahap_Akhir || "").toLowerCase();
      if (tahap === "diterima") {
        diterima += 1;
        penawaran += 1;
        wawancara += 1;
        seleksiAwal += 1;
      } else if (tahap === "penawaran") {
        penawaran += 1;
        wawancara += 1;
        seleksiAwal += 1;
      } else if (tahap === "wawancara") {
        wawancara += 1;
        seleksiAwal += 1;
      } else if (tahap === "seleksi awal") {
        seleksiAwal += 1;
      }
    });

    state.pipeline = [
      { tahap: "Lamaran masuk", jumlah: rawDB.rekrutmen.length, warna: "fill-blue" },
      { tahap: "Seleksi awal", jumlah: seleksiAwal, warna: "fill-blue" },
      { tahap: "Wawancara", jumlah: wawancara, warna: "fill-teal" },
      { tahap: "Penawaran", jumlah: penawaran, warna: "fill-teal" },
      { tahap: "Diterima", jumlah: diterima, warna: "fill-teal" }
    ];
  }

  if (rawDB.posisi.length > 0) {
    const aktifRows = rawDB.posisi.filter((p) => String(p.Status || "Aktif").toLowerCase() === "aktif");
    const prioRows = aktifRows.filter((p) => String(p.Prioritas || "").toLowerCase().includes("prioritas"));
    state.ringkasanKpi.posisiAktif = aktifRows.length;
    state.ringkasanKpi.infoPosisi = `${prioRows.length} prioritas perlu diisi`;
    state.posisiPrioritas = prioRows.map((p) => ({
      posisi: p.Posisi || "-",
      info: `${p.Departemen || "-"} · ${p.Jumlah_Kebutuhan || 1} kebutuhan`
    }));
  }

  // 4. Pengajuan Cuti & Jadwal Cuti
  const cutiFiltered = rawDB.cuti.filter((c) => {
    if (filters.divisi === "ALL") return true;
    const empId = String(c.Employee_ID || "").trim();
    return allowedEmpIds.has(empId);
  });

  let countDisetujui = 0;
  let countMenunggu = 0;

  const mappedCuti = cutiFiltered.map((c, idx) => {
    const empId = String(c.Employee_ID || "").trim();
    const empObj = empMap.get(empId);
    const nama = c.Nama_Pegawai || empObj?.nama || empId;
    const divisi = empObj?.divisi || "-";
    const status = String(c.Status_Pengajuan || "Menunggu").trim();

    if (status.toLowerCase() === "disetujui") countDisetujui += 1;
    if (status.toLowerCase() === "menunggu") countMenunggu += 1;

    return {
      leaveId: c.Leave_ID || `LV-${idx}`,
      nama,
      divisi,
      jenis: c.Jenis_Cuti || "Cuti tahunan",
      tanggal: formatRentangCuti(c.Tanggal_Mulai, c.Tanggal_Selesai),
      status,
      durasi: c.Durasi_Hari || 1,
      tglPengajuan: parseTanggalExcel(c.Tanggal_Pengajuan)?.getTime() || 0,
      tglMulai: parseTanggalExcel(c.Tanggal_Mulai)?.getTime() || 0,
      tglPengajuanRaw: c.Tanggal_Pengajuan
    };
  });

  state.absensiDetail.sedangCuti = countDisetujui;
  state.absensiDetail.menungguTinjauan = countMenunggu;
  state.pengajuanTerbaru = [...mappedCuti].sort((a, b) => b.tglPengajuan - a.tglPengajuan);
  state.jadwalCuti = [...mappedCuti].sort((a, b) => a.tglMulai - b.tglMulai);

  // 5. Aktivitas Terbaru (Dinamis dari seluruh perubahan data + filter divisi & periode)
  const aktivitasGabungan = [];

  // A. Aktivitas persetujuan cuti langsung di sesi web
  rawDB.sessionAktivitas.forEach((sa, idx) => {
    if (filters.divisi === "ALL" || sa.Divisi === filters.divisi || sa.Divisi === "ALL") {
      aktivitasGabungan.push({
        judul: sa.Judul_Aktivitas,
        deskripsi: sa.Deskripsi,
        waktu: sa.Waktu_Relatif,
        tipe: sa.tipe || "icon-blue",
        sortKey: (sa.sortKey || Date.now()) - idx
      });
    }
  });

  // B. Aktivitas otomatis dari Pengajuan_Cuti terbaru
  state.pengajuanTerbaru.slice(0, 6).forEach((c) => {
    const bulanCuti = getKodeBulanDariTanggal(c.tglPengajuanRaw);
    if (bulanCuti && bulanCuti > filters.bulan) return;

    const stLower = c.status.toLowerCase();
    let judulAct = `Pengajuan cuti · ${c.nama}`;
    let tipeIcon = "icon-blue";

    if (stLower === "disetujui") {
      judulAct = `Cuti ${c.nama} disetujui`;
      tipeIcon = "icon-green";
    } else if (stLower === "ditolak") {
      judulAct = `Cuti ${c.nama} ditolak`;
      tipeIcon = "icon-amber";
    }

    aktivitasGabungan.push({
      judul: judulAct,
      deskripsi: `${c.jenis} (${c.tanggal}) · ${c.divisi}`,
      waktu: c.tglPengajuanRaw ? formatTanggalSingkat(c.tglPengajuanRaw) : c.tanggal,
      tipe: tipeIcon,
      sortKey: c.tglPengajuan || c.tglMulai || 0
    });
  });

  // C. Aktivitas otomatis dari Data_Rekrutmen (kandidat tahap akhir)
  rawDB.rekrutmen.forEach((r, idx) => {
    const divRek = String(r.Divisi || r.Departemen || "").trim();
    if (filters.divisi !== "ALL" && divRek && divRek.toLowerCase() !== filters.divisi.toLowerCase()) {
      return;
    }
    const tahap = String(r.Tahap_Akhir || "").trim();
    const tahapLower = tahap.toLowerCase();
    if (tahapLower === "diterima" || tahapLower === "penawaran") {
      const namaKandidat = r.Nama_Kandidat || r.Nama || `Kandidat #${idx + 1}`;
      const posisi = r.Posisi || r.Jabatan || "Posisi Terbuka";
      const tglRek = parseTanggalExcel(r.Tanggal_Update || r.Tanggal_Melamar)?.getTime() || 0;
      aktivitasGabungan.push({
        judul: tahapLower === "diterima" ? `Kandidat diterima · ${namaKandidat}` : `Penawaran dikirim · ${namaKandidat}`,
        deskripsi: `${posisi}${divRek ? ` · ${divRek}` : ""}`,
        waktu: r.Tanggal_Update || r.Tanggal_Melamar ? formatTanggalSingkat(r.Tanggal_Update || r.Tanggal_Melamar) : tahap,
        tipe: "icon-green",
        sortKey: tglRek
      });
    }
  });

  // D. Aktivitas manual dari sheet Aktivitas_Terbaru (jika ada)
  rawDB.aktivitas.forEach((a, i) => {
    const judulManual = a.Judul_Aktivitas || "Pembaruan SDM";
    const deskManual = a.Deskripsi || "";
    const divKolom = String(a.Divisi || "").trim();

    if (filters.divisi !== "ALL") {
      const teksGabungan = `${judulManual} ${deskManual} ${divKolom}`.toLowerCase();
      const cocokDivisi = divKolom
        ? divKolom.toLowerCase() === filters.divisi.toLowerCase()
        : teksGabungan.includes(filters.divisi.toLowerCase());
      if (!cocokDivisi) return;
    }

    const sudahAda = aktivitasGabungan.some(
      (item) => item.judul.toLowerCase() === judulManual.toLowerCase()
    );
    if (!sudahAda) {
      aktivitasGabungan.push({
        judul: judulManual,
        deskripsi: deskManual,
        waktu: a.Waktu_Relatif || "-",
        tipe: i === 0 ? "icon-blue" : i === 1 ? "icon-green" : "icon-amber",
        sortKey: 1000 - i
      });
    }
  });

  aktivitasGabungan.sort((a, b) => b.sortKey - a.sortKey);
  state.aktivitas = aktivitasGabungan;

  renderPage(currentPage);
}

function prosesWorkbook(workbook, namaFile) {
  const waktuSekarang = new Date().toLocaleTimeString("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit"
  });
  document.getElementById("statusBadge").textContent = `• ${namaFile} (${waktuSekarang})`;

  rawDB.workbook = workbook;
  rawDB.pegawai = getSheetRows(workbook, "Data_Pegawai");
  rawDB.absensi = getSheetRows(workbook, "Absensi");
  rawDB.kinerja = getSheetRows(workbook, "Kinerja");
  rawDB.evaluasi = getSheetRows(workbook, "Evaluasi_Kinerja");
  rawDB.cuti = getSheetRows(workbook, "Pengajuan_Cuti");
  rawDB.aktivitas = getSheetRows(workbook, "Aktivitas_Terbaru");
  rawDB.direktori = getSheetRows(workbook, "Direktori_Pegawai");
  rawDB.rekrutmen = getSheetRows(workbook, "Data_Rekrutmen");
  rawDB.posisi = getSheetRows(workbook, "Posisi_Aktif");
  rawDB.hasUnsavedChanges = false;

  isiDropdownFilter();
  hitungStateDariFilter();
}

function hitungSignature(buffer) {
  const view = new Uint8Array(buffer);
  let hash = view.length;
  const step = Math.max(1, Math.floor(view.length / 300));
  for (let i = 0; i < view.length; i += step) {
    hash = (hash * 31 + view[i]) >>> 0;
  }
  return `${view.length}_${hash}`;
}

function cekPembaruanExcel() {
  if (isManualFile) return;

  fetch(`data_hr.xlsx?t=${Date.now()}`, { cache: "no-store" })
    .then((res) => {
      if (!res.ok) throw new Error("File belum tersedia");
      return res.arrayBuffer();
    })
    .then((buf) => {
      const sig = hitungSignature(buf);
      if (sig !== lastFileSignature) {
        lastFileSignature = sig;
        const wb = XLSX.read(buf, { type: "array" });
        prosesWorkbook(wb, "data_hr.xlsx");
      }
    })
    .catch(() => {});
}

// Event Listeners Global
document.querySelectorAll(".nav-btn").forEach((btn) => {
  btn.addEventListener("click", () => navigasiKe(btn.dataset.page));
});

document.getElementById("divisionSelect").addEventListener("change", (e) => {
  filters.divisi = e.target.value;
  filters.dirPage = 1;
  hitungStateDariFilter();
});

document.getElementById("periodSelect").addEventListener("change", (e) => {
  filters.bulan = e.target.value;
  hitungStateDariFilter();
});

document.getElementById("exportExcelBtn").addEventListener("click", eksporWorkbookKeExcel);

document.getElementById("modalCloseBtn").addEventListener("click", () => {
  document.getElementById("employeeModal").hidden = true;
});

document.getElementById("employeeModal").addEventListener("click", (e) => {
  if (e.target.id === "employeeModal") {
    e.target.hidden = true;
  }
});

document.getElementById("excelInput").addEventListener("change", (e) => {
  const file = e.target.files[0];
  if (!file) return;
  isManualFile = true;
  rawDB.sessionAktivitas = [];
  const reader = new FileReader();
  reader.onload = (evt) => {
    const wb = XLSX.read(evt.target.result, { type: "binary" });
    prosesWorkbook(wb, file.name);
    showToast(`File ${file.name} berhasil dimuat.`);
  };
  reader.readAsBinaryString(file);
});

renderPage("ringkasan");
cekPembaruanExcel();
setInterval(cekPembaruanExcel, 3000);
