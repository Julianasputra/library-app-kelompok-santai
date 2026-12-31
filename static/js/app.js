const $ = (s) => document.querySelector(s);
const esc = (v) =>
  String(v).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const TABS = {
  librarian: ["Overview", "Books", "Members", "Loans"],
  member: ["Browse books", "My loans"],
};
const popup = $("#popup");
popup.onclose = () => (editing = borrowing = null);

function openPopup(html) {
  popup.innerHTML = html;
  popup.classList.remove("book");
  popup.showModal();
}

function editPopup(id) {
  const books = tab === "Books",
    x = find(books ? "books" : "members", id);
  editing = id;
  openPopup(`<h3>${books ? "Ubah buku" : "Ubah anggota"}</h3>
    <form data-kind="${books ? "books" : "members"}">
      ${(books
        ? [
            ["title", "Judul"],
            ["author", "Penulis"],
            ["publisher", "Penerbit"],
            ["year", "Tahun terbit", "number"],
            ["summary", "Ringkasan isi", "textarea"],
            ["stock", "Stok", "number"],
          ]
        : [
            ["name", "Nama"],
            ["phone", "Nomor telepon"],
          ]
      )
        .map(
          ([n, label, type]) =>
            `<label>${label}${input(n, label, x[n], type)}</label>`,
        )
        .join("")}
      <p class="error" role="alert"></p>
      <div class="actions"><button type="button" data-close>Batal</button><button class="primary">Simpan perubahan</button></div>
    </form>`);
}

// Mengembalikan true kalau pengguna memilih lanjut
function confirmPopup(title, text, yes) {
  openPopup(`<h3>${title}</h3><p>${text}</p><form method="dialog"><div class="actions">
    <button value="no" autofocus>Tidak</button><button class="danger" value="yes">${yes}</button></div></form>`);
  popup.returnValue = "";
  return new Promise((done) =>
    popup.addEventListener("close", () => done(popup.returnValue === "yes"), {
      once: true,
    }),
  );
}

// Nama tab di kode tetap, yang tampil di layar memakai bahasa Indonesia
const LABEL = {
  Overview: "Ringkasan",
  Books: "Buku",
  Members: "Anggota",
  Loans: "Peminjaman",
  "Browse books": "Cari buku",
  "My loans": "Pinjaman saya",
};
const ROLE = { librarian: "Pustakawan", member: "Anggota" };
let db = {},
  user = null,
  tab = "",
  editing = null,
  borrowing = null,
  search = "";

function toast(text) {
  const t = $("#toast");
  t.textContent = text;
  t.classList.add("show");
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => t.classList.remove("show"), 2500);
}

async function api(url, method = "GET", body) {
  const res = await fetch("/api/" + url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body && JSON.stringify(body),
  });
  if (res.status === 401) location.replace("/"); // session ended
  const out = await res.json();
  if (!res.ok) throw new Error(out.error);
  return out;
}

const find = (kind, id) => db[kind].find((x) => x.id === id) || {};
const btn = (text, act, id) =>
  `<button data-act="${act}" data-id="${id || ""}">${text}</button>`;
const card = (html, i = 0, tone = "") =>
  `<div class="glass card ${tone}" style="animation-delay:${i * 60}ms">${html}</div>`;
const grid = (list) =>
  `<div class="grid">${list.join("") || `<p class="empty">Belum ada data.</p>`}</div>`;
const input = (name, label, value = "", type = "text") =>
  type === "textarea"
    ? `<textarea name="${name}" rows="4" placeholder="${label}" required>${esc(value)}</textarea>`
    : `<input name="${name}" type="${type}" min="0" placeholder="${label}" value="${esc(value)}" required>`;
const select = (
  name,
  label,
  list,
  text,
) => `<select name="${name}" required><option value="">${label}</option>
  ${list.map((x) => `<option value="${x.id}">${esc(text(x))}</option>`).join("")}</select>`;
const form = (kind, fields, save) =>
  `<form class="tools" data-kind="${kind}">${fields}<button class="primary">${save}</button></form>`;
const manage = (id) => btn("Ubah", "edit", id) + btn("Hapus", "delete", id);

const pad = (n) => String(n).padStart(2, "0");
const day = (plus = 0, from = new Date()) => {
  const d = new Date(from);
  d.setDate(d.getDate() + plus);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
const nowTime = () =>
  `${day()}T${pad(new Date().getHours())}:${pad(new Date().getMinutes())}`;
const tanggal = (d) =>
  new Date(d + "T00:00").toLocaleDateString("id-ID", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
const when = (t) =>
  `${tanggal(t.slice(0, 10))}, pukul ${esc(t.slice(11, 16).replace(":", "."))}`;

function loanCard(l, i) {
  const late =
    l.status === "borrowed" && new Date(l.due_date + "T23:59") < new Date();
  const staff = user.role === "librarian";
  const pickup = l.pickup_time ? `Diambil ${when(l.pickup_time)}<br>` : "";
  let info =
    pickup +
    (l.due_date ? `Kembalikan paling lambat ${tanggal(l.due_date)}<br>` : "");
  const tone = late ? "late" : l.status;
  const status = {
    late: "Terlambat",
    requested: "Menunggu persetujuan",
    borrowed: "Dipinjam",
    returned: "Dikembalikan",
    rejected: "Ditolak",
  }[tone];
  info += `<small>${status}</small>`;
  let actions = "";
  if (l.status === "requested") {
    const from =
      l.pickup_time && l.pickup_time.slice(0, 10) > day()
        ? l.pickup_time.slice(0, 10)
        : day();
    actions = !staff
      ? btn("Batalkan permintaan", "cancel", l.id)
      : `<form data-approve="${l.id}"><label>Tanggal kembali
          <input name="due_date" type="date" min="${from}" value="${day(7, from + "T00:00")}" required></label>
          <button class="primary">Setujui</button>${btn("Tolak", "reject", l.id).replace("<button", '<button type="button"')}</form>`;
  } else if (staff) {
    actions =
      (l.status === "borrowed"
        ? btn("Kembalikan", "return", l.id) +
          btn("Tambah 7 hari", "extend", l.id)
        : "") + btn("Batalkan", "cancel", l.id);
  }
  return card(
    `<h3>${esc(find("books", l.book_id).title)}</h3><p>${esc(find("members", l.member_id).name)}</p>
     <p>${info}</p>${actions}`,
    i,
    tone,
  );
}
const withStatus = (...s) => db.loans.filter((l) => s.includes(l.status));

const bookCards = () =>
  db.books
    .filter((b) =>
      (b.title + b.author).toLowerCase().includes(search.toLowerCase()),
    )
    .map((b, i) =>
      card(
        `${cover(b)}<h3>${esc(b.title)}</h3><p>${esc(b.author)}</p><small>${b.stock ? b.stock + " tersedia" : "Stok habis"}</small><br>
     ${user.role === "librarian" ? manage(b.id) : b.stock ? btn("Pinjam", "request", b.id) : ""}`,
        i,
      ),
    );

const memberCards = () =>
  db.members
    .filter((m) =>
      (m.name + " " + m.phone).toLowerCase().includes(search.toLowerCase()),
    )
    .map((m, i) =>
      card(`<h3>${esc(m.name)}</h3><p>${esc(m.phone)}</p>${manage(m.id)}`, i),
    );

// Sampul dibuat dari CSS; warnanya tetap untuk tiap buku
const COVERS = ["#8c2f2f", "#2f5d8c", "#3f7a52", "#8a5a14", "#6b3f78"];
const cover = (b) =>
  `<div class="cover" style="--cover:${COVERS[b.id.slice(1) % COVERS.length]}" aria-hidden="true"><span>${esc(b.title)}</span><i>${esc(b.author)}</i></div>`;

function bookPopup(id) {
  const b = find("books", id);
  borrowing = id;
  openPopup(`<div class="book-top">${cover(b)}
      <div><h3>${esc(b.title)}</h3><p>oleh ${esc(b.author)}</p>
        <dl><dt>Penerbit</dt><dd>${esc(b.publisher)}</dd>
          <dt>Tahun terbit</dt><dd>${esc(b.year)}</dd>
          <dt>Stok</dt><dd>${esc(b.stock)} tersedia</dd></dl></div></div>
    <h4>Tentang buku ini</h4><p class="summary">${esc(b.summary)}</p>
    <form data-kind="loans">
      <input type="hidden" name="book_id" value="${esc(id)}">
      <label>Waktu pengambilan <input name="pickup_time" type="datetime-local" min="${nowTime()}" required></label>
      <p class="error" role="alert"></p>
      <div class="actions"><button type="button" data-close>Tutup</button><button class="primary">Kirim permintaan</button></div>
    </form>`);
  popup.classList.add("book");
}

const PAGES = {
  Overview: () =>
    grid(
      [
        ["Books", "Buku", db.books.length],
        ["Members", "Anggota", db.members.length],
        ["Loans", "Sedang dipinjam", withStatus("borrowed").length],
        ["Loans", "Permintaan", withStatus("requested").length],
      ].map(([to, name, n], i) =>
        card(
          `<div class="big">${n}</div><p>${name}</p>${btn("Buka", "open", to)}`,
          i,
        ),
      ),
    ),
  Books: () => {
    return (
      form(
        "books",
        input("title", "Judul") +
          input("author", "Penulis") +
          input("publisher", "Penerbit") +
          input("year", "Tahun terbit", "", "number") +
          input("summary", "Ringkasan isi", "", "textarea") +
          input("stock", "Stok", "", "number"),
        "Tambah buku",
      ) +
      searchBox() +
      `<div id="list">${grid(bookCards())}</div>`
    );
  },
  Members: () =>
    searchBox("Cari nama atau nomor telepon") +
    `<div id="list">${grid(memberCards())}</div>`,
  Loans: () =>
    `<h3>Permintaan pinjam</h3>${grid(withStatus("requested").map(loanCard))}
    <h3>Pinjaman baru</h3>` +
    form(
      "loans",
      select("member_id", "Pilih anggota", db.members, (m) => m.name) +
        select(
          "book_id",
          "Pilih buku",
          db.books,
          (b) => `${b.title} (sisa ${b.stock})`,
        ) +
        `<label>Tanggal kembali <input name="due_date" type="date" min="${day()}" value="${day(7)}" required></label>`,
      "Pinjamkan buku",
    ) +
    `<h3>Semua pinjaman</h3>` +
    grid(db.loans.filter((l) => l.status !== "requested").map(loanCard)),
  "Browse books": () =>
    searchBox() + `<div id="list">${grid(bookCards())}</div>`,
  "My loans": () => grid(db.loans.map(loanCard)),
};
const searchBox = (hint = "Cari judul atau penulis") =>
  `<div class="tools"><input id="search" placeholder="${hint}" aria-label="${hint}" value="${esc(search)}"></div>`;

function render() {
  $("#tabs").innerHTML = TABS[user.role]
    .map(
      (t) =>
        `<button class="${t === tab ? "on" : ""}" data-tab="${t}">${LABEL[t]}</button>`,
    )
    .join("");
  const view = $("#view");
  view.style.animation = "none";
  view.offsetWidth; // restart the page animation
  view.style.animation = "";
  view.innerHTML = PAGES[tab]();
}

async function load() {
  for (const kind of ["books", "members", "loans"]) db[kind] = await api(kind);
  render();
}

async function enter() {
  user = await api("me");
  tab = TABS[user.role][0];
  document.body.classList.add(user.role);
  await load();
  $("#hello").textContent =
    `Halo, ${user.role === "librarian" ? ROLE.librarian : db.members[0].name}`;
}

$("#logout").onclick = async () => {
  await api("logout", "POST");
  Tirai.tutup("/");
};

document.addEventListener("submit", async (e) => {
  const { kind, approve } = e.target.dataset;
  if (!kind && !approve) return; // form konfirmasi ditangani oleh dialog
  e.preventDefault();
  const data = Object.fromEntries(new FormData(e.target));
  try {
    if (approve)
      await api("loans/" + approve, "PUT", { action: "approve", ...data });
    else
      await api(
        editing ? `${kind}/${editing}` : kind,
        editing ? "PUT" : "POST",
        data,
      );
    const sent = borrowing;
    editing = borrowing = null;
    if (popup.open) popup.close();
    await load();
    toast(
      approve
        ? "Permintaan disetujui"
        : sent
          ? "Permintaan terkirim, lihat Pinjaman saya"
          : "Tersimpan",
    );
  } catch (err) {
    const box = popup.open && popup.querySelector(".error");
    box ? (box.textContent = err.message) : toast(err.message);
  }
});

document.addEventListener("input", (e) => {
  if (e.target.id !== "search") return;
  search = e.target.value;
  $("#list").innerHTML = grid(tab === "Members" ? memberCards() : bookCards());
});

document.addEventListener("click", async (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  const dot = document.createElement("span");
  const box = b.getBoundingClientRect();
  dot.className = "ripple";
  dot.style.left = e.clientX - box.left + "px";
  dot.style.top = e.clientY - box.top + "px";
  b.append(dot);
  setTimeout(() => dot.remove(), 600);

  if ("close" in b.dataset) return popup.close();

  const { act, id, tab: next } = b.dataset;
  if (next || act === "open") {
    tab = next || id;
    search = "";
    editing = borrowing = null;
    return load().catch((err) => toast(err.message)); // fetch the latest requests and approvals
  }
  if (!act) return;
  if (act === "request") return bookPopup(id);
  if (act === "edit") return editPopup(id);
  if (act === "delete") {
    const x = find(tab.toLowerCase(), id);
    if (
      !(await confirmPopup(
        "Yakin ingin menghapus?",
        `"${esc(x.title || x.name)}" akan dihapus.`,
        "Ya, hapus",
      ))
    )
      return;
  }
  if (act === "cancel") {
    const l = find("loans", id);
    if (
      !(await confirmPopup(
        "Yakin ingin membatalkan?",
        `Pinjaman "${esc(find("books", l.book_id).title)}" akan dihapus.`,
        "Ya, batalkan",
      ))
    )
      return;
  }
  try {
    if (act === "delete") await api(`${tab.toLowerCase()}/${id}`, "DELETE");
    else if (act === "cancel") await api("loans/" + id, "DELETE");
    else await api("loans/" + id, "PUT", { action: act });
    await load();
    toast("Berhasil");
  } catch (err) {
    toast(err.message);
  }
});

enter()
  .catch((err) => toast(err.message))
  .finally(() => Tirai.buka());
