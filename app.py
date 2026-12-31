from datetime import date, datetime, timedelta
import secrets
from flask import Flask, jsonify, redirect, render_template, request, session
from data import DATA, USERS

app = Flask(__name__)
app.secret_key = secrets.token_hex(16)
app.config["SESSION_COOKIE_SAMESITE"] = "Lax"

FIELDS = {"books": ["title", "author", "publisher", "year", "summary", "stock"], "members": ["name", "phone"]}


def fail(message, code=400):
    return jsonify(error=message), code


def new_id(kind):
    used = [int(key[1:]) for key in DATA[kind]]
    return kind[0].upper() + str(max(used, default=0) + 1)


def clean(kind, body):
    item = {f: str(body.get(f, "")).strip() for f in FIELDS[kind]}
    if not all(item.values()):
        return None
    if kind == "books":
        if not item["stock"].isdecimal():
            return None
        item["stock"] = int(item["stock"])
        if not item["year"].isdecimal() or not 1000 <= int(item["year"]) <= date.today().year + 1:
            return None
        item["year"] = int(item["year"])
    return item


def me():
    return USERS.get(session.get("user"))


# Alamat halaman untuk tiap peran
PAGES = {"librarian": "/pustakawan", "member": "/anggota"}
STATUS = {"requested": "menunggu persetujuan", "borrowed": "dipinjam",
          "returned": "dikembalikan", "rejected": "ditolak"}
BULAN = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli",
         "Agustus", "September", "Oktober", "November", "Desember"]


@app.before_request
def guard():
    if not request.path.startswith("/api/") or request.path in ("/api/login", "/api/register"):
        return
    if not me():
        return fail("Silakan masuk terlebih dahulu.", 401)
    # Anggota hanya boleh melihat, keluar, mengajukan pinjaman, dan membatalkan permintaannya sendiri
    if (me()["role"] != "librarian" and request.method != "GET"
            and request.endpoint not in ("logout", "borrow", "cancel_loan")):
        return fail("Hanya pustakawan yang dapat melakukan ini.", 403)


@app.after_request
def no_cache(response):
    # Mencegah tombol Kembali menampilkan halaman terlindung setelah keluar
    if not request.path.startswith("/static/"):
        response.headers["Cache-Control"] = "no-store"
    return response


@app.post("/api/login")
def login():
    body = request.get_json(silent=True) or {}
    username = str(body.get("username", ""))
    user = USERS.get(username)
    if not user or user["password"] != body.get("password"):
        return fail("Nama pengguna atau kata sandi salah.", 401)
    session.clear()
    session["user"] = username
    return jsonify(ok=True, role=user["role"])


@app.post("/api/register")
def register():
    body = request.get_json(silent=True) or {}
    username = str(body.get("username", "")).strip()
    password = str(body.get("password", ""))
    member = clean("members", body)
    if not username or not password or member is None:
        return fail("Isi semua kolom.")
    if username in USERS:
        return fail("Nama pengguna sudah dipakai.")
    key = new_id("members")
    DATA["members"][key] = member
    USERS[username] = {"password": password, "role": "member", "member_id": key}
    return jsonify(member_id=key, username=username, name=member["name"]), 201


@app.post("/api/logout")
def logout():
    session.clear()
    return jsonify(ok=True)


@app.get("/api/me")
def who_am_i():
    return jsonify(username=session["user"], role=me()["role"])


@app.get("/")
def login_page():
    if me():
        return redirect(PAGES[me()["role"]])
    return render_template("login.html")


@app.get("/pustakawan", defaults={"role": "librarian"})
@app.get("/anggota", defaults={"role": "member"})
def app_page(role):
    if not me():
        return redirect("/")
    if me()["role"] != role:
        return redirect(PAGES[me()["role"]])
    return render_template("app.html")


@app.get("/api/<any(books, members, loans):kind>")
def read(kind):
    rows = [{"id": k, **v} for k, v in DATA[kind].items()]
    own = me()["member_id"]
    if own and kind != "books":
        field = "id" if kind == "members" else "member_id"
        rows = [r for r in rows if r[field] == own]
    return jsonify(rows)


@app.post("/api/<any(books):kind>")
def create(kind):
    item = clean(kind, request.get_json(silent=True) or {})
    if item is None:
        return fail("Isi semua kolom dengan benar. Stok minimal 0.")
    key = new_id(kind)
    DATA[kind][key] = item
    return jsonify(id=key, **item), 201


@app.put("/api/<any(books, members):kind>/<key>")
def update(kind, key):
    if key not in DATA[kind]:
        return fail("Data tidak ditemukan.", 404)
    item = clean(kind, request.get_json(silent=True) or {})
    if item is None:
        return fail("Isi semua kolom dengan benar. Stok minimal 0.")
    DATA[kind][key] = item
    return jsonify(id=key, **item)


@app.delete("/api/<any(books, members):kind>/<key>")
def delete(kind, key):
    if key not in DATA[kind]:
        return fail("Data tidak ditemukan.", 404)
    ref = "book_id" if kind == "books" else "member_id"
    if any(loan[ref] == key for loan in DATA["loans"].values()):
        return fail("Data ini masih punya catatan pinjaman. Batalkan pinjamannya terlebih dahulu.")
    del DATA[kind][key]
    if kind == "members":
        for name in [n for n, u in USERS.items() if u["member_id"] == key]:
            del USERS[name]
    return jsonify(ok=True)


def parse(kind, value):
    """Ubah teks menjadi date atau datetime; None jika tidak valid."""
    try:
        return kind.fromisoformat(str(value))
    except ValueError:
        return None


@app.post("/api/loans")
def borrow():
    body = request.get_json(silent=True) or {}
    is_member = me()["role"] == "member"
    # Anggota hanya bisa meminjam untuk dirinya sendiri
    member_id = me()["member_id"] if is_member else str(body.get("member_id", ""))
    book_id = str(body.get("book_id", ""))
    book = DATA["books"].get(book_id)
    if not book or member_id not in DATA["members"]:
        return fail("Pilih anggota dan buku.")
    if book["stock"] < 1:
        return fail("Stok buku ini habis.")
    loan = {"book_id": book_id, "member_id": member_id, "loan_date": date.today().isoformat(),
            "due_date": "", "status": "requested", "pickup_time": ""}
    if is_member:
        pickup = parse(datetime, body.get("pickup_time"))
        if not pickup or pickup.tzinfo or pickup < datetime.now() - timedelta(minutes=1):
            return fail("Pilih waktu pengambilan yang belum lewat.")
        if any(x["book_id"] == book_id and x["member_id"] == member_id
               and x["status"] in ("requested", "borrowed") for x in DATA["loans"].values()):
            return fail("Anda sudah mengajukan atau sedang meminjam buku ini.")
        loan["pickup_time"] = pickup.isoformat(timespec="minutes")
    else:
        due = parse(date, body.get("due_date"))
        if not due or due < date.today():
            return fail("Pilih tanggal kembali yang belum lewat.")
        loan.update(due_date=due.isoformat(), status="borrowed")
        book["stock"] -= 1
    key = new_id("loans")
    DATA["loans"][key] = loan
    return jsonify(id=key, **loan), 201


@app.put("/api/loans/<key>")
def change_loan(key):
    loan = DATA["loans"].get(key)
    if not loan:
        return fail("Pinjaman tidak ditemukan.", 404)
    body = request.get_json(silent=True) or {}
    action = body.get("action")
    needed = {"approve": "requested", "reject": "requested",
              "return": "borrowed", "extend": "borrowed"}.get(action)
    if not needed:
        return fail("Aksi tidak dikenal.")
    if loan["status"] != needed:
        return fail(f"Status pinjaman ini sudah {STATUS[loan['status']]}.")
    book = DATA["books"][loan["book_id"]]
    if action == "approve":
        if book["stock"] < 1:
            return fail("Stok buku ini habis.")
        due = parse(date, body.get("due_date"))
        pickup = parse(datetime, loan["pickup_time"])
        earliest = max(date.today(), pickup.date() if pickup else date.today())
        if not due or due < earliest:
            return fail(f"Tanggal kembali paling cepat {earliest.day} {BULAN[earliest.month - 1]} {earliest.year}.")
        loan.update(status="borrowed", due_date=due.isoformat())
        book["stock"] -= 1
    elif action == "reject":
        loan["status"] = "rejected"
    elif action == "return":
        loan["status"] = "returned"
        book["stock"] += 1
    else:
        due = date.fromisoformat(loan["due_date"]) + timedelta(days=7)
        loan["due_date"] = due.isoformat()
    return jsonify(id=key, **loan)


@app.delete("/api/loans/<key>")
def cancel_loan(key):
    loan = DATA["loans"].get(key)
    if me()["role"] == "member":
        if not loan or loan["member_id"] != me()["member_id"]:
            return fail("Pinjaman tidak ditemukan.", 404)
        if loan["status"] != "requested":
            return fail("Hanya permintaan yang masih menunggu yang dapat dibatalkan.")
    if not loan:
        return fail("Pinjaman tidak ditemukan.", 404)
    del DATA["loans"][key]
    if loan["status"] == "borrowed":
        DATA["books"][loan["book_id"]]["stock"] += 1
    return jsonify(ok=True)


if __name__ == "__main__":
    app.run(host="127.0.0.1", port=5000)
