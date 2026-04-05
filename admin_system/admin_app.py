#!/usr/bin/env python3
"""
TrustNest Admin System (Desktop Application)
- Built with Python + Tkinter (no external UI framework)
- Connects to existing TrustNest backend API
- UI redesigned: dark security theme + animated RGB border
"""

from __future__ import annotations

import colorsys
import json
import sys
import tkinter as tk
from datetime import datetime
from tkinter import messagebox, ttk
from urllib import error, parse, request


# ── Colour palette ─────────────────────────────────────────────────────────
class T:
    BG = "#080c18"   # deepest background (window fill)
    BG2 = "#0b1020"   # panels, tabs
    BG3 = "#111827"   # cards, frames
    BG4 = "#1a2235"   # inputs, listboxes
    BORDER = "#1e3050"   # subtle dividers
    ACCENT = "#00c8ff"   # cyan accent / highlights
    ACCENT2 = "#0060e0"   # deeper blue
    SUCCESS = "#00e676"   # green
    WARNING = "#ffc400"   # amber
    DANGER = "#ff3d6e"   # red
    TEXT = "#dde6f0"   # primary text
    TEXT2 = "#7a8ca8"   # muted / labels
    TEXT3 = "#3a4a62"   # very muted
    SEL_BG = "#0a3060"   # treeview selection bg
    SEL_FG = "#00c8ff"   # treeview selection fg
    HDR_BG = "#0d1830"   # treeview header bg
    HDR_FG = "#00c8ff"   # treeview header fg

    # Fonts
    F_UI = ("Segoe UI", 9)
    F_BOLD = ("Segoe UI", 9, "bold")
    F_TITLE = ("Segoe UI", 17, "bold")
    F_HEAD = ("Segoe UI", 11, "bold")
    F_MONO = ("Consolas", 9)
    F_METRIC = ("Segoe UI", 22, "bold")
    F_SMALL = ("Segoe UI", 8)


# ── API client (unchanged logic) ─────────────────────────────────────────────
class ApiClient:
    def __init__(self, base_url: str = "http://localhost:4000/api") -> None:
        self.base_url = base_url.rstrip("/")
        self.token: str | None = None

    def set_base_url(self, base_url: str) -> None:
        self.base_url = base_url.rstrip("/")

    def _call(self, method: str, path: str, payload: dict | None = None) -> dict:
        data = None
        headers = {"Content-Type": "application/json"}
        if self.token:
            headers["Authorization"] = f"Bearer {self.token}"
        if payload is not None:
            data = json.dumps(payload).encode("utf-8")

        req = request.Request(
            f"{self.base_url}{path}", data=data, headers=headers, method=method
        )
        try:
            with request.urlopen(req, timeout=25) as resp:
                raw = resp.read().decode("utf-8") if resp.readable() else ""
                if not raw:
                    return {}
                return json.loads(raw)
        except error.HTTPError as exc:
            raw = exc.read().decode("utf-8", errors="ignore")
            message = f"HTTP {exc.code}"
            if raw:
                try:
                    payload_json = json.loads(raw)
                    message = payload_json.get("message", message)
                except json.JSONDecodeError:
                    message = raw.strip()[:220]
            raise RuntimeError(message) from exc
        except error.URLError as exc:
            raise RuntimeError(f"Connection failed: {exc.reason}") from exc

    def login(self, email: str, password: str) -> dict:
        payload = self._call("POST", "/auth/login",
                             {"email": email, "password": password})
        token = payload.get("token")
        if not token:
            raise RuntimeError("Login succeeded but token was not returned.")
        self.token = token
        return payload.get("user", {})

    def bootstrap_admin_register(
        self, name: str, email: str, password: str,
        employee_id: str, department: str, bootstrap_key: str,
    ) -> dict:
        payload = self._call(
            "POST", "/admin/bootstrap-register",
            {"name": name, "email": email, "password": password,
             "employeeId": employee_id, "department": department,
             "bootstrapKey": bootstrap_key},
        )
        token = payload.get("token")
        if not token:
            raise RuntimeError(
                "Admin bootstrap succeeded but token was not returned.")
        self.token = token
        return payload.get("user", {})

    def register_admin_with_invite(
        self, name: str, email: str, password: str,
        employee_id: str, department: str, invite_code: str,
    ) -> dict:
        payload = self._call(
            "POST", "/admin/register",
            {"name": name, "email": email, "password": password,
             "employeeId": employee_id, "department": department,
             "inviteCode": invite_code},
        )
        token = payload.get("token")
        if not token:
            raise RuntimeError(
                "Admin registration succeeded but token was not returned.")
        self.token = token
        return payload.get("user", {})

    def overview(self) -> dict:
        return self._call("GET", "/admin/overview")

    def list_orders(self, status: str = "", query: str = "", limit: int = 150) -> dict:
        params = []
        if status and status != "ALL":
            params.append(f"status={status}")
        if query:
            params.append(f"q={parse.quote(query)}")
        params.append(f"limit={limit}")
        suffix = f"?{'&'.join(params)}" if params else ""
        return self._call("GET", f"/admin/orders{suffix}")

    def update_order_status(self, order_id: str, status: str, note: str) -> dict:
        return self._call(
            "PATCH", f"/admin/orders/{order_id}/status",
            {"status": status, "note": note}
        )

    def list_disputes(self, status: str = "", limit: int = 150) -> dict:
        params = []
        if status and status != "ALL":
            params.append(f"status={status}")
        params.append(f"limit={limit}")
        suffix = f"?{'&'.join(params)}" if params else ""
        return self._call("GET", f"/admin/disputes{suffix}")

    def update_dispute(
        self, dispute_id: str, status: str, resolution_note: str, order_status: str = ""
    ) -> dict:
        payload: dict[str, str] = {"status": status,
                                   "resolutionNote": resolution_note}
        if order_status:
            payload["orderStatus"] = order_status
        return self._call("PATCH", f"/admin/disputes/{dispute_id}", payload)

    def list_users(
        self, role: str = "", seller_type: str = "", query: str = "",
        include_deleted: bool = False, limit: int = 200,
    ) -> dict:
        params = [
            f"limit={limit}", f"includeDeleted={'true' if include_deleted else 'false'}"]
        if role and role != "ALL":
            params.append(f"role={role.lower()}")
        if seller_type and seller_type != "ALL":
            params.append(f"sellerType={seller_type.lower()}")
        if query:
            params.append(f"q={parse.quote(query)}")
        return self._call("GET", f"/admin/users?{'&'.join(params)}")

    def set_user_verified(self, user_id: str, is_verified: bool) -> dict:
        return self._call(
            "PATCH", f"/admin/users/{user_id}/verify", {"isVerified": is_verified}
        )

    def list_admin_members(self) -> dict:
        return self._call("GET", "/admin/team/members")

    def list_admin_invites(self, status: str = "active", limit: int = 150) -> dict:
        status_value = status.strip().lower() if status else "active"
        return self._call(
            "GET", f"/admin/team/invites?status={parse.quote(status_value)}&limit={limit}"
        )

    def create_admin_invite(self, email: str, admin_role: str, expires_hours: int = 168) -> dict:
        return self._call(
            "POST", "/admin/team/invites",
            {"email": email, "adminRole": admin_role,
                "expiresHours": expires_hours},
        )

    def revoke_admin_invite(self, invite_id: str) -> dict:
        return self._call("PATCH", f"/admin/team/invites/{invite_id}/revoke", {})


def format_dt(value: str | None) -> str:
    if not value:
        return "-"
    try:
        dt = datetime.fromisoformat(value.replace("Z", "+00:00"))
        return dt.strftime("%Y-%m-%d %H:%M")
    except Exception:
        return str(value)


# ── Helpers ──────────────────────────────────────────────────────────────────
def _styled_scrolled_frame(parent):
    """Return (outer_frame, inner_canvas, scrollbar) with dark styling."""
    frame = tk.Frame(parent, bg=T.BG2)
    vsb = tk.Scrollbar(frame, orient="vertical", bg=T.BG4,
                       troughcolor=T.BG3, activebackground=T.ACCENT,
                       highlightthickness=0, bd=0, width=8)
    vsb.pack(side="right", fill="y")
    return frame, vsb


def _dark_tree(parent, columns, headings_cfg, height=15):
    """Create a fully dark-styled Treeview with its own scrollbar."""
    wrap = tk.Frame(parent, bg=T.BG2, highlightthickness=1,
                    highlightbackground=T.BORDER)
    vsb = tk.Scrollbar(wrap, orient="vertical", bg=T.BG4,
                       troughcolor=T.BG3, activebackground=T.ACCENT,
                       highlightthickness=0, bd=0, width=8)
    vsb.pack(side="right", fill="y")

    tv = ttk.Treeview(wrap, columns=columns, show="headings",
                      height=height, yscrollcommand=vsb.set)
    vsb.configure(command=tv.yview)
    for key, title, width in headings_cfg:
        tv.heading(key, text=title)
        tv.column(key, width=width, anchor="w", minwidth=40)
    tv.pack(side="left", fill="both", expand=True)
    return wrap, tv


def _section_label(parent, text):
    """A subtle section divider / group header label."""
    lbl = tk.Label(parent, text=f"  {text.upper()}  ",
                   bg=T.BG3, fg=T.ACCENT, font=T.F_SMALL,
                   padx=8, pady=4, anchor="w")
    return lbl


def _card(parent, **kw):
    """A styled card frame."""
    return tk.Frame(parent, bg=T.BG3,
                    highlightthickness=1, highlightbackground=T.BORDER, **kw)


def _label(parent, text="", textvariable=None, muted=False, **kw):
    fg = T.TEXT2 if muted else T.TEXT
    if textvariable:
        return tk.Label(parent, textvariable=textvariable,
                        bg=kw.pop("bg", T.BG3), fg=fg, font=T.F_UI, **kw)
    return tk.Label(parent, text=text, bg=kw.pop("bg", T.BG3),
                    fg=fg, font=T.F_UI, **kw)


def _entry(parent, textvariable, show=None, width=30, **kw):
    e = tk.Entry(parent, textvariable=textvariable,
                 bg=T.BG4, fg=T.TEXT, insertbackground=T.ACCENT,
                 relief="flat", font=T.F_UI, width=width,
                 highlightthickness=1, highlightbackground=T.BORDER,
                 highlightcolor=T.ACCENT, bd=0, **kw)
    if show:
        e.configure(show=show)
    return e


def _combo(parent, textvariable, values, width=18, **kw):
    cb = ttk.Combobox(parent, textvariable=textvariable,
                      values=values, width=width, state="readonly", **kw)
    return cb


def _btn(parent, text, command, accent=False, danger=False, small=False):
    fg = T.BG if accent else (T.BG if danger else T.TEXT)
    bg = T.ACCENT if accent else (T.DANGER if danger else T.BG4)
    abg = "#00a0d0" if accent else ("#cc2050" if danger else T.BORDER)
    font = T.F_SMALL if small else T.F_BOLD

    b = tk.Button(parent, text=text, command=command,
                  bg=bg, fg=fg, activebackground=abg, activeforeground=fg,
                  font=font, relief="flat", cursor="hand2",
                  padx=14 if not small else 8,
                  pady=5 if not small else 3,
                  bd=0)
    return b


def _listbox(parent, height=12):
    lb = tk.Listbox(parent, bg=T.BG4, fg=T.TEXT,
                    selectbackground=T.SEL_BG, selectforeground=T.SEL_FG,
                    font=T.F_MONO, relief="flat", bd=0,
                    highlightthickness=0, activestyle="none",
                    height=height)
    return lb


# ── Main application ─────────────────────────────────────────────────────────
class AdminSystemApp(tk.Tk):
    ORDER_STATUS_OPTIONS = [
        "PENDING", "PAYMENT_HELD", "CONFIRMED", "PROCESSING",
        "SHIPPED", "OUT_FOR_DELIVERY", "DELIVERED", "HANDOVER_VERIFIED",
        "COMPLETED", "DISPUTED", "CANCELLED", "REFUNDED",
    ]
    DISPUTE_STATUS_OPTIONS = ["OPEN", "IN_REVIEW", "RESOLVED", "CLOSED"]
    USER_ROLE_OPTIONS = ["ALL", "buyer", "seller", "admin"]
    SELLER_TYPE_OPTIONS = ["ALL", "business", "reseller"]
    ADMIN_ROLE_OPTIONS = ["OWNER", "OPERATIONS",
                          "COMPLIANCE", "SUPPORT", "FINANCE", "VIEWER"]
    INVITE_STATUS_OPTIONS = ["active", "used", "expired", "revoked", "all"]

    def __init__(self) -> None:
        super().__init__()
        self.title("TrustNest Admin System")
        self.geometry("1280x780")
        self.minsize(1100, 680)
        self.configure(bg=T.BG)
        self._active_theme = "unknown"

        self.api = ApiClient()
        self.current_user: dict | None = None
        self.orders_by_id:         dict[str, dict] = {}
        self.disputes_by_id:       dict[str, dict] = {}
        self.users_by_id:          dict[str, dict] = {}
        self.admin_members_by_id:  dict[str, dict] = {}
        self.invites_by_id:        dict[str, dict] = {}
        self.register_window:      tk.Toplevel | None = None

        self._setup_styles()

        # ── Animated RGB border canvas (sits behind everything) ─────────────
        self._border_hue = 0.0
        self._border_canvas = tk.Canvas(
            self, highlightthickness=0, bd=0, bg=T.BG)
        self._border_canvas.place(x=0, y=0, relwidth=1, relheight=1)
        self._border_rect = self._border_canvas.create_rectangle(
            2, 2, 1276, 776, outline="#ff0000", width=3, fill=""
        )
        self._border_canvas.bind("<Configure>", self._on_border_resize)
        self._animate_border()

        # ── Content sits above the border canvas ────────────────────────────
        self.outer = tk.Frame(self, bg=T.BG)
        self.outer.place(x=5, y=5, relwidth=1, relheight=1,
                         width=-10, height=-10)

        # Status bar at the very bottom
        self.status_var = tk.StringVar(
            value=f"●  Ready  |  theme: {self._active_theme}"
        )
        status_bar = tk.Frame(self.outer, bg=T.BG2,
                              highlightthickness=1, highlightbackground=T.BORDER)
        status_bar.pack(side="bottom", fill="x")
        tk.Label(status_bar, textvariable=self.status_var,
                 bg=T.BG2, fg=T.ACCENT, font=T.F_MONO,
                 padx=12, pady=5, anchor="w").pack(side="left")

        self.container = tk.Frame(self.outer, bg=T.BG)
        self.container.pack(fill="both", expand=True)

        self._build_login()

    # ── ttk Style setup ─────────────────────────────────────────────────────
    def _setup_styles(self) -> None:
        style = ttk.Style(self)
        available = tuple(style.theme_names())
        preferred = ("clam", "alt", "default", "classic",
                     "xpnative", "winnative", "vista")
        selected = next((name for name in preferred if name in available),
                        style.theme_use())
        try:
            style.theme_use(selected)
        except Exception:
            pass
        self._active_theme = style.theme_use()

        # Global ttk baseline to avoid native light defaults on some Windows setups.
        style.configure(".", background=T.BG2, foreground=T.TEXT, font=T.F_UI)
        style.configure("TFrame", background=T.BG2)
        style.configure("TLabel", background=T.BG2, foreground=T.TEXT, font=T.F_UI)
        style.configure("TLabelframe", background=T.BG2, borderwidth=1,
                        relief="solid", bordercolor=T.BORDER)
        style.configure("TLabelframe.Label", background=T.BG2,
                        foreground=T.TEXT2, font=T.F_SMALL)

        # Notebook
        style.configure("TNotebook",
                        background=T.BG2, borderwidth=0, tabmargins=0)
        style.configure("TNotebook.Tab",
                        background=T.BG3, foreground=T.TEXT2,
                        font=T.F_BOLD, padding=(16, 6),
                        borderwidth=0)
        style.map("TNotebook.Tab",
                  background=[("selected", T.BG), ("active", T.BG4)],
                  foreground=[("selected", T.ACCENT), ("active", T.TEXT)])

        # Combobox
        style.configure("TCombobox",
                        fieldbackground=T.BG4, background=T.BG4,
                        foreground=T.TEXT, arrowcolor=T.ACCENT,
                        selectbackground=T.SEL_BG, selectforeground=T.SEL_FG,
                        borderwidth=1, relief="flat")
        style.map("TCombobox",
                  fieldbackground=[("readonly", T.BG4)],
                  selectbackground=[("readonly", T.BG4)],
                  selectforeground=[("readonly", T.TEXT)])
        self.option_add("*TCombobox*Listbox.background", T.BG4)
        self.option_add("*TCombobox*Listbox.foreground", T.TEXT)
        self.option_add("*TCombobox*Listbox.selectBackground", T.SEL_BG)
        self.option_add("*TCombobox*Listbox.selectForeground", T.SEL_FG)
        self.option_add("*TCombobox*Listbox.font", T.F_UI)

        # Treeview
        style.configure("Treeview",
                        background=T.BG4, foreground=T.TEXT,
                        fieldbackground=T.BG4,
                        rowheight=24, borderwidth=0, font=T.F_MONO)
        style.configure("Treeview.Heading",
                        background=T.HDR_BG, foreground=T.HDR_FG,
                        font=T.F_BOLD, relief="flat", borderwidth=0,
                        padding=(6, 5))
        style.map("Treeview",
                  background=[("selected", T.SEL_BG)],
                  foreground=[("selected", T.SEL_FG)])
        style.map("Treeview.Heading",
                  background=[("active", T.BG3)])

        # Checkbutton
        style.configure("TCheckbutton",
                        background=T.BG2, foreground=T.TEXT,
                        font=T.F_UI, focuscolor="")
        style.map("TCheckbutton",
                  background=[("active", T.BG2)],
                  foreground=[("active", T.ACCENT)])

        # Scrollbar
        style.configure("Vertical.TScrollbar",
                        background=T.BG4, troughcolor=T.BG3,
                        arrowcolor=T.TEXT2, borderwidth=0)
        style.configure("Horizontal.TScrollbar",
                        background=T.BG4, troughcolor=T.BG3,
                        arrowcolor=T.TEXT2, borderwidth=0)

    # ── RGB border animation ────────────────────────────────────────────────
    def _on_border_resize(self, event) -> None:
        w, h = event.width, event.height
        self._border_canvas.coords(self._border_rect, 2, 2, w - 2, h - 2)

    def _animate_border(self) -> None:
        self._border_hue = (self._border_hue + 0.0025) % 1.0
        r, g, b = colorsys.hsv_to_rgb(self._border_hue, 1.0, 1.0)
        hex_col = f"#{int(r*255):02x}{int(g*255):02x}{int(b*255):02x}"
        self._border_canvas.itemconfigure(self._border_rect, outline=hex_col)
        self.after(16, self._animate_border)

    # ── Utils ───────────────────────────────────────────────────────────────
    def _set_status(self, text: str) -> None:
        self.status_var.set(f"●  {text}  |  theme: {self._active_theme}")

    def _clear_container(self) -> None:
        for widget in self.container.winfo_children():
            widget.destroy()

    # ── LOGIN SCREEN ────────────────────────────────────────────────────────
    def _build_login(self) -> None:
        self._clear_container()

        # Full-screen dark bg
        bg = tk.Frame(self.container, bg=T.BG)
        bg.pack(fill="both", expand=True)

        # Centered login card
        card = _card(bg, padx=0, pady=0)
        card.place(relx=0.5, rely=0.5, anchor="center", width=500)

        # Header strip
        header = tk.Frame(card, bg=T.ACCENT2, padx=28, pady=18)
        header.pack(fill="x")

        # Lock icon (ASCII art substitute)
        tk.Label(header, text="🔐", bg=T.ACCENT2, fg=T.TEXT,
                 font=("Segoe UI", 28)).pack(anchor="w")
        tk.Label(header, text="TrustNest Admin System",
                 bg=T.ACCENT2, fg="white", font=T.F_TITLE).pack(anchor="w")
        tk.Label(header,
                 text="Secure administration portal",
                 bg=T.ACCENT2, fg="#a0c8f0", font=T.F_UI).pack(anchor="w", pady=(2, 0))

        body = tk.Frame(card, bg=T.BG3, padx=28, pady=24)
        body.pack(fill="x")

        self.base_url_var = tk.StringVar(value=self.api.base_url)
        self.email_var = tk.StringVar()
        self.password_var = tk.StringVar()

        fields = [
            ("API Endpoint", self.base_url_var, False),
            ("Admin Email",  self.email_var,    False),
            ("Password",     self.password_var, True),
        ]
        for i, (label, var, hidden) in enumerate(fields):
            tk.Label(body, text=label, bg=T.BG3,
                     fg=T.TEXT2, font=T.F_SMALL,
                     anchor="w").grid(row=i*2, column=0, sticky="ew",
                                      pady=(0 if i > 0 else 0, 2))
            e = _entry(body, var, show="●" if hidden else None, width=44)
            e.grid(row=i*2+1, column=0, sticky="ew", pady=(0, 12))
        body.columnconfigure(0, weight=1)

        # Buttons
        btn_frame = tk.Frame(card, bg=T.BG3, padx=28, pady=4)
        btn_frame.pack(fill="x")
        _btn(btn_frame, "  Sign In  ", self._login,
             accent=True).pack(fill="x", pady=(0, 10))
        _btn(btn_frame, "  Register Admin  ",
             self._open_admin_registration_window).pack(fill="x")

        footer = tk.Frame(card, bg=T.BG2, padx=28, pady=10)
        footer.pack(fill="x")
        tk.Label(footer,
                 text="Use Bootstrap (first owner) or Invite Code (employee onboarding).",
                 bg=T.BG2, fg=T.TEXT3, font=T.F_SMALL,
                 wraplength=440, justify="left").pack(anchor="w")

    def _login(self) -> None:
        email = self.email_var.get().strip()
        password = self.password_var.get()
        if not email or not password:
            messagebox.showwarning(
                "Missing Fields", "Please enter admin email and password.")
            return

        self.api.set_base_url(self.base_url_var.get().strip()
                              or "http://localhost:4000/api")
        try:
            user = self.api.login(email=email, password=password)
        except Exception as exc:
            messagebox.showerror("Login Failed", str(exc))
            self._set_status("Login failed")
            return

        role = str(user.get("role", "")).lower()
        if role != "admin":
            self.api.token = None
            messagebox.showerror(
                "Access Denied", "This account is not an admin account.")
            return

        self.current_user = user
        admin_role = str(user.get("admin_role") or "OWNER").upper()
        self._set_status(
            f"Signed in as {user.get('name', user.get('email', 'admin'))} ({admin_role})")
        self._build_main_ui()

    # ── ADMIN REGISTRATION WINDOW ───────────────────────────────────────────
    def _close_admin_registration_window(self) -> None:
        if self.register_window is not None:
            try:
                self.register_window.destroy()
            except Exception:
                pass
        self.register_window = None

    def _open_admin_registration_window(self) -> None:
        if self.register_window is not None and self.register_window.winfo_exists():
            self.register_window.lift()
            self.register_window.focus_force()
            return

        window = tk.Toplevel(self)
        self.register_window = window
        window.title("Admin Registration — TrustNest")
        window.geometry("820x620")
        window.minsize(760, 560)
        window.configure(bg=T.BG)
        window.transient(self)
        window.protocol("WM_DELETE_WINDOW",
                        self._close_admin_registration_window)

        root = tk.Frame(window, bg=T.BG, padx=18, pady=18)
        root.pack(fill="both", expand=True)

        # Header
        hdr = tk.Frame(root, bg=T.ACCENT2, padx=18, pady=14)
        hdr.pack(fill="x", pady=(0, 16))
        tk.Label(hdr, text="Admin Registration",
                 bg=T.ACCENT2, fg="white", font=T.F_HEAD).pack(anchor="w")
        tk.Label(hdr,
                 text="Bootstrap once for first admin owner. Employees register with invite codes.",
                 bg=T.ACCENT2, fg="#a0c8f0", font=T.F_UI).pack(anchor="w")

        self.admin_reg_base_url_var = tk.StringVar(
            value=(self.base_url_var.get().strip()
                   if hasattr(self, "base_url_var") else self.api.base_url)
        )
        url_row = tk.Frame(root, bg=T.BG)
        url_row.pack(fill="x", pady=(0, 12))
        tk.Label(url_row, text="API Base URL", bg=T.BG,
                 fg=T.TEXT2, font=T.F_UI).pack(side="left")
        _entry(url_row, self.admin_reg_base_url_var, width=58).pack(
            side="left", padx=(8, 0), fill="x", expand=True)

        nb = ttk.Notebook(root)
        nb.pack(fill="both", expand=True)

        bootstrap_tab = tk.Frame(nb, bg=T.BG2, padx=14, pady=14)
        invite_tab = tk.Frame(nb, bg=T.BG2, padx=14, pady=14)
        nb.add(bootstrap_tab, text="  Bootstrap First Admin  ")
        nb.add(invite_tab,    text="  Register with Invite   ")

        # Bootstrap tab
        self.bootstrap_name_var = tk.StringVar()
        self.bootstrap_email_var = tk.StringVar()
        self.bootstrap_password_var = tk.StringVar()
        self.bootstrap_confirm_password_var = tk.StringVar()
        self.bootstrap_employee_id_var = tk.StringVar()
        self.bootstrap_department_var = tk.StringVar()
        self.bootstrap_key_var = tk.StringVar()

        tk.Label(bootstrap_tab,
                 text="For first-time setup only. Requires ADMIN_BOOTSTRAP_KEY from backend .env",
                 bg=T.BG2, fg=T.WARNING, font=T.F_SMALL
                 ).grid(row=0, column=0, columnspan=2, sticky="w", pady=(0, 12))

        bfields = [
            ("Full Name",        self.bootstrap_name_var,             False),
            ("Company Email",    self.bootstrap_email_var,            False),
            ("Password",         self.bootstrap_password_var,         True),
            ("Confirm Password", self.bootstrap_confirm_password_var, True),
            ("Employee ID",      self.bootstrap_employee_id_var,      False),
            ("Department",       self.bootstrap_department_var,       False),
            ("Bootstrap Key",    self.bootstrap_key_var,              True),
        ]
        for i, (lbl, var, hidden) in enumerate(bfields):
            tk.Label(bootstrap_tab, text=lbl, bg=T.BG2,
                     fg=T.TEXT2, font=T.F_UI
                     ).grid(row=i+1, column=0, sticky="w", pady=5, padx=(0, 12))
            _entry(bootstrap_tab, var, show="●" if hidden else None, width=40
                   ).grid(row=i+1, column=1, sticky="ew", pady=5)
        bootstrap_tab.columnconfigure(1, weight=1)

        _btn(bootstrap_tab, "  Create Bootstrap Admin  ",
             self._submit_bootstrap_registration, accent=True
             ).grid(row=len(bfields)+1, column=0, columnspan=2, sticky="ew", pady=(16, 0))

        # Invite tab
        self.invite_name_var = tk.StringVar()
        self.invite_email_var = tk.StringVar()
        self.invite_password_var = tk.StringVar()
        self.invite_confirm_password_var = tk.StringVar()
        self.invite_employee_id_var = tk.StringVar()
        self.invite_department_var = tk.StringVar()
        self.invite_code_var = tk.StringVar()

        ifields = [
            ("Full Name",        self.invite_name_var,             False),
            ("Company Email",    self.invite_email_var,            False),
            ("Password",         self.invite_password_var,         True),
            ("Confirm Password", self.invite_confirm_password_var, True),
            ("Employee ID",      self.invite_employee_id_var,      False),
            ("Department",       self.invite_department_var,       False),
            ("Invite Code",      self.invite_code_var,             False),
        ]
        for i, (lbl, var, hidden) in enumerate(ifields):
            tk.Label(invite_tab, text=lbl, bg=T.BG2,
                     fg=T.TEXT2, font=T.F_UI
                     ).grid(row=i, column=0, sticky="w", pady=5, padx=(0, 12))
            _entry(invite_tab, var, show="●" if hidden else None, width=40
                   ).grid(row=i, column=1, sticky="ew", pady=5)
        invite_tab.columnconfigure(1, weight=1)

        _btn(invite_tab, "  Register with Invite  ",
             self._submit_invite_registration, accent=True
             ).grid(row=len(ifields), column=0, columnspan=2, sticky="ew", pady=(16, 0))

    @staticmethod
    def _validate_admin_passwords(pw: str, confirm: str) -> str:
        if len(pw) < 8:
            return "Password must be at least 8 characters."
        if pw != confirm:
            return "Passwords do not match."
        return ""

    def _submit_bootstrap_registration(self) -> None:
        name = self.bootstrap_name_var.get().strip()
        email = self.bootstrap_email_var.get().strip()
        password = self.bootstrap_password_var.get()
        confirm_password = self.bootstrap_confirm_password_var.get()
        employee_id = self.bootstrap_employee_id_var.get().strip()
        department = self.bootstrap_department_var.get().strip()
        bootstrap_key = self.bootstrap_key_var.get().strip()

        if not name or not email or not password or not bootstrap_key:
            messagebox.showwarning(
                "Missing Fields", "Please complete required bootstrap fields.")
            return
        err = self._validate_admin_passwords(password, confirm_password)
        if err:
            messagebox.showwarning("Invalid Password", err)
            return

        self.api.set_base_url(
            self.admin_reg_base_url_var.get().strip() or "http://localhost:4000/api"
        )
        try:
            user = self.api.bootstrap_admin_register(
                name=name, email=email, password=password,
                employee_id=employee_id, department=department, bootstrap_key=bootstrap_key,
            )
        except Exception as exc:
            messagebox.showerror("Bootstrap Failed", str(exc))
            self._set_status("Bootstrap admin registration failed")
            return

        self.current_user = user
        self._close_admin_registration_window()
        admin_role = str(user.get("admin_role") or "OWNER").upper()
        self._set_status(
            f"Bootstrap admin created: {user.get('email')} ({admin_role})")
        self._build_main_ui()

    def _submit_invite_registration(self) -> None:
        name = self.invite_name_var.get().strip()
        email = self.invite_email_var.get().strip()
        password = self.invite_password_var.get()
        confirm_password = self.invite_confirm_password_var.get()
        employee_id = self.invite_employee_id_var.get().strip()
        department = self.invite_department_var.get().strip()
        invite_code = self.invite_code_var.get().strip()

        if not name or not email or not password or not invite_code:
            messagebox.showwarning(
                "Missing Fields", "Please complete required invite registration fields.")
            return
        err = self._validate_admin_passwords(password, confirm_password)
        if err:
            messagebox.showwarning("Invalid Password", err)
            return

        self.api.set_base_url(
            self.admin_reg_base_url_var.get().strip() or "http://localhost:4000/api"
        )
        try:
            user = self.api.register_admin_with_invite(
                name=name, email=email, password=password,
                employee_id=employee_id, department=department, invite_code=invite_code,
            )
        except Exception as exc:
            messagebox.showerror("Registration Failed", str(exc))
            self._set_status("Admin invite registration failed")
            return

        self.current_user = user
        self._close_admin_registration_window()
        admin_role = str(user.get("admin_role") or "OWNER").upper()
        self._set_status(
            f"Admin registered: {user.get('email')} ({admin_role})")
        self._build_main_ui()

    def _logout(self) -> None:
        self.api.token = None
        self.current_user = None
        self.orders_by_id.clear()
        self.disputes_by_id.clear()
        self.users_by_id.clear()
        self.admin_members_by_id.clear()
        self.invites_by_id.clear()
        self._close_admin_registration_window()
        self._build_login()
        self._set_status("Signed out")

    # ── MAIN UI ─────────────────────────────────────────────────────────────
    def _build_main_ui(self) -> None:
        self._clear_container()
        self.main_frame = tk.Frame(self.container, bg=T.BG)
        self.main_frame.pack(fill="both", expand=True)

        # Top header bar
        topbar = tk.Frame(self.main_frame, bg=T.BG2,
                          highlightthickness=1, highlightbackground=T.BORDER)
        topbar.pack(fill="x", pady=(0, 2))

        tk.Label(topbar, text="🛡", bg=T.BG2, fg=T.ACCENT,
                 font=("Segoe UI", 14)).pack(side="left", padx=(14, 6), pady=8)
        tk.Label(topbar, text="TrustNest  ", bg=T.BG2,
                 fg=T.ACCENT, font=T.F_HEAD).pack(side="left", pady=8)
        tk.Label(topbar, text="Admin Control Center", bg=T.BG2,
                 fg=T.TEXT2, font=T.F_UI).pack(side="left", pady=8)

        btn_row = tk.Frame(topbar, bg=T.BG2)
        btn_row.pack(side="right", padx=12, pady=6)
        _btn(btn_row, "⟳  Refresh All", self._refresh_all, accent=True, small=True
             ).pack(side="left", padx=(0, 8))
        _btn(btn_row, "Sign Out", self._logout,
             danger=True, small=True).pack(side="left")

        # Notebook
        self.notebook = ttk.Notebook(self.main_frame)
        self.notebook.pack(fill="both", expand=True, padx=4, pady=4)

        self._build_dashboard_tab()
        self._build_orders_tab()
        self._build_disputes_tab()
        self._build_users_tab()
        self._build_admin_team_tab()
        self._refresh_all()

    # ── DASHBOARD TAB ───────────────────────────────────────────────────────
    def _build_dashboard_tab(self) -> None:
        tab = tk.Frame(self.notebook, bg=T.BG2)
        self.notebook.add(tab, text="  Dashboard  ")
        self.dashboard_tab = tab

        self.metric_vars = {
            "buyers":                 tk.StringVar(value="—"),
            "businessSellers":        tk.StringVar(value="—"),
            "resellers":              tk.StringVar(value="—"),
            "admins":                 tk.StringVar(value="—"),
            "totalOrders":            tk.StringVar(value="—"),
            "activeOrders":           tk.StringVar(value="—"),
            "openDisputes":           tk.StringVar(value="—"),
            "pendingAccountDeletions": tk.StringVar(value="—"),
        }

        metric_defs = [
            ("👤 Buyers",               "buyers",                 T.ACCENT),
            ("🏢 Business Sellers",      "businessSellers",        T.ACCENT),
            ("🔁 Resellers",             "resellers",              T.ACCENT),
            ("🛡 Admins",               "admins",                 T.SUCCESS),
            ("📦 Total Orders",          "totalOrders",            T.ACCENT2),
            ("⚡ Active Orders",         "activeOrders",           T.WARNING),
            ("⚠ Open Disputes",         "openDisputes",           T.DANGER),
            ("🗑 Pending Deletions",     "pendingAccountDeletions", T.TEXT2),
        ]

        # Metrics grid
        metrics_outer = tk.Frame(tab, bg=T.BG2, padx=14, pady=14)
        metrics_outer.pack(fill="x")
        _section_label(metrics_outer, "Platform Metrics").pack(
            fill="x", pady=(0, 10))

        grid = tk.Frame(metrics_outer, bg=T.BG2)
        grid.pack(fill="x")

        for i, (label, key, color) in enumerate(metric_defs):
            row = i // 4
            col = i % 4

            card = tk.Frame(grid, bg=T.BG3,
                            highlightthickness=1, highlightbackground=T.BORDER,
                            padx=14, pady=12)
            card.grid(row=row, column=col, sticky="nsew", padx=5, pady=5)

            tk.Label(card, text=label, bg=T.BG3, fg=T.TEXT2,
                     font=T.F_SMALL).pack(anchor="w")
            tk.Label(card, textvariable=self.metric_vars[key],
                     bg=T.BG3, fg=color, font=T.F_METRIC).pack(anchor="w")
            grid.columnconfigure(col, weight=1)

        # Recent lists
        lists_outer = tk.Frame(tab, bg=T.BG2, padx=14, pady=4)
        lists_outer.pack(fill="both", expand=True)

        for side, title, attr in [
            ("left",  "Recent Orders",   "recent_orders_list"),
            ("right", "Recent Disputes", "recent_disputes_list"),
        ]:
            box = tk.Frame(lists_outer, bg=T.BG2)
            box.pack(side=side, fill="both", expand=True,
                     padx=(0 if side == "left" else 8,
                           0 if side == "right" else 8),
                     pady=6)
            _section_label(box, title).pack(fill="x", pady=(0, 6))

            list_card = _card(box)
            list_card.pack(fill="both", expand=True)

            vsb = tk.Scrollbar(list_card, orient="vertical",
                               bg=T.BG4, troughcolor=T.BG3,
                               activebackground=T.ACCENT,
                               highlightthickness=0, bd=0, width=8)
            vsb.pack(side="right", fill="y")
            lb = _listbox(list_card, height=12)
            lb.configure(yscrollcommand=vsb.set)
            vsb.configure(command=lb.yview)
            lb.pack(side="left", fill="both", expand=True, padx=2, pady=2)
            setattr(self, attr, lb)

    # ── ORDERS TAB ─────────────────────────────────────────────────────────
    def _build_orders_tab(self) -> None:
        tab = tk.Frame(self.notebook, bg=T.BG2, padx=10, pady=10)
        self.notebook.add(tab, text="  Orders  ")
        self.orders_tab = tab

        # Controls bar
        ctrl = tk.Frame(tab, bg=T.BG2)
        ctrl.pack(fill="x", pady=(0, 10))

        self.orders_filter_status = tk.StringVar(value="ALL")
        self.orders_filter_query = tk.StringVar(value="")

        tk.Label(ctrl, text="Status", bg=T.BG2,
                 fg=T.TEXT2, font=T.F_UI).pack(side="left")
        _combo(ctrl, self.orders_filter_status,
               ["ALL"] + self.ORDER_STATUS_OPTIONS, width=20
               ).pack(side="left", padx=(6, 14))
        tk.Label(ctrl, text="Search", bg=T.BG2,
                 fg=T.TEXT2, font=T.F_UI).pack(side="left")
        _entry(ctrl, self.orders_filter_query,
               width=28).pack(side="left", padx=6)
        _btn(ctrl, "⟳ Refresh", self.refresh_orders,
             small=True).pack(side="left", padx=(8, 0))

        # Tree
        tree_wrap, self.orders_tree = _dark_tree(tab,
                                                 columns=(
                                                     "id", "status", "buyer", "total", "items", "sellers", "created"),
                                                 headings_cfg=[
                                                     ("id",      "Order ID", 180),
                                                     ("status",  "Status",   140),
                                                     ("buyer",   "Buyer",    190),
                                                     ("total",   "Total",    100),
                                                     ("items",   "Items",     70),
                                                     ("sellers", "Sellers",   80),
                                                     ("created", "Created",  150),
                                                 ], height=16)
        tree_wrap.pack(fill="both", expand=True)
        self.orders_tree.bind("<<TreeviewSelect>>", self._on_select_order)

        # Action panel
        action = _card(tab)
        action.pack(fill="x", pady=(10, 0))

        inner = tk.Frame(action, bg=T.BG3, padx=14, pady=10)
        inner.pack(fill="x")
        _section_label(inner, "Update Selected Order").pack(
            fill="x", pady=(0, 8))

        self.selected_order_var = tk.StringVar(value="No order selected")
        self.order_update_status = tk.StringVar(value="PROCESSING")
        self.order_update_note = tk.StringVar()

        tk.Label(inner, textvariable=self.selected_order_var,
                 bg=T.BG3, fg=T.ACCENT, font=T.F_MONO).pack(anchor="w", pady=(0, 8))

        row = tk.Frame(inner, bg=T.BG3)
        row.pack(fill="x")
        tk.Label(row, text="Next Status", bg=T.BG3,
                 fg=T.TEXT2, font=T.F_UI).pack(side="left")
        _combo(row, self.order_update_status, self.ORDER_STATUS_OPTIONS, width=22
               ).pack(side="left", padx=(6, 16))
        tk.Label(row, text="Note", bg=T.BG3, fg=T.TEXT2,
                 font=T.F_UI).pack(side="left")
        _entry(row, self.order_update_note, width=50).pack(
            side="left", padx=6, fill="x", expand=True)
        _btn(row, "Apply", self.update_selected_order, accent=True, small=True
             ).pack(side="left", padx=(8, 0))

    # ── DISPUTES TAB ────────────────────────────────────────────────────────
    def _build_disputes_tab(self) -> None:
        tab = tk.Frame(self.notebook, bg=T.BG2, padx=10, pady=10)
        self.notebook.add(tab, text="  Disputes  ")
        self.disputes_tab = tab

        ctrl = tk.Frame(tab, bg=T.BG2)
        ctrl.pack(fill="x", pady=(0, 10))
        self.disputes_filter_status = tk.StringVar(value="ALL")
        tk.Label(ctrl, text="Status", bg=T.BG2,
                 fg=T.TEXT2, font=T.F_UI).pack(side="left")
        _combo(ctrl, self.disputes_filter_status,
               ["ALL"] + self.DISPUTE_STATUS_OPTIONS, width=20
               ).pack(side="left", padx=(6, 12))
        _btn(ctrl, "⟳ Refresh", self.refresh_disputes,
             small=True).pack(side="left", padx=(8, 0))

        tree_wrap, self.disputes_tree = _dark_tree(tab,
                                                   columns=(
                                                       "id", "order", "status", "buyer", "sellers", "created"),
                                                   headings_cfg=[
                                                       ("id",      "Dispute ID", 170),
                                                       ("order",
                                                        "Order ID",   170),
                                                       ("status",
                                                        "Status",     120),
                                                       ("buyer",
                                                        "Buyer",      170),
                                                       ("sellers",
                                                        "Sellers",    250),
                                                       ("created",
                                                        "Created",    150),
                                                   ], height=16)
        tree_wrap.pack(fill="both", expand=True)
        self.disputes_tree.bind("<<TreeviewSelect>>", self._on_select_dispute)

        action = _card(tab)
        action.pack(fill="x", pady=(10, 0))
        inner = tk.Frame(action, bg=T.BG3, padx=14, pady=10)
        inner.pack(fill="x")
        _section_label(inner, "Resolve Selected Dispute").pack(
            fill="x", pady=(0, 8))

        self.selected_dispute_var = tk.StringVar(value="No dispute selected")
        self.dispute_update_status = tk.StringVar(value="IN_REVIEW")
        self.dispute_update_order_status = tk.StringVar(value="")
        self.dispute_update_note = tk.StringVar()

        tk.Label(inner, textvariable=self.selected_dispute_var,
                 bg=T.BG3, fg=T.ACCENT, font=T.F_MONO).pack(anchor="w", pady=(0, 8))

        row = tk.Frame(inner, bg=T.BG3)
        row.pack(fill="x")
        tk.Label(row, text="Dispute Status", bg=T.BG3,
                 fg=T.TEXT2, font=T.F_UI).pack(side="left")
        _combo(row, self.dispute_update_status, self.DISPUTE_STATUS_OPTIONS, width=18
               ).pack(side="left", padx=(6, 16))
        tk.Label(row, text="Order Status", bg=T.BG3,
                 fg=T.TEXT2, font=T.F_UI).pack(side="left")
        _combo(row, self.dispute_update_order_status,
               [""] + self.ORDER_STATUS_OPTIONS, width=20
               ).pack(side="left", padx=(6, 16))
        tk.Label(row, text="Resolution Note", bg=T.BG3,
                 fg=T.TEXT2, font=T.F_UI).pack(side="left")
        _entry(row, self.dispute_update_note, width=38).pack(
            side="left", padx=6, fill="x", expand=True)
        _btn(row, "Apply", self.update_selected_dispute, accent=True, small=True
             ).pack(side="left", padx=(8, 0))

    # ── USERS TAB ───────────────────────────────────────────────────────────
    def _build_users_tab(self) -> None:
        tab = tk.Frame(self.notebook, bg=T.BG2, padx=10, pady=10)
        self.notebook.add(tab, text="  Users  ")
        self.users_tab = tab

        ctrl = tk.Frame(tab, bg=T.BG2)
        ctrl.pack(fill="x", pady=(0, 10))

        self.users_filter_role = tk.StringVar(value="ALL")
        self.users_filter_seller_type = tk.StringVar(value="ALL")
        self.users_filter_query = tk.StringVar(value="")
        self.users_include_deleted = tk.BooleanVar(value=False)

        tk.Label(ctrl, text="Role", bg=T.BG2, fg=T.TEXT2,
                 font=T.F_UI).pack(side="left")
        _combo(ctrl, self.users_filter_role, self.USER_ROLE_OPTIONS, width=12
               ).pack(side="left", padx=(6, 12))
        tk.Label(ctrl, text="Seller Type", bg=T.BG2,
                 fg=T.TEXT2, font=T.F_UI).pack(side="left")
        _combo(ctrl, self.users_filter_seller_type, self.SELLER_TYPE_OPTIONS, width=12
               ).pack(side="left", padx=(6, 12))
        tk.Label(ctrl, text="Search", bg=T.BG2,
                 fg=T.TEXT2, font=T.F_UI).pack(side="left")
        _entry(ctrl, self.users_filter_query,
               width=24).pack(side="left", padx=6)
        ttk.Checkbutton(ctrl, text="Include deleted",
                        variable=self.users_include_deleted).pack(side="left", padx=(10, 0))
        _btn(ctrl, "⟳ Refresh", self.refresh_users,
             small=True).pack(side="left", padx=(10, 0))

        tree_wrap, self.users_tree = _dark_tree(tab,
                                                columns=("id", "name", "email", "role", "seller_type",
                                                         "verified", "deletion", "created"),
                                                headings_cfg=[
                                                    ("id",
                                                     "User ID",     160),
                                                    ("name",
                                                     "Name",        160),
                                                    ("email",
                                                     "Email",       210),
                                                    ("role",
                                                     "Role",         90),
                                                    ("seller_type",
                                                     "Seller Type",  90),
                                                    ("verified",
                                                     "Verified",     80),
                                                    ("deletion",
                                                     "Deletion",    210),
                                                    ("created",
                                                     "Created",     140),
                                                ], height=16)
        tree_wrap.pack(fill="both", expand=True)
        self.users_tree.bind("<<TreeviewSelect>>", self._on_select_user)

        action = _card(tab)
        action.pack(fill="x", pady=(10, 0))
        inner = tk.Frame(action, bg=T.BG3, padx=14, pady=10)
        inner.pack(fill="x")

        self.selected_user_var = tk.StringVar(value="No user selected")
        tk.Label(inner, textvariable=self.selected_user_var,
                 bg=T.BG3, fg=T.ACCENT, font=T.F_MONO).pack(side="left", fill="x", expand=True)
        _btn(inner, "Set Unverified",
             lambda: self._set_selected_user_verified(False),
             danger=True, small=True).pack(side="right", padx=(8, 0))
        _btn(inner, "Set Verified",
             lambda: self._set_selected_user_verified(True),
             accent=True, small=True).pack(side="right", padx=(8, 0))

    # ── ADMIN TEAM TAB ──────────────────────────────────────────────────────
    def _build_admin_team_tab(self) -> None:
        tab = tk.Frame(self.notebook, bg=T.BG2, padx=10, pady=10)
        self.notebook.add(tab, text="  Admin Team  ")
        self.admin_team_tab = tab

        role_value = str(self.current_user.get("admin_role") or "OWNER").upper() \
            if self.current_user else "OWNER"
        self.current_admin_role_var = tk.StringVar(
            value=f"Signed-in role: {role_value}")
        tk.Label(tab, textvariable=self.current_admin_role_var,
                 bg=T.BG2, fg=T.SUCCESS, font=T.F_BOLD).pack(anchor="w", pady=(0, 10))

        split = tk.Frame(tab, bg=T.BG2)
        split.pack(fill="both", expand=True)

        # ─ Members ─
        members_box = tk.Frame(split, bg=T.BG2)
        members_box.pack(side="left", fill="both", expand=True, padx=(0, 8))
        _section_label(members_box, "Admin Members").pack(
            fill="x", pady=(0, 6))

        tree_wrap, self.admin_members_tree = _dark_tree(members_box,
                                                        columns=(
                                                            "id", "name", "email", "role", "emp_id", "dept", "joined"),
                                                        headings_cfg=[
                                                            ("id",
                                                             "Admin ID",  130),
                                                            ("name",
                                                             "Name",      140),
                                                            ("email",
                                                             "Email",     170),
                                                            ("role",
                                                             "Role",      100),
                                                            ("emp_id",
                                                             "Emp ID",     90),
                                                            ("dept",
                                                             "Dept",      100),
                                                            ("joined",
                                                             "Joined",    120),
                                                        ], height=14)
        tree_wrap.pack(fill="both", expand=True)

        _btn(members_box, "⟳ Refresh Members",
             self.refresh_admin_members, small=True).pack(anchor="w", pady=(8, 0))

        # ─ Invites ─
        invites_box = tk.Frame(split, bg=T.BG2)
        invites_box.pack(side="left", fill="both", expand=True, padx=(8, 0))
        _section_label(invites_box, "Admin Invites").pack(
            fill="x", pady=(0, 6))

        inv_ctrl = tk.Frame(invites_box, bg=T.BG2)
        inv_ctrl.pack(fill="x", pady=(0, 6))
        self.invite_status_filter_var = tk.StringVar(value="active")
        tk.Label(inv_ctrl, text="Filter:", bg=T.BG2,
                 fg=T.TEXT2, font=T.F_UI).pack(side="left")
        _combo(inv_ctrl, self.invite_status_filter_var,
               self.INVITE_STATUS_OPTIONS, width=12
               ).pack(side="left", padx=(6, 10))
        _btn(inv_ctrl, "⟳ Refresh Invites", self.refresh_admin_invites, small=True
             ).pack(side="left")

        tree_wrap2, self.admin_invites_tree = _dark_tree(invites_box,
                                                         columns=(
                                                             "id", "email", "role", "status", "expires", "created"),
                                                         headings_cfg=[
                                                             ("id",
                                                              "Invite ID", 130),
                                                             ("email",
                                                              "Email",     180),
                                                             ("role",
                                                              "Role",      100),
                                                             ("status",
                                                              "Status",     90),
                                                             ("expires",
                                                              "Expires",   130),
                                                             ("created",
                                                              "Created",   130),
                                                         ], height=9)
        tree_wrap2.pack(fill="both", expand=True)
        self.admin_invites_tree.bind(
            "<<TreeviewSelect>>", self._on_select_invite)

        # Create invite panel
        create_card = _card(invites_box)
        create_card.pack(fill="x", pady=(10, 0))
        ci = tk.Frame(create_card, bg=T.BG3, padx=14, pady=10)
        ci.pack(fill="x")
        _section_label(ci, "Create Admin Invite").pack(fill="x", pady=(0, 8))

        self.create_invite_email_var = tk.StringVar()
        self.create_invite_role_var = tk.StringVar(value="VIEWER")
        self.create_invite_hours_var = tk.StringVar(value="168")
        self.generated_invite_code_var = tk.StringVar(
            value="No invite code generated yet.")
        self.selected_invite_var = tk.StringVar(value="No invite selected")

        row1 = tk.Frame(ci, bg=T.BG3)
        row1.pack(fill="x")
        tk.Label(row1, text="Email", bg=T.BG3, fg=T.TEXT2,
                 font=T.F_UI).pack(side="left")
        _entry(row1, self.create_invite_email_var, width=26
               ).pack(side="left", padx=(6, 12))
        tk.Label(row1, text="Role", bg=T.BG3, fg=T.TEXT2,
                 font=T.F_UI).pack(side="left")
        _combo(row1, self.create_invite_role_var, self.ADMIN_ROLE_OPTIONS, width=13
               ).pack(side="left", padx=(6, 12))
        tk.Label(row1, text="Expires (hrs)", bg=T.BG3,
                 fg=T.TEXT2, font=T.F_UI).pack(side="left")
        _entry(row1, self.create_invite_hours_var,
               width=6).pack(side="left", padx=(6, 10))
        _btn(row1, "Create Invite", self.create_admin_invite, accent=True, small=True
             ).pack(side="left")

        row2 = tk.Frame(ci, bg=T.BG3)
        row2.pack(fill="x", pady=(8, 0))
        tk.Label(row2, textvariable=self.generated_invite_code_var,
                 bg=T.BG3, fg=T.SUCCESS, font=T.F_MONO, wraplength=380, justify="left"
                 ).pack(side="left", fill="x", expand=True)

        row3 = tk.Frame(ci, bg=T.BG3)
        row3.pack(fill="x", pady=(6, 0))
        tk.Label(row3, textvariable=self.selected_invite_var,
                 bg=T.BG3, fg=T.TEXT2, font=T.F_MONO
                 ).pack(side="left", fill="x", expand=True)
        _btn(row3, "Revoke Selected", self.revoke_selected_invite, danger=True, small=True
             ).pack(side="right")

    # ── Event handlers (business logic unchanged) ───────────────────────────
    def _invite_status_text(self, invite: dict) -> str:
        if invite.get("revokedAt"):
            return "Revoked"
        if invite.get("usedAt"):
            return "Used"
        if invite.get("expiresAt"):
            try:
                expires = datetime.fromisoformat(
                    str(invite["expiresAt"]).replace("Z", "+00:00"))
                if expires.timestamp() <= datetime.now().astimezone().timestamp():
                    return "Expired"
            except Exception:
                pass
        return "Active"

    def refresh_admin_team(self) -> None:
        self.refresh_admin_members()
        self.refresh_admin_invites()

    def refresh_admin_members(self) -> None:
        try:
            payload = self.api.list_admin_members()
        except Exception as exc:
            messagebox.showerror("Admin Team Error", str(exc))
            return
        self.admin_members_by_id = {
            row["id"]: row for row in payload.get("members", [])}
        for r in self.admin_members_tree.get_children():
            self.admin_members_tree.delete(r)
        for row in payload.get("members", []):
            self.admin_members_tree.insert("", tk.END, iid=row["id"], values=(
                row["id"], row.get("name") or "", row.get("email") or "",
                row.get("adminRole") or "", row.get("employeeId") or "-",
                row.get("department") or "-", format_dt(row.get("createdAt")),
            ))

    def refresh_admin_invites(self) -> None:
        try:
            payload = self.api.list_admin_invites(
                status=self.invite_status_filter_var.get(), limit=200
            )
        except Exception as exc:
            messagebox.showerror("Admin Invites Error", str(exc))
            return
        self.invites_by_id = {
            row["id"]: row for row in payload.get("invites", [])}
        for r in self.admin_invites_tree.get_children():
            self.admin_invites_tree.delete(r)
        for row in payload.get("invites", []):
            self.admin_invites_tree.insert("", tk.END, iid=row["id"], values=(
                row["id"], row.get("email") or "", row.get("adminRole") or "",
                self._invite_status_text(row),
                format_dt(row.get("expiresAt")), format_dt(
                    row.get("createdAt")),
            ))

    def _on_select_invite(self, _event=None) -> None:
        selected = self.admin_invites_tree.selection()
        if not selected:
            self.selected_invite_var.set("No invite selected")
            return
        invite_id = selected[0]
        row = self.invites_by_id.get(invite_id, {})
        self.selected_invite_var.set(
            f"{invite_id}  |  {row.get('email')}  |  "
            f"{row.get('adminRole')}  |  {self._invite_status_text(row)}"
        )

    def create_admin_invite(self) -> None:
        email = self.create_invite_email_var.get().strip()
        role = self.create_invite_role_var.get().strip().upper()
        hours_raw = self.create_invite_hours_var.get().strip()
        try:
            hours = int(hours_raw)
        except ValueError:
            messagebox.showwarning(
                "Invalid Hours", "Expires (hours) must be a number.")
            return
        if not email:
            messagebox.showwarning(
                "Missing Email", "Please enter employee company email.")
            return
        try:
            payload = self.api.create_admin_invite(
                email=email, admin_role=role, expires_hours=hours)
            invite_code = payload.get("inviteCode") or "(not returned)"
            self.generated_invite_code_var.set(
                f"Invite Code (share securely): {invite_code}")
            self._set_status("Admin invite created")
            self.refresh_admin_invites()
        except Exception as exc:
            messagebox.showerror("Create Invite Failed", str(exc))

    def revoke_selected_invite(self) -> None:
        selected = self.admin_invites_tree.selection()
        if not selected:
            messagebox.showwarning(
                "No Selection", "Please select an invite first.")
            return
        invite_id = selected[0]
        try:
            self.api.revoke_admin_invite(invite_id)
            self._set_status(f"Invite revoked: {invite_id}")
            self.refresh_admin_invites()
        except Exception as exc:
            messagebox.showerror("Revoke Invite Failed", str(exc))

    def _refresh_all(self) -> None:
        self.refresh_overview()
        self.refresh_orders()
        self.refresh_disputes()
        self.refresh_users()
        self.refresh_admin_team()

    def refresh_overview(self) -> None:
        try:
            data = self.api.overview()
        except Exception as exc:
            messagebox.showerror("Overview Error", str(exc))
            return
        metrics = data.get("metrics", {})
        for key, var in self.metric_vars.items():
            var.set(str(metrics.get(key, 0)))
        self.recent_orders_list.delete(0, tk.END)
        for row in data.get("recentOrders", []):
            self.recent_orders_list.insert(
                tk.END,
                f"{row.get('id')}  |  {row.get('status')}  |  "
                f"{row.get('buyerName')}  |  {row.get('total')}",
            )
        self.recent_disputes_list.delete(0, tk.END)
        for row in data.get("recentDisputes", []):
            self.recent_disputes_list.insert(
                tk.END,
                f"{row.get('id')}  |  {row.get('status')}  |  "
                f"{row.get('orderId')}  |  {row.get('buyerName')}",
            )

    def refresh_orders(self) -> None:
        try:
            data = self.api.list_orders(
                status=self.orders_filter_status.get(),
                query=self.orders_filter_query.get().strip(),
                limit=180,
            )
        except Exception as exc:
            messagebox.showerror("Orders Error", str(exc))
            return
        self.orders_by_id = {
            item["id"]: item for item in data.get("orders", [])}
        for r in self.orders_tree.get_children():
            self.orders_tree.delete(r)
        for item in data.get("orders", []):
            self.orders_tree.insert("", tk.END, iid=item["id"], values=(
                item["id"], item["status"], item["buyerName"],
                f"{item['total']:.2f}", item["itemCount"],
                item["sellerCount"], format_dt(item["createdAt"]),
            ))

    def refresh_disputes(self) -> None:
        try:
            data = self.api.list_disputes(
                status=self.disputes_filter_status.get(), limit=180)
        except Exception as exc:
            messagebox.showerror("Disputes Error", str(exc))
            return
        self.disputes_by_id = {
            item["id"]: item for item in data.get("disputes", [])}
        for r in self.disputes_tree.get_children():
            self.disputes_tree.delete(r)
        for item in data.get("disputes", []):
            self.disputes_tree.insert("", tk.END, iid=item["id"], values=(
                item["id"], item["orderId"], item["status"],
                item["buyerName"], item["sellerNames"], format_dt(
                    item["createdAt"]),
            ))

    def refresh_users(self) -> None:
        try:
            data = self.api.list_users(
                role=self.users_filter_role.get(),
                seller_type=self.users_filter_seller_type.get(),
                query=self.users_filter_query.get().strip(),
                include_deleted=self.users_include_deleted.get(),
                limit=250,
            )
        except Exception as exc:
            messagebox.showerror("Users Error", str(exc))
            return
        self.users_by_id = {item["id"]: item for item in data.get("users", [])}
        for r in self.users_tree.get_children():
            self.users_tree.delete(r)
        for item in data.get("users", []):
            if item.get("deletedAt"):
                del_text = f"Deleted {format_dt(item['deletedAt'])}"
            elif item.get("deletionScheduledFor"):
                del_text = f"Pending {format_dt(item['deletionScheduledFor'])}"
            else:
                del_text = "-"
            self.users_tree.insert("", tk.END, iid=item["id"], values=(
                item["id"], item["name"], item["email"], item["role"],
                item.get("sellerType") or "-",
                "Yes" if item.get("isVerified") else "No",
                del_text, format_dt(item.get("createdAt")),
            ))

    def _on_select_order(self, _event=None) -> None:
        selected = self.orders_tree.selection()
        if not selected:
            self.selected_order_var.set("No order selected")
            return
        oid = selected[0]
        data = self.orders_by_id.get(oid, {})
        self.selected_order_var.set(
            f"{oid}  |  Status: {data.get('status')}  |  Buyer: {data.get('buyerName')}"
        )
        if data.get("status") in self.ORDER_STATUS_OPTIONS:
            self.order_update_status.set(data["status"])

    def update_selected_order(self) -> None:
        selected = self.orders_tree.selection()
        if not selected:
            messagebox.showwarning(
                "No Selection", "Please select an order first.")
            return
        order_id = selected[0]
        status = self.order_update_status.get().strip()
        note = self.order_update_note.get().strip()
        try:
            self.api.update_order_status(order_id, status, note)
            self._set_status(f"Order {order_id} updated to {status}")
            self.refresh_orders()
            self.refresh_overview()
        except Exception as exc:
            messagebox.showerror("Update Failed", str(exc))

    def _on_select_dispute(self, _event=None) -> None:
        selected = self.disputes_tree.selection()
        if not selected:
            self.selected_dispute_var.set("No dispute selected")
            return
        did = selected[0]
        data = self.disputes_by_id.get(did, {})
        self.selected_dispute_var.set(
            f"{did}  |  Order: {data.get('orderId')}  |  Status: {data.get('status')}"
        )
        if data.get("status") in self.DISPUTE_STATUS_OPTIONS:
            self.dispute_update_status.set(data["status"])
        self.dispute_update_note.set(data.get("resolutionNote") or "")

    def update_selected_dispute(self) -> None:
        selected = self.disputes_tree.selection()
        if not selected:
            messagebox.showwarning(
                "No Selection", "Please select a dispute first.")
            return
        dispute_id = selected[0]
        status = self.dispute_update_status.get().strip()
        resolution = self.dispute_update_note.get().strip()
        order_status = self.dispute_update_order_status.get().strip()
        try:
            self.api.update_dispute(
                dispute_id, status, resolution, order_status)
            self._set_status(f"Dispute {dispute_id} updated to {status}")
            self.refresh_disputes()
            self.refresh_orders()
            self.refresh_overview()
        except Exception as exc:
            messagebox.showerror("Update Failed", str(exc))

    def _on_select_user(self, _event=None) -> None:
        selected = self.users_tree.selection()
        if not selected:
            self.selected_user_var.set("No user selected")
            return
        uid = selected[0]
        data = self.users_by_id.get(uid, {})
        self.selected_user_var.set(
            f"{data.get('name')} ({data.get('email')})  |  "
            f"Role: {data.get('role')}  |  "
            f"Verified: {'Yes' if data.get('isVerified') else 'No'}"
        )

    def _set_selected_user_verified(self, value: bool) -> None:
        selected = self.users_tree.selection()
        if not selected:
            messagebox.showwarning(
                "No Selection", "Please select a user first.")
            return
        uid = selected[0]
        try:
            self.api.set_user_verified(uid, value)
            self._set_status(
                f"User verification updated ({'verified' if value else 'unverified'})")
            self.refresh_users()
        except Exception as exc:
            messagebox.showerror("Verification Update Failed", str(exc))


# ── Entry point ──────────────────────────────────────────────────────────────
def main() -> None:
    app = AdminSystemApp()
    app.mainloop()


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        sys.exit(0)
