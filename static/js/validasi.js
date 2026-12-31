// Pesan "kolom wajib diisi" dari browser diganti ke bahasa Indonesia
document.addEventListener("invalid", e => {
  const el = e.target, v = el.validity;
  el.setCustomValidity("");
  if (v.valid) return;
  el.setCustomValidity(v.valueMissing ? "Kolom ini wajib diisi."
    : v.rangeUnderflow ? "Nilainya terlalu kecil atau tanggalnya sudah lewat."
    : "Isian belum sesuai.");
}, true);
for (const type of ["input", "change"])
  document.addEventListener(type, e => e.target.setCustomValidity?.(""), true);
