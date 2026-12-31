const $ = s => document.querySelector(s);

function toast(text) {
  const t = $("#toast");
  t.textContent = text;
  t.classList.add("show");
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => t.classList.remove("show"), 2500);
}

Tirai.buka();   

$("#login").onsubmit = async e => {
  e.preventDefault();
  const screen = $("#login-screen");
  screen.classList.add("lit");
  const res = await fetch("/api/login", { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify(Object.fromEntries(new FormData(e.target))) });
  const out = await res.json();
  if (!res.ok) {
    screen.classList.remove("lit");
    e.target.classList.add("shake");
    setTimeout(() => e.target.classList.remove("shake"), 600);
    return toast(out.error);
  }
  const halaman = out.role === "librarian" ? "pustakawan" : "anggota";
  e.target.querySelector("button").disabled = true;
  setTimeout(() => Tirai.tutup("/" + halaman), 350);   // beri waktu lampu menyala
};

// Balik kartu antara Masuk dan Daftar
function balik(daftar) {
  $("#flip").classList.toggle("flipped", daftar);
  $("#login").inert = daftar;
  $("#register").inert = !daftar;
}
for (const b of document.querySelectorAll("[data-flip]"))
  b.onclick = () => balik(!$("#flip").classList.contains("flipped"));

$("#register").onsubmit = async e => {
  e.preventDefault();
  const form = e.target, button = form.querySelector(".primary");
  button.disabled = true;
  try {
    const res = await fetch("/api/register", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(Object.fromEntries(new FormData(form))) });
    const out = await res.json();
    if (!res.ok) {
      form.classList.add("shake");
      setTimeout(() => form.classList.remove("shake"), 600);
      return toast(out.error);
    }
    form.reset();
    balik(false);
    $("#login").username.value = out.username;
    $("#k-id").textContent = out.member_id;
    $("#k-name").textContent = out.name;
    $("#k-user").textContent = out.username;
    $("#k-date").textContent = new Date().toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" });
    setTimeout(() => $("#kartu").showModal(), 500);   // tunggu kartu selesai berbalik
  } catch {
    toast("Server tidak bisa dihubungi.");
  } finally {
    button.disabled = false;
  }
};
$("#kartu").onclose = () => $("#login").password.focus();
