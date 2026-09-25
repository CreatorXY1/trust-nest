#!/usr/bin/env python3
"""
TrustNest Admin System (Desktop Application)
- Built with Python + Tkinter (no external UI framework)
- Connects to existing TrustNest backend API
- UI: Professional administration theme — neutral, authoritative palette
"""

from __future__ import annotations

import importlib
import json
import os
import queue
import sys
import threading
import tkinter as tk
import re
import time
from datetime import datetime
from pathlib import Path
from tkinter import messagebox, ttk
from typing import Callable, Literal
from urllib import error, parse, request

# Load environment variables
try:
    load_dotenv = getattr(importlib.import_module("dotenv"), "load_dotenv")
    load_dotenv()
except ImportError:
    # dotenv is optional; os.getenv still reads system environment variables.
    pass

IT_DEPT_PASSWORD_ENV = "IT_MASTER_PASSWORD"


class AdminOtpRequired(RuntimeError):
    """Raised when password login succeeds but the API still requires email OTP."""

    def __init__(self, otp_session_id: str, masked_email: str = "", message: str = "") -> None:
        super().__init__(message or "Enter the verification code sent to your email.")
        self.otp_session_id = otp_session_id
        self.masked_email = masked_email


def _configured_it_password() -> str:
    return os.getenv(IT_DEPT_PASSWORD_ENV, "").strip()


def _admin_session_path() -> Path:
    root = (
        os.getenv("APPDATA")
        or os.getenv("LOCALAPPDATA")
        or str(Path.home())
    )
    return Path(root) / "TrustNestAdminSystem" / "admin_session.json"


# ── Colour palette ─────────────────────────────────────────────────────────
class T:
    # Base surfaces — deep slate authority palette (no RGB, no neon)
    BG = "#0d1117"   # deepest background (window fill)
    BG2 = "#161c2a"   # panels, topbar, tabs
    BG3 = "#1c2338"   # cards, frames
    BG4 = "#222b42"   # inputs, listboxes, comboboxes
    BORDER = "#2c3a56"   # subtle dividers and outlines

    # Accent — institutional blue (authoritative, not neon)
    ACCENT = "#4f7ef5"   # primary blue — links, active tabs, highlights
    ACCENT2 = "#1e4fcf"   # deeper blue — button fills, header strips

    # Semantic colours — desaturated, professional
    SUCCESS = "#3dbf7e"   # muted green — verified, completed, ok
    WARNING = "#d4883a"   # muted amber — pending, caution
    DANGER = "#c94545"   # muted red — dispute, error, danger

    # Text hierarchy
    TEXT = "#cdd6e8"   # primary text
    TEXT2 = "#7b90b2"   # muted / labels / secondary
    TEXT3 = "#3d5070"   # very muted — hints, placeholders

    # Treeview / selection
    SEL_BG = "#1a3060"   # treeview row selection background
    SEL_FG = "#a0bef5"   # treeview row selection foreground
    HDR_BG = "#131929"   # treeview heading background
    HDR_FG = "#7b90b2"   # treeview heading text

    # Fonts — consistent, readable hierarchy
    F_UI = ("Segoe UI", 9)
    F_BOLD = ("Segoe UI", 9, "bold")
    F_TITLE = ("Segoe UI", 15, "bold")
    F_HEAD = ("Segoe UI", 10, "bold")
    F_MONO = ("Consolas", 9)
    F_METRIC = ("Segoe UI", 20, "bold")
    F_SMALL = ("Segoe UI", 8)


# ── API client (unchanged logic) ─────────────────────────────────────────────
class ApiClient:
    def __init__(self, base_url: str | None = None) -> None:
        if base_url is None:
            # Use the production server as default
            base_url = os.getenv(
                "SERVER_URL", "https://trustnest-589r.onrender.com").rstrip("/")
            # Append /api if not already present
            if not base_url.endswith("/api"):
                base_url = f"{base_url}/api"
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
                    # Detect HTML error pages (common 404/500 from Express/Nginx)
                    if "<!DOCTYPE" in raw.upper() or "<HTML" in raw.upper():
                        message = f"Endpoint Not Found (404): The server does not have a route for {method} {path}. Please verify the API version."
                    else:
                        message = raw.strip()[:220]
            raise RuntimeError(message) from exc
        except error.URLError as exc:
            raise RuntimeError(f"Connection failed: {exc.reason}") from exc

    def login(self, email: str, password: str) -> dict:
        payload = self._call("POST", "/auth/login", {
            "email": email,
            "password": password,
            "portal": "buyer",
        })
        return self._complete_auth_payload(payload)

    def verify_otp(self, otp_session_id: str, code: str) -> dict:
        payload = self._call("POST", "/auth/verify-otp", {
            "otpSessionId": otp_session_id,
            "code": code,
        })
        return self._complete_auth_payload(payload)

    def _complete_auth_payload(self, payload: dict) -> dict:
        if payload.get("otpRequired") and payload.get("otpSessionId"):
            raise AdminOtpRequired(
                otp_session_id=str(payload.get("otpSessionId")),
                masked_email=str(payload.get("maskedEmail") or ""),
                message=str(payload.get("message") or ""),
            )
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
        birthdate: str | None = None, age: int | None = None, sex: str | None = None, full_address: str | None = None,
    ) -> dict:
        payload = self._call(
            "POST", "/admin/register",
            {"name": name, "email": email, "password": password,
             "employeeId": employee_id, "department": department,
             "inviteCode": invite_code,
             "birthdate": birthdate, "age": age, "sex": sex, "fullAddress": full_address},
        )
        token = payload.get("token")
        if not token:
            raise RuntimeError(
                "Admin registration succeeded but token was not returned.")
        self.token = token
        return payload.get("user", {})

    def overview(self) -> dict:
        return self._call("GET", "/admin/overview")

    def product_category_summary(self) -> dict:
        return self._call("GET", "/admin/product-category/summary")

    def buyer_support_summary(self) -> dict:
        return self._call("GET", "/admin/buyer-support/summary")

    def payments_finance_summary(self) -> dict:
        return self._call("GET", "/admin/payments-finance/summary")

    def list_products(self, category: str = "", status: str = "active", query: str = "", limit: int = 150) -> dict:
        params = [f"limit={limit}"]
        if status and status != "ALL":
            params.append(f"status={status.lower()}")
        if category and category != "ALL":
            params.append(f"category={parse.quote(category)}")
        if query:
            params.append(f"q={parse.quote(query)}")
        return self._call("GET", f"/admin/product-category/products?{'&'.join(params)}")

    def update_product_review(
        self,
        product_id: str,
        is_active: bool,
        note: str,
        flags: list[str] | None = None,
    ) -> dict:
        return self._call(
            "PATCH",
            f"/admin/product-category/products/{product_id}/review",
            {"isActive": is_active, "reviewNote": note, "flags": flags or []},
        )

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

    def logistics_summary(self) -> dict:
        return self._call("GET", "/admin/logistics/summary")

    def update_order_logistics(
        self,
        order_id: str,
        action: str,
        courier_partner: str = "TrustNest Logistics",
        tracking_id: str | None = None,
    ) -> dict:
        payload = {"action": action, "courierPartner": courier_partner}
        if tracking_id:
            payload["trackingId"] = tracking_id
        return self._call("POST", f"/admin/orders/{order_id}/logistics", payload)

    def list_disputes(self, status: str = "", limit: int = 150) -> dict:
        params = []
        if status and status != "ALL":
            params.append(f"status={status}")
        params.append(f"limit={limit}")
        suffix = f"?{'&'.join(params)}" if params else ""
        return self._call("GET", f"/admin/disputes{suffix}")

    def update_dispute(
        self, dispute_id: str, status: str, resolution_note: str, order_status: str = "",
        reason: str = "",
    ) -> dict:
        payload: dict[str, str] = {"status": status,
                                   "resolutionNote": resolution_note}
        if order_status:
            payload["orderStatus"] = order_status
        if reason:
            payload["reason"] = reason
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

    def list_verifications(self, status: str = "", limit: int = 200) -> dict:
        params = [f"limit={limit}"]
        if status and status != "ALL":
            params.append(f"status={parse.quote(status)}")
        return self._call("GET", f"/admin/verifications?{'&'.join(params)}")

    def review_verification(
        self, verification_id: str, status: str, rejection_reason: str = ""
    ) -> dict:
        payload = {"status": status}
        if rejection_reason:
            payload["rejectionReason"] = rejection_reason
        return self._call(
            "PATCH", f"/admin/verifications/{verification_id}/review", payload
        )

    def set_user_verified(self, user_id: str, is_verified: bool) -> dict:
        return self._call(
            "PATCH", f"/admin/users/{user_id}/verify", {"isVerified": is_verified}
        )

    def set_seller_approval(
        self, seller_id: str, is_verified: bool, can_sell: bool, note: str = ""
    ) -> dict:
        return self._call(
            "PATCH", f"/admin/sellers/{seller_id}/approval",
            {"isVerified": is_verified, "canSell": can_sell, "note": note},
        )

    def create_seller_action(self, seller_id: str, action_type: str, note: str) -> dict:
        return self._call(
            "POST", f"/admin/sellers/{seller_id}/actions",
            {"actionType": action_type, "note": note},
        )

    def list_admin_members(self) -> dict:
        return self._call("GET", "/admin/team/members")

    def list_admin_invites(self, status: str = "active", limit: int = 150) -> dict:
        status_value = status.strip().lower() if status else "active"
        return self._call(
            "GET", f"/admin/team/invites?status={parse.quote(status_value)}&limit={limit}"
        )

    def create_admin_invite(self, email: str, department: str, admin_role: str, expires_hours: int = 168) -> dict:
        return self._call(
            "POST", "/admin/team/invites",
            {"email": email, "department": department, "adminRole": admin_role,
                "expiresHours": expires_hours},
        )

    def revoke_admin_invite(self, invite_id: str) -> dict:
        return self._call("PATCH", f"/admin/team/invites/{invite_id}/revoke", {})

    def generate_admin_code(self, admin_role: str = "ADMIN", department: str = "", expires_hours: int = 168, generate_employee_id: bool = True) -> dict:
        return self._call(
            "POST", "/admin/team/generate-code",
            {"adminRole": admin_role, "department": department,
                "expiresHours": expires_hours, "generateEmployeeId": generate_employee_id},
        )

    def generate_admin_code_it(self, it_password: str, department: str = "", admin_role: str = "ADMIN", expires_hours: int = 168, generate_employee_id: bool = True) -> dict:
        """Generate and persist an access code using the IT master password (no admin login required)."""
        return self._call(
            "POST", "/admin/team/generate-code-it",
            {"itPassword": it_password, "department": department, "adminRole": admin_role,
             "expiresHours": expires_hours, "generateEmployeeId": generate_employee_id},
        )

    def it_unlock(self, it_password: str) -> dict:
        """
        Authenticate IT department using an IT master password.
        Server should validate the password and return a short-lived token
        (e.g. {"token": "..."}). On success this method sets
        `self.token` so subsequent calls (like generate_admin_code) are
        authenticated and persist to the server.
        """
        payload = self._call("POST", "/admin/it/unlock",
                             {"password": it_password})
        token = payload.get("token")
        if token:
            self.token = token
        return payload


def format_dt(value: str | None) -> str:
    if not value:
        return "-"
    try:
        dt = datetime.fromisoformat(value.replace("Z", "+00:00"))
        return dt.strftime("%Y-%m-%d %H:%M")
    except Exception:
        return str(value)


def format_php(value) -> str:
    try:
        return f"PHP {float(value or 0):,.2f}"
    except (TypeError, ValueError):
        return "PHP 0.00"


ADMIN_DEPARTMENT_LABELS = {
    "PRODUCT_AND_CATEGORY_MANAGEMENT": "Product & Category Management",
    "SELLER_MANAGEMENT_AND_VENDOR_RELATIONS": "Seller Management & Vendor Relations",
    "BUYER_SUPPORT_AND_CUSTOMER_SERVICE": "Buyer Support & Customer Service",
    "TECHNOLOGY_AND_DEVELOPMENT": "Technology & Development",
    "PAYMENTS_AND_FINANCE": "Payments & Finance",
    "LOGISTICS_AND_FULFILLMENT": "Logistics & Fulfillment",
    "MARKETING_AND_GROWTH": "Marketing & Growth",
    "LEGAL_AND_COMPLIANCE": "Legal & Compliance",
}


def normalize_admin_department(value: str | None, fallback: str = "TECHNOLOGY_AND_DEVELOPMENT") -> str:
    raw = str(value or "").strip().upper()
    if not raw:
        return fallback
    raw = raw.replace("&", "AND")
    raw = re.sub(r"[\s\-/]+", "_", raw)
    raw = re.sub(r"_+", "_", raw).strip("_")
    aliases = {
        "IT": "TECHNOLOGY_AND_DEVELOPMENT",
        "INFORMATION_TECHNOLOGY": "TECHNOLOGY_AND_DEVELOPMENT",
        "FINANCE": "PAYMENTS_AND_FINANCE",
        "PAYMENTS": "PAYMENTS_AND_FINANCE",
        "SUPPORT": "BUYER_SUPPORT_AND_CUSTOMER_SERVICE",
        "CUSTOMER_SUPPORT": "BUYER_SUPPORT_AND_CUSTOMER_SERVICE",
        "CUSTOMER_SERVICE": "BUYER_SUPPORT_AND_CUSTOMER_SERVICE",
        "BUYER_SUPPORT_CUSTOMER_SERVICE": "BUYER_SUPPORT_AND_CUSTOMER_SERVICE",
        "BUYER_AND_CUSTOMER_SUPPORT": "BUYER_SUPPORT_AND_CUSTOMER_SERVICE",
        "BUYER_SERVICE": "BUYER_SUPPORT_AND_CUSTOMER_SERVICE",
        "COMPLIANCE": "LEGAL_AND_COMPLIANCE",
        "RISK_AND_COMPLIANCE": "LEGAL_AND_COMPLIANCE",
        "DISPUTE": "BUYER_SUPPORT_AND_CUSTOMER_SERVICE",
        "DISPUTES": "BUYER_SUPPORT_AND_CUSTOMER_SERVICE",
    }
    raw = aliases.get(raw, raw)
    if raw in ADMIN_DEPARTMENT_LABELS:
        return raw
    return fallback


def admin_department_label(value: str | None) -> str:
    dept = normalize_admin_department(value)
    return ADMIN_DEPARTMENT_LABELS.get(dept, dept.replace("_", " ").title())


def admin_department_from_user(user: dict | None, fallback: str = "TECHNOLOGY_AND_DEVELOPMENT") -> str:
    if not user:
        return fallback
    value = (
        user.get("admin_department")
        or user.get("adminDepartment")
        or user.get("department")
        or user.get("invite_department")
        or user.get("inviteDepartment")
    )
    return normalize_admin_department(value, fallback)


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
    hsb = tk.Scrollbar(wrap, orient="horizontal", bg=T.BG4,
                       troughcolor=T.BG3, activebackground=T.ACCENT,
                       highlightthickness=0, bd=0, width=8)
    hsb.pack(side="bottom", fill="x")

    tv = ttk.Treeview(wrap, columns=columns, show="headings",
                      height=height, yscrollcommand=vsb.set,
                      xscrollcommand=hsb.set)
    vsb.configure(command=tv.yview)
    hsb.configure(command=tv.xview)
    for key, title, width in headings_cfg:
        tv.heading(key, text=title)
        tv.column(key, width=width, anchor="w", minwidth=40)
    tv.pack(side="left", fill="both", expand=True)
    return wrap, tv


def _section_label(parent, text):
    """A clean section divider / group header label."""
    lbl = tk.Label(
        parent, text=f"  {text.upper()}  ",
        bg=T.BG2, fg=T.TEXT2, font=T.F_SMALL,
        padx=6, pady=3, anchor="w",
    )
    return lbl


def _card(parent, **kw):
    """A styled card frame with a subtle border."""
    return tk.Frame(
        parent, bg=T.BG3,
        highlightthickness=1, highlightbackground=T.BORDER,
        **kw,
    )


def _label(parent, text="", textvariable=None, muted=False, **kw):
    fg = T.TEXT2 if muted else T.TEXT
    if textvariable:
        return tk.Label(
            parent, textvariable=textvariable,
            bg=kw.pop("bg", T.BG3), fg=fg, font=T.F_UI, **kw,
        )
    return tk.Label(
        parent, text=text, bg=kw.pop("bg", T.BG3),
        fg=fg, font=T.F_UI, **kw,
    )


def _entry(parent, textvariable, show=None, width=30, **kw):
    e = tk.Entry(
        parent, textvariable=textvariable,
        bg=T.BG4, fg=T.TEXT, insertbackground=T.ACCENT,
        relief="flat", font=T.F_UI, width=width,
        highlightthickness=1, highlightbackground=T.BORDER,
        highlightcolor=T.ACCENT, bd=0, **kw,
    )
    if show:
        e.configure(show=show)
    return e


def _combo(parent, textvariable, values, width=18, **kw):
    cb = ttk.Combobox(
        parent, textvariable=textvariable,
        values=values, width=width, state="readonly", **kw,
    )
    return cb


def _btn(parent, text, command, accent=False, danger=False, small=False):
    """Professional button — no neon colours."""
    if accent:
        bg, fg, abg = T.ACCENT2, "#ffffff", "#1840a8"
    elif danger:
        bg, fg, abg = "#7a2020", "#f0b0b0", "#5a1818"
    else:
        bg, fg, abg = T.BG4, T.TEXT, T.BORDER

    font = T.F_SMALL if small else T.F_BOLD
    padx = 10 if small else 16
    pady = 4 if small else 6

    b = tk.Button(
        parent, text=text, command=command,
        bg=bg, fg=fg, activebackground=abg, activeforeground=fg,
        font=font, relief="flat", cursor="hand2",
        padx=padx, pady=pady, bd=0,
    )
    return b


def _listbox(parent, height=12):
    lb = tk.Listbox(
        parent, bg=T.BG4, fg=T.TEXT,
        selectbackground=T.SEL_BG, selectforeground=T.SEL_FG,
        font=T.F_MONO, relief="flat", bd=0,
        highlightthickness=0, activestyle="none",
        height=height,
    )
    return lb


# ── Loading overlay ──────────────────────────────────────────────────────────
class LoadingOverlay(tk.Toplevel):
    """
    A frameless modal window that blocks all interaction while a background
    task runs.  Shows a pulsing dot‑spinner and a status message.
    Automatically repositions itself to stay centred over the parent window.
    """
    _DOTS = ("⬤  ○  ○", "○  ⬤  ○", "○  ○  ⬤", "○  ⬤  ○")

    def __init__(self, parent: tk.Tk | tk.Toplevel, message: str = "Please wait…") -> None:
        super().__init__(parent)
        self._parent = parent
        self._message = message
        self._dot_index = 0
        self._after_id: str | None = None
        self._destroyed = False

        # ── Frameless, always‑on‑top, translucent ────────────────────────────
        self.overrideredirect(True)
        self.attributes("-topmost", True)
        try:
            self.attributes("-alpha", 0.97)
        except Exception:
            pass

        # ── Layout ───────────────────────────────────────────────────────────
        self.configure(bg=T.BG2)

        outer = tk.Frame(self, bg=T.BG2,
                         highlightthickness=1,
                         highlightbackground=T.BORDER)
        outer.pack(fill="both", expand=True)

        # Top accent strip
        tk.Frame(outer, bg=T.ACCENT2, height=3).pack(fill="x")

        body = tk.Frame(outer, bg=T.BG2, padx=40, pady=28)
        body.pack(fill="both", expand=True)

        # Spinner dots
        self._dot_var = tk.StringVar(value=self._DOTS[0])
        tk.Label(body, textvariable=self._dot_var,
                 bg=T.BG2, fg=T.ACCENT, font=("Segoe UI", 14)).pack()

        # Message
        self._msg_var = tk.StringVar(value=message)
        tk.Label(body, textvariable=self._msg_var,
                 bg=T.BG2, fg=T.TEXT, font=T.F_BOLD,
                 wraplength=320, justify="center").pack(pady=(10, 4))

        # Sub‑label
        self._sub_var = tk.StringVar(value="Communicating with server…")
        tk.Label(body, textvariable=self._sub_var,
                 bg=T.BG2, fg=T.TEXT2, font=T.F_SMALL,
                 wraplength=320, justify="center").pack()

        # Bottom hint
        tk.Label(outer, text="Please do not close the window",
                 bg=T.BG2, fg=T.TEXT3, font=T.F_SMALL,
                 pady=8).pack()

        self._position()
        self._parent.bind("<Configure>", self._on_parent_move, add="+")
        self.grab_set()          # block all other events
        self._animate()

    # ── Helpers ──────────────────────────────────────────────────────────────
    def set_sub(self, text: str) -> None:
        """Update the secondary status label (call from main thread only)."""
        if not self._destroyed:
            self._sub_var.set(text)

    def _position(self) -> None:
        if self._destroyed:
            return
        try:
            pw = self._parent.winfo_width()
            ph = self._parent.winfo_height()
            px = self._parent.winfo_rootx()
            py = self._parent.winfo_rooty()
            w, h = 380, 180
            x = px + (pw - w) // 2
            y = py + (ph - h) // 2
            self.geometry(f"{w}x{h}+{x}+{y}")
        except Exception:
            pass

    def _on_parent_move(self, _event=None) -> None:
        self._position()

    def _animate(self) -> None:
        if self._destroyed:
            return
        self._dot_var.set(self._DOTS[self._dot_index % len(self._DOTS)])
        self._dot_index += 1
        self._after_id = self.after(320, self._animate)

    def close(self) -> None:
        """Dismiss the overlay safely (idempotent)."""
        if self._destroyed:
            return
        self._destroyed = True
        try:
            self._parent.unbind("<Configure>")
        except Exception:
            pass
        if self._after_id:
            try:
                self.after_cancel(self._after_id)
            except Exception:
                pass
        try:
            self.grab_release()
        except Exception:
            pass
        try:
            self.destroy()
        except Exception:
            pass


# ── Main application ─────────────────────────────────────────────────────────
class AdminSystemApp(tk.Tk):
    ORDER_STATUS_OPTIONS = [
        "PENDING", "PAYMENT_HELD", "CONFIRMED", "PROCESSING",
        "SHIPPED", "OUT_FOR_DELIVERY", "DELIVERED", "HANDOVER_VERIFIED",
        "COMPLETED", "DISPUTED", "CANCELLED", "REFUNDED",
    ]
    DISPUTE_STATUS_OPTIONS = ["OPEN", "IN_REVIEW", "RESOLVED", "CLOSED"]
    USER_ROLE_OPTIONS = ["ALL", "buyer", "seller", "admin"]
    SELLER_TYPE_OPTIONS = ["ALL", "business"]
    ADMIN_ROLE_OPTIONS = [
        "ADMIN",
        "ACCESS_CONTROL_ADMIN",
        "PAYMENT_SETTLEMENT_OFFICER",
        "ESCROW_RELEASE_OFFICER",
        "DISPUTE_RESOLUTION_SPECIALIST",
        "TRUST_AND_SAFETY_ANALYST",
        "SELLER_VERIFICATION_SPECIALIST",
        "CUSTOMER_SUPPORT_SPECIALIST",
        "COMPLIANCE_AUDITOR",
        "AUDIT_VIEWER",
    ]
    ADMIN_DEPARTMENT_OPTIONS = [
        "Product & Category Management",
        "Seller Management & Vendor Relations",
        "Buyer Support & Customer Service",
        "Technology & Development",
        "Payments & Finance",
        "Logistics & Fulfillment",
        "Marketing & Growth",
        "Legal & Compliance",
    ]
    ACCESS_CODE_DEPARTMENT_OPTIONS = [
        department for department in ADMIN_DEPARTMENT_OPTIONS
        if department != "Technology & Development"
    ]
    INVITE_STATUS_OPTIONS = ["active", "used", "expired", "revoked", "all"]

    marketing_error_var: tk.StringVar | None
    marketing_selected_var: tk.StringVar | None
    marketing_metric_vars: dict[str, tk.StringVar]
    marketing_items_by_id: dict[str, dict]
    marketing_campaigns_tree: ttk.Treeview | None
    marketing_report_list: tk.Listbox | None

    legal_error_var: tk.StringVar | None
    legal_selected_var: tk.StringVar | None
    legal_metric_vars: dict[str, tk.StringVar]
    legal_items_by_id: dict[str, dict]
    legal_compliance_tree: ttk.Treeview | None
    legal_report_list: tk.Listbox | None

    DEPARTMENT_PROFILES = {
        "PRODUCT_AND_CATEGORY_MANAGEMENT": {
            "title": "Product & Category Management",
            "purpose": (
                "Manage product and category data with accuracy, consistency, "
                "trust, and easy marketplace navigation."
            ),
            "objectives": [
                (
                    "Define Categories",
                    [
                        "Review broad categories and subcategories.",
                        "Identify overloaded or empty categories.",
                        "Recommend category path improvements.",
                    ],
                ),
                (
                    "Standardize Listings",
                    [
                        "Check title, description, price, images, stock, seller info, category, and condition.",
                        "Flag incomplete entries for seller correction.",
                        "Enforce PHP currency, consistent capitalization, and clear units.",
                    ],
                ),
                (
                    "Monitor Duplicates / Misleading Listings",
                    [
                        "Review suspiciously similar titles, images, and descriptions.",
                        "Mark entries for admin review.",
                        "Hide only when trust or accuracy is at risk.",
                        "Escalate fraud or misleading cases to the dispute or trust workflow.",
                    ],
                ),
                (
                    "Optimize Discovery",
                    [
                        "Review filters: category, price range, brand, and condition.",
                        "Improve keywords and product metadata.",
                        "Recommend related categories and products.",
                    ],
                ),
                (
                    "Generate Reports",
                    [
                        "Show category health summary.",
                        "Highlight incomplete listings, duplicate candidates, and dispute escalations.",
                        "Recommend navigation and trust improvements.",
                    ],
                ),
            ],
        },
        "SELLER_MANAGEMENT_AND_VENDOR_RELATIONS": {
            "title": "Seller Management & Vendor Relations",
            "purpose": (
                "Ensure that sellers are legitimate, well-supported, and "
                "compliant while maintaining trust between buyers and sellers."
            ),
            "objectives": [
                (
                    "Onboarding Verification",
                    [
                        "Register new sellers and review their seller type, contact details, and account status.",
                        "Verify seller legitimacy through submitted documents or background checks.",
                        "Approve legitimate sellers for listing by using the Users tab verification controls.",
                    ],
                ),
                (
                    "Training & Guidelines",
                    [
                        "Provide sellers with clear instructions for product listings, pricing, and marketplace standards.",
                        "Guide sellers on accurate product details, fair pricing, and compliant selling practices.",
                        "Reinforce listing quality expectations before products reach buyers.",
                    ],
                ),
                (
                    "Dispute Handling",
                    [
                        "Use the Disputes tab to mediate buyer and seller conflicts fairly.",
                        "Document resolution notes clearly to protect buyer trust and seller accountability.",
                        "Escalate serious fraud, policy, or compliance concerns to the appropriate admin workflow.",
                    ],
                ),
                (
                    "Performance Monitoring",
                    [
                        "Track seller activity, verification status, ratings, and policy compliance signals.",
                        "Identify sellers who need warnings, coaching, or further review.",
                        "Protect marketplace integrity when repeated violations or trust risks appear.",
                    ],
                ),
                (
                    "Relationship Building",
                    [
                        "Maintain clear communication channels with sellers for support and feedback.",
                        "Help sellers improve listing quality, fulfillment behavior, and buyer satisfaction.",
                        "Build a trusted seller ecosystem where buyers feel secure and sellers can succeed.",
                    ],
                ),
            ],
        },
        "BUYER_SUPPORT_AND_CUSTOMER_SERVICE": {
            "title": "Buyer Support & Customer Service",
            "purpose": (
                "Support buyers with clear answers, fair complaint handling, "
                "return/refund coordination, empathetic updates, and feedback-driven improvements."
            ),
            "objectives": [
                (
                    "Inquiry Handling",
                    [
                        "Review buyer questions from disputes, conversations, feedback, email, or tickets.",
                        "Check order details, payment status, product information, and seller context.",
                        "Respond clearly or escalate to Finance, Seller Management, Logistics, or Product teams.",
                    ],
                ),
                (
                    "Returns & Refunds Management",
                    [
                        "Verify return/refund eligibility, return window, item condition, and buyer evidence.",
                        "Coordinate seller approval or rejection with clear documentation.",
                        "Confirm return/evidence before refunding escrow or offering alternative resolution.",
                    ],
                ),
                (
                    "Complaint Resolution",
                    [
                        "Collect photos, receipts, tracking details, and conversation context.",
                        "Mediate buyer-seller communication and record outcome in the case history.",
                        "Resolve with refund, replacement, partial refund, or escalation when needed.",
                    ],
                ),
                (
                    "Trust Building & Empathetic Support",
                    [
                        "Acknowledge buyer frustration and provide reassuring next steps.",
                        "Follow response-time standards and provide proactive order or dispute updates.",
                        "Recommend goodwill gestures for affected buyers when appropriate.",
                    ],
                ),
                (
                    "Feedback Collection",
                    [
                        "Prompt buyers to rate support experience after resolution.",
                        "Review common issue patterns in feedback and disputes.",
                        "Share insights with Seller Management and Product teams to improve marketplace policy.",
                    ],
                ),
            ],
        },
        "LOGISTICS_AND_FULFILLMENT": {
            "title": "Logistics & Fulfillment",
            "purpose": (
                "Ensure faster order handovers, manage courier dispatch and labels, "
                "and keep shipments moving from pickup through delivery confirmation."
            ),
            "objectives": [
                (
                    "Fulfillment Coordination",
                    [
                        "Track active shipments and pickup assignments for logistics orders.",
                        "Verify courier partner assignments, tracking IDs, and delivery progress.",
                        "Update orders with shipping labels and proof of delivery when available.",
                    ],
                ),
                (
                    "Inventory Alignment",
                    [
                        "Monitor low stock alerts for high-priority logistics SKUs.",
                        "Flag inventory shortages before orders are processed.",
                        "Coordinate stock updates with product and seller teams.",
                    ],
                ),
                (
                    "Exception Management",
                    [
                        "Spot orders that require manual handling, dispute intervention, or rerouting.",
                        "Move exception orders to dispute and buyer support when needed.",
                        "Capture delivery exceptions and escalate to the right admin team.",
                    ],
                ),
            ],
        },
        "MARKETING_AND_GROWTH": {
            "title": "Marketing & Growth",
            "purpose": (
                "Drive buyer and seller acquisition through campaigns, promotions, "
                "content, and growth analytics while strengthening TrustNest brand trust."
            ),
            "objectives": [
                (
                    "Advertising Campaigns",
                    [
                        "Plan campaigns across social media, SEO, and email channels.",
                        "Create ad creatives such as banners, videos, and copywriting.",
                        "Set targeting parameters for location, demographics, and interests.",
                        "Launch campaigns and monitor performance metrics.",
                        "Adjust campaigns based on analytics and conversion results.",
                    ],
                ),
                (
                    "Promotions, Discounts & Loyalty Programs",
                    [
                        "Design seasonal promotions, discount codes, and bundle offers.",
                        "Manage loyalty programs, points systems, cashback, and referrals.",
                        "Track redemption rates and buyer engagement metrics.",
                        "Share promotion performance with Finance and Product teams.",
                    ],
                ),
                (
                    "Buyer & Seller Acquisition",
                    [
                        "Run seller recruitment drives with targeted outreach and incentives.",
                        "Attract buyers using welcome discounts, vouchers, and referrals.",
                        "Monitor acquisition KPIs such as sign-ups and first-time purchases.",
                        "Collaborate with product teams on demand-driven category growth.",
                    ],
                ),
                (
                    "Brand Awareness & Trust Building",
                    [
                        "Publish content marketing, blogs, tutorials, and product guides.",
                        "Engage communities on social platforms and promote verified sellers.",
                        "Highlight success stories to build credibility and trust.",
                        "Use sentiment insights to improve marketplace reputation.",
                    ],
                ),
                (
                    "Analytics & Continuous Improvement",
                    [
                        "Collect campaign data across traffic, conversions, and retention.",
                        "Generate monthly growth reports for management review.",
                        "Identify trends in categories, buyers, and seller performance.",
                        "Recommend adjustments to Product and Seller teams.",
                    ],
                ),
            ],
        },
        "LEGAL_AND_COMPLIANCE": {
            "title": "Legal & Compliance",
            "purpose": (
                "Protect TrustNest with strong agreements, privacy safeguards, "
                "and compliance oversight across disputes, policies, and risk."
            ),
            "objectives": [
                (
                    "Drafting & Enforcing Agreements",
                    [
                        "Create terms of service and seller agreements with clear duties and penalties.",
                        "Include escrow, dispute resolution, and suspension clauses.",
                        "Ensure agreement acceptance before sellers can list products.",
                        "Monitor compliance and enforce penalties for violations.",
                    ],
                ),
                (
                    "Consumer Protection Compliance",
                    [
                        "Review marketplace policies against local and international laws.",
                        "Ensure refund, warranty, and return policies meet legal standards.",
                        "Audit seller listings to prevent misleading or fraudulent claims.",
                        "Update policies to reflect regulatory changes.",
                    ],
                ),
                (
                    "Data Privacy & Security",
                    [
                        "Implement data protection controls for buyer and seller information.",
                        "Limit access to sensitive data to authorized personnel only.",
                        "Conduct regular security checks and compliance audits.",
                        "Align storage and processing with applicable privacy laws.",
                    ],
                ),
                (
                    "Dispute Resolution Oversight",
                    [
                        "Review escalated disputes for legal and policy compliance.",
                        "Provide legal justification for refund or payout decisions.",
                        "Handle high-value or complex cases with documentation.",
                        "Coordinate resolutions beyond customer service scope.",
                    ],
                ),
                (
                    "Risk & Compliance Monitoring",
                    [
                        "Track compliance violations and maintain a legal risk register.",
                        "Work with Finance and Seller Management on enforcement actions.",
                        "Report compliance status regularly to management.",
                        "Monitor regulatory changes that affect platform operations.",
                    ],
                ),
            ],
        },
    }

    def __init__(self) -> None:
        super().__init__()
        self.title("TrustNest Admin System")
        self.geometry("1280x780")
        self.minsize(1100, 680)
        self.configure(bg=T.BG)
        self.protocol("WM_DELETE_WINDOW", self._on_window_close)
        self._active_theme = "unknown"

        self.api = ApiClient()
        self.current_user: dict | None = None
        self.current_department_code: str = "TECHNOLOGY_AND_DEVELOPMENT"
        self.metric_vars: dict[str, tk.StringVar] = {}
        self.product_metric_vars: dict[str, tk.StringVar] = {}
        self.buyer_support_metric_vars: dict[str, tk.StringVar] = {}
        self.finance_metric_vars: dict[str, tk.StringVar] = {}
        self.orders_by_id:         dict[str, dict] = {}
        self.disputes_by_id:       dict[str, dict] = {}
        self.users_by_id:          dict[str, dict] = {}
        self.admin_members_by_id:  dict[str, dict] = {}
        self.invites_by_id:        dict[str, dict] = {}
        self.product_category_summary: dict = {}
        self.buyer_support_summary_data: dict = {}
        self.buyer_support_cases_by_id: dict[str, dict] = {}
        self.payments_finance_summary_data: dict = {}
        self.finance_orders_by_id: dict[str, dict] = {}
        self.logistics_metric_vars: dict[str, tk.StringVar] = {}
        self.logistics_orders_by_id: dict[str, dict] = {}
        self.logistics_orders_tree: ttk.Treeview | None = None
        self.selected_logistics_order_var: tk.StringVar = tk.StringVar(
            value="No logistics order selected")
        self.logistics_dashboard_error_var: tk.StringVar | None = None
        self.dashboard_tab: tk.Frame | None = None
        self.department_dashboard_tab: tk.Frame | None = None
        self.product_category_dashboard_tab: tk.Frame | None = None
        self.orders_tab: tk.Frame | None = None
        self.disputes_tab: tk.Frame | None = None
        self.users_tab: tk.Frame | None = None
        self.admin_team_tab: tk.Frame | None = None
        self.recent_orders_list: tk.Listbox | None = None
        self.recent_disputes_list: tk.Listbox | None = None
        self.product_category_list: tk.Listbox | None = None
        self.product_recent_list: tk.Listbox | None = None
        self.product_category_error_var: tk.StringVar | None = None
        self.product_review_tree: ttk.Treeview | None = None
        self.seller_onboarding_tree: ttk.Treeview | None = None
        self.seller_performance_tree: ttk.Treeview | None = None
        self.verifications_by_seller_id: dict[str, dict] = {}
        self.seller_actions_list: tk.Listbox | None = None
        self.buyer_support_cases_tree: ttk.Treeview | None = None
        self.buyer_inquiries_tree: ttk.Treeview | None = None
        self.buyer_returns_tree: ttk.Treeview | None = None
        self.buyer_feedback_list: tk.Listbox | None = None
        self.buyer_feedback_tree: ttk.Treeview | None = None
        self.buyer_support_action_log: tk.Listbox | None = None
        self.buyer_support_error_var: tk.StringVar | None = None
        self.finance_escrow_tree: ttk.Treeview | None = None
        self.finance_payout_tree: ttk.Treeview | None = None
        self.finance_risk_tree: ttk.Treeview | None = None
        self.finance_report_list: tk.Listbox | None = None
        self.finance_error_var: tk.StringVar | None = None
        self.orders_tree: ttk.Treeview | None = None
        self.disputes_tree: ttk.Treeview | None = None
        self.users_tree: ttk.Treeview | None = None
        self.admin_members_tree: ttk.Treeview | None = None
        self.admin_invites_tree: ttk.Treeview | None = None
        self.orders_filter_status = tk.StringVar(value="ALL")
        self.orders_filter_query = tk.StringVar(value="")
        self.selected_order_var = tk.StringVar(value="No order selected")
        self.order_update_status = tk.StringVar(value="PROCESSING")
        self.order_update_note = tk.StringVar()
        self.disputes_filter_status = tk.StringVar(value="ALL")
        self.selected_dispute_var = tk.StringVar(value="No dispute selected")
        self.dispute_update_status = tk.StringVar(value="IN_REVIEW")
        self.dispute_update_order_status = tk.StringVar(value="")
        self.dispute_update_note = tk.StringVar()
        self.dispute_update_reason = tk.StringVar()
        self.users_filter_role = tk.StringVar(value="ALL")
        self.users_filter_seller_type = tk.StringVar(value="ALL")
        self.users_filter_query = tk.StringVar(value="")
        self.users_include_deleted = tk.BooleanVar(value=False)
        self.selected_user_var = tk.StringVar(value="No user selected")
        self.product_filter_category = tk.StringVar(value="ALL")
        self.selected_product_var = tk.StringVar(value="No product selected")
        self.product_review_note_var = tk.StringVar()
        self.product_review_flag_var = tk.StringVar(value="STANDARD")
        self.selected_seller_var = tk.StringVar(value="No seller selected")
        self.seller_action_note_var = tk.StringVar()
        self.buyer_case_type_filter = tk.StringVar(value="ALL")
        self.buyer_case_status_filter = tk.StringVar(value="ALL")
        self.buyer_order_status_filter = tk.StringVar(value="ALL")
        self.buyer_case_query_var = tk.StringVar()
        self.selected_buyer_case_var = tk.StringVar(
            value="No buyer case selected")
        self.buyer_case_status_update_var = tk.StringVar(value="IN_REVIEW")
        self.buyer_case_order_status_update_var = tk.StringVar(value="")
        self.buyer_case_note_var = tk.StringVar()
        self.buyer_case_escalation_var = tk.StringVar(
            value="Seller Management")
        self.selected_finance_order_var = tk.StringVar(
            value="No finance order selected")
        self.finance_order_status_var = tk.StringVar(value="COMPLETED")
        self.finance_order_note_var = tk.StringVar()
        self.invite_status_filter_var = tk.StringVar(value="active")
        self.selected_invite_var = tk.StringVar(value="No invite selected")
        self.generated_invite_code_var = tk.StringVar(
            value="No access code generated.")
        self.create_invite_email_var = tk.StringVar()
        self.create_invite_department_var = tk.StringVar()
        self.create_invite_role_var = tk.StringVar()
        self.create_invite_hours_var = tk.StringVar(value="168")
        self.register_window:      tk.Toplevel | None = None

        self._setup_styles()

        # ── Static accent strip (replaces animated RGB border) ──────────────
        # A single 2px top accent line — clean, authoritative, no animation.
        accent_strip = tk.Frame(self, bg=T.ACCENT2, height=2)
        accent_strip.pack(side="top", fill="x")

        # ── Content area ────────────────────────────────────────────────────
        self.outer = tk.Frame(self, bg=T.BG)
        self.outer.pack(fill="both", expand=True)

        # Status bar at the very bottom
        self.status_var = tk.StringVar(
            value="Ready"
        )
        status_bar = tk.Frame(
            self.outer, bg=T.BG2,
            highlightthickness=1, highlightbackground=T.BORDER,
        )
        status_bar.pack(side="bottom", fill="x")

        # Status indicator dot + text
        dot_canvas = tk.Canvas(
            status_bar, width=8, height=8,
            bg=T.BG2, highlightthickness=0,
        )
        dot_canvas.pack(side="left", padx=(12, 4), pady=6)
        dot_canvas.create_oval(1, 1, 7, 7, fill=T.SUCCESS, outline="")

        tk.Label(status_bar, textvariable=self.status_var,
                 bg=T.BG2, fg=T.TEXT2, font=T.F_MONO,
                 padx=0, pady=5, anchor="w").pack(side="left")

        self.it_status_button: tk.Button | None = None

        # IT Department quick access button
        try:
            self.it_status_button = _btn(status_bar, "IT Dept", self._open_it_login,
                                         accent=True, small=True)
            self.it_status_button.pack(side="right", padx=8, pady=4)
        except Exception:
            pass

        # IT generator state
        self.otp_window: tk.Toplevel | None = None
        self.it_login_window: tk.Toplevel | None = None
        self.it_panel_window: tk.Toplevel | None = None
        self.it_last_access_code_var = tk.StringVar(
            value="No access code generated yet.")
        self.it_last_employee_id_var = tk.StringVar(
            value="No employee ID generated yet.")
        # Whether the IT panel was unlocked with the local IT password
        self.it_unlocked: bool = False
        self.it_unlocked_password: str = ""
        # Department selector for IT generators
        self.it_department_var = tk.StringVar(
            value=self.ACCESS_CODE_DEPARTMENT_OPTIONS[0]
        )

        self.container = tk.Frame(self.outer, bg=T.BG)
        self.container.pack(fill="both", expand=True)

        if not self._restore_saved_session():
            self._build_login()

    # ── ttk Style setup ─────────────────────────────────────────────────────
    def _setup_styles(self) -> None:
        style = ttk.Style(self)
        available = tuple(style.theme_names())
        preferred = ("clam", "alt", "default", "classic",
                     "xpnative", "winnative", "vista")
        selected = next(
            (name for name in preferred if name in available),
            style.theme_use(),
        )
        try:
            style.theme_use(selected)
        except Exception:
            pass
        self._active_theme = style.theme_use()

        # Global baseline — match neutral palette
        style.configure(".", background=T.BG2, foreground=T.TEXT, font=T.F_UI)
        style.configure("TFrame", background=T.BG2)
        style.configure("TLabel", background=T.BG2,
                        foreground=T.TEXT, font=T.F_UI)
        style.configure("TLabelframe",
                        background=T.BG2, borderwidth=1,
                        relief="solid", bordercolor=T.BORDER)
        style.configure("TLabelframe.Label",
                        background=T.BG2, foreground=T.TEXT2, font=T.F_SMALL)

        # Notebook — clean tab strip, no neon
        style.configure("TNotebook",
                        background=T.BG2, borderwidth=0, tabmargins=[0, 0, 0, 0])
        style.configure("TNotebook.Tab",
                        background=T.BG3, foreground=T.TEXT2,
                        font=T.F_BOLD, padding=[14, 6],
                        borderwidth=0)
        style.map("TNotebook.Tab",
                  background=[("selected", T.BG2), ("active", T.BG4)],
                  foreground=[("selected", T.ACCENT), ("active", T.TEXT)])

        # Combobox
        style.configure("TCombobox",
                        fieldbackground=T.BG4, background=T.BG4,
                        foreground=T.TEXT, arrowcolor=T.TEXT2,
                        selectbackground=T.SEL_BG, selectforeground=T.SEL_FG,
                        borderwidth=1, relief="flat")
        style.map("TCombobox",
                  fieldbackground=[("readonly", T.BG4)],
                  selectbackground=[("readonly", T.BG4)],
                  selectforeground=[("readonly", T.TEXT)])
        self.option_add("*TCombobox*Listbox.background",       T.BG4)
        self.option_add("*TCombobox*Listbox.foreground",       T.TEXT)
        self.option_add("*TCombobox*Listbox.selectBackground", T.SEL_BG)
        self.option_add("*TCombobox*Listbox.selectForeground", T.SEL_FG)
        self.option_add("*TCombobox*Listbox.font",             T.F_UI)

        # Treeview — compact, authority-aligned
        style.configure("Treeview",
                        background=T.BG4, foreground=T.TEXT,
                        fieldbackground=T.BG4,
                        rowheight=22, borderwidth=0, font=T.F_MONO)
        style.configure("Treeview.Heading",
                        background=T.HDR_BG, foreground=T.HDR_FG,
                        font=T.F_BOLD, relief="solid", borderwidth=1,
                        bordercolor=T.TEXT2, lightcolor=T.TEXT2,
                        darkcolor=T.BORDER,
                        padding=[6, 4])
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

        # Scrollbar — slim, neutral
        style.configure("Vertical.TScrollbar",
                        background=T.BG4, troughcolor=T.BG3,
                        arrowcolor=T.TEXT2, borderwidth=0)
        style.configure("Horizontal.TScrollbar",
                        background=T.BG4, troughcolor=T.BG3,
                        arrowcolor=T.TEXT2, borderwidth=0)

    # ── Utils ───────────────────────────────────────────────────────────────
    def _set_status(self, text: str) -> None:
        self.status_var.set(text)

    def _show_async_error(self, title: str, exc: Exception) -> None:
        messagebox.showerror(title, str(exc))

    # ── Async task runner ────────────────────────────────────────────────────
    def _run_async(
        self,
        task: Callable,
        *,
        message: str = "Please wait…",
        sub: str = "Communicating with server…",
        on_done: Callable | None = None,
        on_error: Callable[[Exception], None] | None = None,
        parent: tk.Tk | tk.Toplevel | None = None,
        close_before_done: bool = True,
        min_visible_ms: int = 350,
    ) -> None:
        """
        Run *task* in a background thread while showing a LoadingOverlay.

        Parameters
        ----------
        task      : zero‑arg callable → result (runs in thread)
        message   : primary label shown on the overlay
        sub       : secondary label shown on the overlay
        on_done   : called on the main thread with the task's return value
        on_error  : called on the main thread with the exception (default: messagebox)
        parent    : window to attach the overlay to (defaults to self)
        close_before_done : when False, keep the overlay visible while on_done
                            performs synchronous follow-up UI refreshes
        min_visible_ms : minimum time to keep the overlay visible, avoiding
                         flicker on very fast local operations
        """
        owner = parent or self
        overlay = LoadingOverlay(owner, message)
        overlay.set_sub(sub)
        result_q: queue.Queue = queue.Queue()
        started_at = time.perf_counter()

        def _worker() -> None:
            try:
                result_q.put(("ok", task()))
            except Exception as exc:
                result_q.put(("err", exc))

        def _handle_result(kind, value) -> None:
            if kind == "ok":
                if close_before_done:
                    overlay.close()
                try:
                    if on_done:
                        on_done(value)
                except Exception as exc:
                    overlay.close()
                    messagebox.showerror("Unexpected Error", str(exc))
                finally:
                    if not close_before_done:
                        overlay.close()
            else:
                overlay.close()
                if on_error:
                    on_error(value)
                else:
                    messagebox.showerror("Error", str(value))

        def _poll() -> None:
            try:
                kind, value = result_q.get_nowait()
            except queue.Empty:
                self.after(60, _poll)
                return
            elapsed_ms = int((time.perf_counter() - started_at) * 1000)
            remaining_ms = max(0, min_visible_ms - elapsed_ms)
            if remaining_ms:
                self.after(remaining_ms, lambda: _handle_result(kind, value))
            else:
                _handle_result(kind, value)

        threading.Thread(target=_worker, daemon=True).start()
        self.after(60, _poll)

    def _clear_container(self) -> None:
        for widget in self.container.winfo_children():
            widget.destroy()

    def _save_current_session(self) -> None:
        if not self.current_user or not self.api.token:
            return
        payload = {
            "token": self.api.token,
            "user": self.current_user,
            "baseUrl": self.api.base_url,
            "department": self.current_department_code,
            "savedAt": datetime.utcnow().isoformat(),
        }
        try:
            path = _admin_session_path()
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(json.dumps(payload, indent=2), encoding="utf-8")
        except Exception:
            pass

    def _clear_saved_session(self) -> None:
        try:
            path = _admin_session_path()
            if path.exists():
                path.unlink()
        except Exception:
            pass

    def _restore_saved_session(self) -> bool:
        try:
            path = _admin_session_path()
            if not path.exists():
                return False
            payload = json.loads(path.read_text(encoding="utf-8"))
            token = str(payload.get("token") or "").strip()
            user = payload.get("user") if isinstance(
                payload.get("user"), dict) else None
            if not token or not user:
                self._clear_saved_session()
                return False
            if str(user.get("role", "")).lower() != "admin":
                self._clear_saved_session()
                return False

            base_url = str(payload.get("baseUrl") or self.api.base_url).strip()
            if base_url:
                self.api.set_base_url(base_url)
            self.api.token = token
            self.current_user = user
            self.current_department_code = admin_department_from_user(
                user,
                str(payload.get("department") or "TECHNOLOGY_AND_DEVELOPMENT"),
            )
            self._set_status(
                f"Session restored for {user.get('name', user.get('email', 'admin'))}")
            self._build_main_ui()
            return True
        except Exception:
            self._clear_saved_session()
            return False

    def _on_window_close(self) -> None:
        self._save_current_session()
        self.destroy()

    def _show_it_access_buttons(self) -> None:
        try:
            if self.it_status_button is not None:
                self.it_status_button.pack(side="right", padx=8, pady=4)
        except Exception:
            pass

    def _hide_it_access_buttons(self) -> None:
        try:
            if self.it_status_button is not None:
                self.it_status_button.pack_forget()
        except Exception:
            pass

    # ── LOGIN SCREEN ────────────────────────────────────────────────────────
    def _build_login(self) -> None:
        self._clear_container()
        self._show_it_access_buttons()

        bg = tk.Frame(self.container, bg=T.BG)
        bg.pack(fill="both", expand=True)

        # ── Centered login card ──────────────────────────────────────────────
        card = tk.Frame(
            bg, bg=T.BG3,
            highlightthickness=1, highlightbackground=T.BORDER,
        )
        card.place(relx=0.5, rely=0.5, anchor="center", width=480)

        # Header strip — institutional blue, no emoji clutter
        header = tk.Frame(card, bg=T.ACCENT2, padx=28, pady=16)
        header.pack(fill="x")

        # App wordmark row
        wordmark = tk.Frame(header, bg=T.ACCENT2)
        wordmark.pack(anchor="w")
        logo_box = tk.Frame(wordmark, bg="#ffffff", width=28, height=28)
        logo_box.pack(side="left", padx=(0, 10))
        logo_box.pack_propagate(False)
        tk.Label(logo_box, text="T", bg="#ffffff",
                 fg=T.ACCENT2, font=("Segoe UI", 13, "bold")).pack(
            expand=True)
        tk.Label(wordmark, text="TrustNest Admin System",
                 bg=T.ACCENT2, fg="#ffffff", font=T.F_TITLE).pack(
            side="left")

        tk.Label(header,
                 text="Administration Control System — Authorized Personnel Only",
                 bg=T.ACCENT2, fg="#98b8e0", font=T.F_SMALL).pack(
            anchor="w", pady=(6, 0))

        # Body
        body = tk.Frame(card, bg=T.BG3, padx=28, pady=22)
        body.pack(fill="x")

        self.base_url_var = tk.StringVar(value=self.api.base_url)
        self.email_var = tk.StringVar()
        self.password_var = tk.StringVar()

        fields = [
            ("API Endpoint",  self.base_url_var,  False),
            ("Admin Email",   self.email_var,      False),
            ("Password",      self.password_var,   True),
        ]
        for i, (label, var, hidden) in enumerate(fields):
            tk.Label(body, text=label, bg=T.BG3,
                     fg=T.TEXT2, font=T.F_SMALL, anchor="w",
                     ).grid(row=i * 2, column=0, sticky="ew",
                            pady=(0 if i > 0 else 0, 2))
            e = _entry(body, var, show="●" if hidden else None, width=44)
            e.grid(row=i * 2 + 1, column=0, sticky="ew", pady=(0, 10))
        body.columnconfigure(0, weight=1)

        # Buttons
        btn_frame = tk.Frame(card, bg=T.BG3, padx=28, pady=4)
        btn_frame.pack(fill="x")
        _btn(btn_frame, "Sign In", self._login,
             accent=True).pack(fill="x", pady=(0, 8))
        _btn(btn_frame, "Register Admin with Access Code",
             self._open_admin_registration_window).pack(fill="x")

        # Footer
        footer = tk.Frame(card, bg=T.BG2, padx=28, pady=10)
        footer.pack(fill="x")
        tk.Label(
            footer,
            text="Employee admins are onboarded using access codes issued by "
                 "Technology & Development.",
            bg=T.BG2, fg=T.TEXT3, font=T.F_SMALL,
            wraplength=420, justify="left",
        ).pack(anchor="w")

    def _login(self) -> None:
        email = self.email_var.get().strip()
        password = self.password_var.get()
        if not email or not password:
            messagebox.showwarning(
                "Missing Fields", "Please enter admin email and password.")
            return

        custom_url = self.base_url_var.get().strip()
        if not custom_url:
            base_url = os.getenv(
                "SERVER_URL", "https://trustnest-589r.onrender.com")
            custom_url = base_url.rstrip("/")
            if not custom_url.endswith("/api"):
                custom_url = f"{custom_url}/api"
        self.api.set_base_url(custom_url)

        def _task():
            user = self.api.login(email=email, password=password)
            self._assert_admin_user(user)
            return user

        def _done(user):
            self._finish_admin_login(user)

        def _err(exc):
            if isinstance(exc, AdminOtpRequired):
                self._prompt_admin_otp(exc)
                return
            self._set_status("Login failed")
            messagebox.showerror("Login Failed", str(exc))

        self._run_async(
            _task,
            message="Signing in…",
            sub="Verifying credentials with server…",
            on_done=_done,
            on_error=_err,
            close_before_done=False,
        )

    def _assert_admin_user(self, user: dict) -> None:
        role = str(user.get("role", "")).lower()
        if role != "admin":
            self.api.token = None
            raise RuntimeError("This account is not an admin account.")

    def _finish_admin_login(self, user: dict) -> None:
        self.current_user = user
        self.current_department_code = admin_department_from_user(user)
        admin_role = str(user.get("admin_role") or "ADMIN").upper()
        self._set_status(
            f"Signed in as {user.get('name', user.get('email', 'admin'))} "
            f"({admin_role} - {admin_department_label(self.current_department_code)})")
        self._save_current_session()
        self._build_main_ui()

    def _prompt_admin_otp(self, challenge: AdminOtpRequired) -> None:
        if getattr(self, "otp_window", None) is not None and self.otp_window.winfo_exists():
            self.otp_window.lift()
            self.otp_window.focus_force()
            return

        win = tk.Toplevel(self)
        self.otp_window = win
        win.title("Verify Admin Login")
        win.geometry("440x220")
        win.minsize(400, 200)
        win.transient(self)
        win.configure(bg=T.BG)

        frame = tk.Frame(win, bg=T.BG2, padx=16, pady=14)
        frame.pack(fill="both", expand=True)

        destination = challenge.masked_email or "your admin email"
        tk.Label(frame, text="Email verification required",
                 bg=T.BG2, fg=T.TEXT, font=T.F_HEAD).pack(anchor="w")
        tk.Label(
            frame,
            text=f"Password was accepted. Enter the code sent to {destination}.",
            bg=T.BG2, fg=T.TEXT2, font=T.F_UI, wraplength=390, justify="left",
        ).pack(anchor="w", pady=(4, 10))

        otp_var = tk.StringVar()
        otp_entry = _entry(frame, otp_var, width=36)
        otp_entry.pack(anchor="w", pady=(0, 12))
        otp_entry.focus_set()

        def _submit() -> None:
            code = otp_var.get().strip()
            if not code:
                messagebox.showwarning(
                    "Missing Code", "Please enter the verification code from your email.")
                return

            def _task():
                user = self.api.verify_otp(challenge.otp_session_id, code)
                self._assert_admin_user(user)
                return user

            def _done(user):
                try:
                    win.destroy()
                except Exception:
                    pass
                self.otp_window = None
                self._finish_admin_login(user)

            def _err(exc):
                self._set_status("Login failed")
                messagebox.showerror("Login Failed", str(exc))

            self._run_async(
                _task,
                message="Verifying code…",
                sub="Completing admin sign-in…",
                on_done=_done,
                on_error=_err,
                parent=win,
                close_before_done=False,
            )

        btn_row = tk.Frame(frame, bg=T.BG2)
        btn_row.pack(fill="x")
        _btn(btn_row, "Verify Code", _submit, accent=True).pack(side="left")
        _btn(btn_row, "Cancel", lambda: (win.destroy(), setattr(self, "otp_window", None)),
             small=True).pack(side="right")
        win.bind("<Return>", lambda _event: _submit())
        win.protocol("WM_DELETE_WINDOW", lambda: (win.destroy(), setattr(self, "otp_window", None)))

    # ── ADMIN REGISTRATION WINDOW ───────────────────────────────────────────
    def _close_admin_registration_window(self) -> None:
        if self.register_window is not None:
            try:
                self.register_window.destroy()
            except Exception:
                pass
        self.register_window = None

    # ── IT Department panel (desktop-only helper) ─────────────────────────
    def _open_it_login(self) -> None:
        if self.it_login_window is not None and self.it_login_window.winfo_exists():
            self.it_login_window.lift()
            self.it_login_window.focus_force()
            return

        win = tk.Toplevel(self)
        self.it_login_window = win
        win.title("IT Department — Login")
        win.geometry("420x180")
        win.minsize(380, 160)
        win.transient(self)
        win.configure(bg=T.BG)

        frame = tk.Frame(win, bg=T.BG2, padx=14, pady=12)
        frame.pack(fill="both", expand=True)

        tk.Label(frame, text="IT Department Login",
                 bg=T.BG2, fg=T.TEXT, font=T.F_HEAD).pack(anchor="w")
        tk.Label(frame, text="Enter IT password to access code generators.",
                 bg=T.BG2, fg=T.TEXT2, font=T.F_UI).pack(anchor="w", pady=(0, 8))

        self.it_password_var = tk.StringVar()
        _entry(frame, self.it_password_var, show="●",
               width=36).pack(anchor="w", pady=(6, 10))

        btn_row = tk.Frame(frame, bg=T.BG2)
        btn_row.pack(fill="x")
        _btn(btn_row, "Unlock", lambda: self._it_login_submit(),
             accent=True).pack(side="left")
        _btn(btn_row, "Cancel", lambda: (win.destroy(), setattr(
            self, 'it_login_window', None)), small=True).pack(side="right")

    def _it_login_submit(self) -> None:
        pwd = getattr(self, "it_password_var", tk.StringVar()).get().strip()
        if not pwd:
            messagebox.showwarning(
                "Missing Password", "Please enter the IT password.")
            return
        configured_password = _configured_it_password()
        if not configured_password:
            messagebox.showerror(
                "IT Password Not Configured",
                f"Set {IT_DEPT_PASSWORD_ENV} before using the IT Department panel.")
            return
        if pwd != configured_password:
            messagebox.showerror("Access Denied", "Invalid IT password.")
            return

        win = self.it_login_window

        def _task():
            it_email = os.getenv("IT_SERVICE_EMAIL", "").strip()
            it_pass = os.getenv("IT_SERVICE_PASSWORD", "").strip()
            if self.api.token is None and it_email and it_pass:
                try:
                    self.api.login(email=it_email, password=it_pass)
                except Exception:
                    pass
            return None

        def _done(_):
            self.it_unlocked = True
            self.it_unlocked_password = pwd
            if win is not None:
                try:
                    win.destroy()
                except Exception:
                    pass
            self.it_login_window = None
            self._open_it_panel()

        self._run_async(
            _task,
            message="Unlocking IT Department…",
            sub="Authenticating IT credentials…",
            on_done=_done,
            close_before_done=False,
        )

    def _open_it_panel(self) -> None:
        if self.it_panel_window is not None and self.it_panel_window.winfo_exists():
            self.it_panel_window.lift()
            self.it_panel_window.focus_force()
            return

        win = tk.Toplevel(self)
        self.it_panel_window = win
        win.title("IT Department — Generators")
        win.geometry("520x320")
        win.minsize(460, 260)
        win.transient(self)
        win.configure(bg=T.BG)

        root = tk.Frame(win, bg=T.BG2, padx=16, pady=12)
        root.pack(fill="both", expand=True)

        tk.Label(root, text="IT Department — Code Generators",
                 bg=T.BG2, fg=T.TEXT, font=T.F_HEAD).pack(anchor="w")
        tk.Label(root, text="Generate Access Codes (10 digits) and Employee IDs (6 digits).",
                 bg=T.BG2, fg=T.TEXT2, font=T.F_UI).pack(anchor="w", pady=(0, 8))

        # Department selector (so IT can choose which department the code is assigned to)
        tk.Label(root, text="Department", bg=T.BG2,
                 fg=T.TEXT2, font=T.F_UI).pack(anchor="w", pady=(4, 2))
        dept_row = tk.Frame(root, bg=T.BG2)
        dept_row.pack(fill="x", pady=(0, 8))
        self.it_department_combo = _combo(
            dept_row, self.it_department_var, self.ACCESS_CODE_DEPARTMENT_OPTIONS, width=48)
        self.it_department_combo.pack(side="left", fill="x", expand=True)

        # Access code generator
        ac_frame = tk.Frame(root, bg=T.BG3, padx=12, pady=10)
        ac_frame.pack(fill="x", pady=(6, 8))
        tk.Label(ac_frame, text="Access Code", bg=T.BG3,
                 fg=T.TEXT2, font=T.F_UI).pack(anchor="w")
        tk.Label(ac_frame, textvariable=self.it_last_access_code_var, bg=T.BG3, fg=T.SUCCESS, font=T.F_MONO,
                 wraplength=420, justify="left").pack(anchor="w", pady=(6, 6))
        row = tk.Frame(ac_frame, bg=T.BG3)
        row.pack(fill="x")
        _btn(row, "Generate Access Code",
             lambda: self._generate_access_code()).pack(side="left")
        _btn(row, "Copy", lambda: self._it_copy_to_clipboard(
            self.it_last_access_code_var.get()), small=True).pack(side="left", padx=(8, 0))

        # Employee ID generator
        ei_frame = tk.Frame(root, bg=T.BG3, padx=12, pady=10)
        ei_frame.pack(fill="x", pady=(6, 8))
        tk.Label(ei_frame, text="Employee ID", bg=T.BG3,
                 fg=T.TEXT2, font=T.F_UI).pack(anchor="w")
        tk.Label(ei_frame, textvariable=self.it_last_employee_id_var, bg=T.BG3, fg=T.ACCENT2, font=T.F_MONO,
                 wraplength=420, justify="left").pack(anchor="w", pady=(6, 6))
        row2 = tk.Frame(ei_frame, bg=T.BG3)
        row2.pack(fill="x")
        _btn(row2, "Generate Employee ID",
             lambda: self._generate_employee_id()).pack(side="left")
        _btn(row2, "Copy", lambda: self._it_copy_to_clipboard(
            self.it_last_employee_id_var.get()), small=True).pack(side="left", padx=(8, 0))

        # Close
        _btn(root, "Close", lambda: (win.destroy(), setattr(
            self, 'it_panel_window', None)), small=True).pack(anchor="e", pady=(10, 0))

    def _generate_access_code(self) -> None:
        dept = self.it_department_var.get() if hasattr(self, "it_department_var") else ""
        if not dept:
            messagebox.showwarning("Missing Department",
                                   "Please select a department first.")
            return

        panel = self.it_panel_window

        def _task():
            if self.api.token is not None:
                return self.api.generate_admin_code(
                    admin_role="ADMIN",
                    department=dept,
                    expires_hours=168,
                    generate_employee_id=True,
                )
            else:
                return self.api.generate_admin_code_it(
                    it_password=self.it_unlocked_password,
                    department=dept,
                    admin_role="ADMIN",
                    expires_hours=168,
                    generate_employee_id=True,
                )

        def _done(payload):
            access_code = payload.get("accessCode", "")
            employee_id = payload.get("assignedEmployeeId", "")
            if access_code:
                self.it_last_access_code_var.set(access_code)
                self.it_last_employee_id_var.set(
                    employee_id or "(Not generated)")
                self._set_status(
                    f"IT: Generated access code for {dept} (valid 7 days, saved to server)")
                messagebox.showinfo(
                    "Code Generated Successfully",
                    f"✓ Access Code: {access_code}\n"
                    f"✓ Employee ID: {employee_id or '(Not generated)'}\n"
                    f"✓ Department: {dept}\n\n"
                    f"Code is saved to the server. Share securely. Expires in 7 days.",
                )
            else:
                messagebox.showerror(
                    "Code Generation Failed",
                    "No access code was returned from the server.",
                )

        def _err(exc):
            msg = str(exc)
            if "Cannot POST" in msg or "404" in msg or "<!DOCTYPE" in msg.upper():
                messagebox.showerror(
                    "Server Not Updated",
                    "The server does not support IT-password code generation yet.\n\n"
                    "Please sign in first, then open the IT Department panel.",
                )
            else:
                messagebox.showerror(
                    "Error", f"Failed to generate access code: {msg}")

        self._run_async(
            _task,
            message="Generating Access Code…",
            sub="Requesting a new code from the server…",
            on_done=_done,
            on_error=_err,
            parent=panel or self,
        )

    def _generate_employee_id(self) -> None:
        # Employee ID is now generated by the backend when creating an access code
        # with generateEmployeeId=true. This method is kept for UI compatibility.
        messagebox.showinfo(
            "Employee ID Generation",
            "Employee IDs are automatically generated and assigned when you generate an Access Code. "
            "The Employee ID will appear next to the Access Code above."
        )
        self._set_status("Employee IDs are auto-generated with Access Codes")

    def _it_copy_to_clipboard(self, text: str) -> None:
        if not text:
            messagebox.showwarning(
                "Nothing to copy", "There is no generated value to copy.")
            return
        try:
            self.clipboard_clear()
            self.clipboard_append(str(text))
            messagebox.showinfo("Copied", "Value copied to clipboard.")
        except Exception:
            messagebox.showwarning(
                "Copy Failed", "Could not copy to clipboard.")

    def _open_admin_registration_window(self) -> None:
        self._show_it_access_buttons()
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
                 text="Employees register with Technology & Development-issued access codes.",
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

        form = tk.Frame(root, bg=T.BG2, padx=14, pady=14)
        form.pack(fill="both", expand=True)

        self.invite_name_var = tk.StringVar()
        self.invite_email_var = tk.StringVar()
        self.invite_password_var = tk.StringVar()
        self.invite_confirm_password_var = tk.StringVar()
        self.invite_employee_id_var = tk.StringVar()
        self.invite_department_var = tk.StringVar(
            value=self.ACCESS_CODE_DEPARTMENT_OPTIONS[0])
        self.invite_code_var = tk.StringVar()
        self.invite_birthdate_var = tk.StringVar()
        self.invite_age_var = tk.StringVar()
        self.invite_sex_var = tk.StringVar(value="Male")
        self.invite_full_address_var = tk.StringVar()

        tk.Label(form,
                 text="Access codes are generated by Technology & Development access control.",
                 bg=T.BG2, fg=T.WARNING, font=T.F_SMALL
                 ).grid(row=0, column=0, columnspan=2, sticky="w", pady=(0, 12))

        fields = [
            ("Full Name", self.invite_name_var, False),
            ("Company Email", self.invite_email_var, False),
            ("Password", self.invite_password_var, True),
            ("Confirm Password", self.invite_confirm_password_var, True),
            ("Employee ID", self.invite_employee_id_var, False),
            ("Access Code", self.invite_code_var, False),
        ]
        row = 1
        for lbl, var, hidden in fields:
            tk.Label(form, text=lbl, bg=T.BG2,
                     fg=T.TEXT2, font=T.F_UI
                     ).grid(row=row, column=0, sticky="w", pady=5, padx=(0, 12))
            _entry(form, var, show="●" if hidden else None, width=40
                   ).grid(row=row, column=1, sticky="ew", pady=5)
            row += 1

        tk.Label(form, text="Department", bg=T.BG2,
                 fg=T.TEXT2, font=T.F_UI
                 ).grid(row=row, column=0, sticky="w", pady=5, padx=(0, 12))
        self.invite_department_combo = _combo(
            form, self.invite_department_var, self.ACCESS_CODE_DEPARTMENT_OPTIONS, width=38
        )
        self.invite_department_combo.grid(
            row=row, column=1, sticky="ew", pady=5)
        row += 1

        # Additional required qualifications
        tk.Label(form, text="Birthdate (YYYY-MM-DD)", bg=T.BG2,
                 fg=T.TEXT2, font=T.F_UI
                 ).grid(row=row, column=0, sticky="w", pady=5, padx=(0, 12))
        _entry(form, self.invite_birthdate_var, width=40).grid(
            row=row, column=1, sticky="ew", pady=5)
        row += 1
        tk.Label(form, text="Age", bg=T.BG2,
                 fg=T.TEXT2, font=T.F_UI
                 ).grid(row=row, column=0, sticky="w", pady=5, padx=(0, 12))
        _entry(form, self.invite_age_var, width=40).grid(
            row=row, column=1, sticky="ew", pady=5)
        row += 1
        tk.Label(form, text="Sex", bg=T.BG2,
                 fg=T.TEXT2, font=T.F_UI
                 ).grid(row=row, column=0, sticky="w", pady=5, padx=(0, 12))
        _combo(form, self.invite_sex_var, ["Male", "Female", "Other"], width=38).grid(
            row=row, column=1, sticky="ew", pady=5)
        row += 1
        tk.Label(form, text="Full Address", bg=T.BG2,
                 fg=T.TEXT2, font=T.F_UI
                 ).grid(row=row, column=0, sticky="w", pady=5, padx=(0, 12))
        _entry(form, self.invite_full_address_var, width=40).grid(
            row=row, column=1, sticky="ew", pady=5)
        row += 1

        form.columnconfigure(1, weight=1)
        _btn(form, "  Register with Access Code  ",
             self._submit_invite_registration, accent=True
             ).grid(row=row, column=0, columnspan=2, sticky="ew", pady=(16, 0))

    @staticmethod
    def _validate_admin_passwords(pw: str, confirm: str) -> str:
        if len(pw) < 10:
            return "Password must be at least 10 characters."
        if pw != confirm:
            return "Passwords do not match."
        return ""

    def _submit_invite_registration(self) -> None:
        name = self.invite_name_var.get().strip()
        email = self.invite_email_var.get().strip()
        password = self.invite_password_var.get()
        confirm_password = self.invite_confirm_password_var.get()
        employee_id = self.invite_employee_id_var.get().strip()
        department = self.invite_department_var.get().strip()
        invite_code = self.invite_code_var.get().strip()
        birthdate = self.invite_birthdate_var.get().strip()
        age = self.invite_age_var.get().strip()
        sex = self.invite_sex_var.get().strip()
        full_address = self.invite_full_address_var.get().strip()

        if not name or not email or not password or not department or not invite_code or not employee_id or not birthdate or not age or not sex or not full_address:
            messagebox.showwarning(
                "Missing Fields", "Please complete required access registration fields.")
            return
        err = self._validate_admin_passwords(password, confirm_password)
        if err:
            messagebox.showwarning("Invalid Password", err)
            return

        # Validate employee ID (6 digits) and access code (10 digits)
        if not re.fullmatch(r"\d{6}", employee_id):
            messagebox.showwarning(
                "Invalid Employee ID", "Employee ID must be a 6-digit number assigned by IT.")
            return
        if not re.fullmatch(r"\d{10}", invite_code):
            messagebox.showwarning(
                "Invalid Access Code", "Access Code must be a 10-digit numeric code provided by IT.")
            return

        # Validate birthdate, age, sex, full address
        if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", birthdate):
            messagebox.showwarning("Invalid Birthdate",
                                   "Birthdate must be in YYYY-MM-DD format.")
            return
        try:
            bd = datetime.fromisoformat(birthdate)
        except Exception:
            messagebox.showwarning(
                "Invalid Birthdate", "Birthdate must be a valid date (YYYY-MM-DD).")
            return
        try:
            age_int = int(age)
        except Exception:
            messagebox.showwarning(
                "Invalid Age", "Age must be a valid integer.")
            return
        today = datetime.now()
        calc_age = today.year - bd.year - \
            ((today.month, today.day) < (bd.month, bd.day))
        if age_int != calc_age or age_int < 18:
            messagebox.showwarning(
                "Invalid Age", "Age must match birthdate and be at least 18.")
            return
        if sex.lower() not in ("male", "female", "other"):
            messagebox.showwarning(
                "Invalid Sex", "Sex must be Male, Female, or Other.")
            return
        if len(full_address) < 8:
            messagebox.showwarning(
                "Invalid Address", "Please provide a full mailing address.")
            return

        self.api.set_base_url(
            self.admin_reg_base_url_var.get().strip() or
            (os.getenv("SERVER_URL", "https://trustnest-589r.onrender.com").rstrip("/") +
             ("" if os.getenv("SERVER_URL", "").endswith("/api") else "/api"))
        )

        reg_win = self.register_window

        def _task():
            return self.api.register_admin_with_invite(
                name=name, email=email, password=password,
                employee_id=employee_id, department=department,
                invite_code=invite_code,
                birthdate=birthdate, age=age_int, sex=sex, full_address=full_address,
            )

        def _done(user):
            self.current_user = user
            self.current_department_code = admin_department_from_user(user)
            self._close_admin_registration_window()
            admin_role = str(user.get("admin_role")
                             or "ADMIN").upper()
            self._set_status(
                f"Admin registered: {user.get('email')} "
                f"({admin_role} - {admin_department_label(self.current_department_code)})")
            self._save_current_session()
            self._build_main_ui()

        def _err(exc):
            self._set_status("Admin access registration failed")
            messagebox.showerror("Registration Failed", str(exc))

        self._run_async(
            _task,
            message="Registering Admin Account…",
            sub="Verifying access code and submitting registration…",
            on_done=_done,
            on_error=_err,
            parent=reg_win or self,
            close_before_done=False,
        )

    def _logout(self) -> None:
        def _task():
            return None   # no network call needed; just a brief pause for UX

        def _done(_):
            self.api.token = None
            self.current_user = None
            self._clear_saved_session()
            self.current_department_code = "TECHNOLOGY_AND_DEVELOPMENT"
            self.orders_by_id.clear()
            self.disputes_by_id.clear()
            self.users_by_id.clear()
            self.admin_members_by_id.clear()
            self.invites_by_id.clear()
            self.product_category_summary.clear()
            self.buyer_support_summary_data.clear()
            self.buyer_support_cases_by_id.clear()
            self.payments_finance_summary_data.clear()
            self.finance_orders_by_id.clear()
            self._close_admin_registration_window()
            self._build_login()
            self._set_status("Signed out")

        self._run_async(
            _task,
            message="Signing Out...",
            sub="Clearing session data...",
            on_done=_done,
            close_before_done=False,
        )

    # ── MAIN UI ─────────────────────────────────────────────────────────────
    def _current_admin_role(self) -> str:
        if not self.current_user:
            return "ADMIN"
        return str(self.current_user.get("admin_role") or "ADMIN").upper()

    def _current_department(self) -> str:
        if self.current_user:
            self.current_department_code = admin_department_from_user(
                self.current_user, self.current_department_code)
        return self.current_department_code

    def _has_full_admin_control(self) -> bool:
        return True

    def _department_profile(self) -> dict:
        dept = self._current_department()
        profile = self.DEPARTMENT_PROFILES.get(dept)
        if profile:
            return profile
        title = ADMIN_DEPARTMENT_LABELS.get(dept, admin_department_label(dept))
        return {
            "title": title,
            "purpose": (
                "Use this administration dashboard for assigned objectives, "
                "daily checks, and TrustNest admin coordination."
            ),
            "objectives": [
                (
                    "Administration Process",
                    [
                        "Review platform and seller activity.",
                        "Use functional tabs for customer, seller, order, or dispute checks.",
                        "Coordinate platform access control and moderation.",
                    ],
                )
            ],
        }

    def _visible_department_tabs(self) -> set[str]:
        return {
            "platform_dashboard",
            "orders",
            "disputes",
            "users",
            "seller_management",
            "payments_finance",
            "logistics",
            "product_category",
            "buyer_support",
            "admin_team",
        }

    def _department_user_role_scope(self) -> str | None:
        return None

    def _department_user_role_values(self) -> list[str]:
        return self.USER_ROLE_OPTIONS

    def _department_users_tab_label(self) -> str:
        return "Users"

    def _reset_view_refs(self) -> None:
        self.metric_vars = {}
        self.product_metric_vars = {}
        self.buyer_support_metric_vars = {}
        self.finance_metric_vars = {}
        self.dashboard_tab = None
        self.department_dashboard_tab = None
        self.product_category_dashboard_tab = None
        self.orders_tab = None
        self.disputes_tab = None
        self.users_tab = None
        self.admin_team_tab = None
        self.recent_orders_list = None
        self.recent_disputes_list = None
        self.product_category_list = None
        self.product_recent_list = None
        self.product_category_error_var = None
        self.product_review_tree = None
        self.seller_onboarding_tree = None
        self.seller_performance_tree = None
        self.verifications_by_seller_id = {}
        self.seller_actions_list = None
        self.buyer_support_cases_tree = None
        self.buyer_inquiries_tree = None
        self.buyer_returns_tree = None
        self.buyer_feedback_list = None
        self.buyer_feedback_tree = None
        self.buyer_support_action_log = None
        self.buyer_support_error_var = None
        self.finance_escrow_tree = None
        self.finance_payout_tree = None
        self.finance_risk_tree = None
        self.finance_report_list = None
        self.finance_error_var = None
        self.orders_tree = None
        self.disputes_tree = None
        self.users_tree = None
        self.admin_members_tree = None
        self.admin_invites_tree = None
        self.logistics_orders_tree = None
        self.logistics_dashboard_error_var = None
        self.marketing_campaigns_tree = None
        self.marketing_report_list = None
        self.marketing_error_var = None
        self.marketing_selected_var = None
        self.marketing_items_by_id = {}
        self.marketing_metric_vars = {}
        self.legal_compliance_tree = None
        self.legal_report_list = None
        self.legal_error_var = None
        self.legal_selected_var = None
        self.legal_items_by_id = {}
        self.legal_metric_vars = {}

    def _build_main_ui(self) -> None:
        self._hide_it_access_buttons()
        self._clear_container()
        self._reset_view_refs()
        self.main_frame = tk.Frame(self.container, bg=T.BG)
        self.main_frame.pack(fill="both", expand=True)
        dept_label = admin_department_label(self._current_department())
        user_name = (self.current_user or {}).get("name", "Admin")
        user_email = (self.current_user or {}).get("email", "")
        admin_role = self._current_admin_role()

        # ── Top header bar ───────────────────────────────────────────────────
        topbar = tk.Frame(
            self.main_frame, bg=T.BG2,
            highlightthickness=1, highlightbackground=T.BORDER,
        )
        topbar.pack(fill="x")

        # Left — wordmark + department badge
        left = tk.Frame(topbar, bg=T.BG2)
        left.pack(side="left", padx=(12, 0), pady=8)

        # Logo box
        logo_box = tk.Frame(left, bg=T.ACCENT2, width=24, height=24)
        logo_box.pack(side="left", padx=(0, 8))
        logo_box.pack_propagate(False)
        tk.Label(logo_box, text="T", bg=T.ACCENT2,
                 fg="#ffffff", font=("Segoe UI", 10, "bold")).pack(expand=True)

        tk.Label(left, text="TrustNest",
                 bg=T.BG2, fg=T.TEXT, font=T.F_BOLD).pack(side="left")
        tk.Label(left, text="  Admin Control Center",
                 bg=T.BG2, fg=T.TEXT2, font=T.F_UI).pack(side="left")

        # Department badge
        sep = tk.Frame(left, bg=T.BORDER, width=1, height=18)
        sep.pack(side="left", padx=12)
        badge_bg = tk.Frame(
            left, bg=T.BG4,
            highlightthickness=1, highlightbackground=T.BORDER,
        )
        badge_bg.pack(side="left")
        tk.Label(badge_bg, text="  ADMIN  ",
                 bg=T.BG4, fg=T.ACCENT, font=T.F_SMALL,
                 pady=3).pack()

        # Right — user identity + actions
        right = tk.Frame(topbar, bg=T.BG2)
        right.pack(side="right", padx=12, pady=6)

        _btn(right, "Sign Out", self._logout,
             danger=True, small=True).pack(side="right", padx=(6, 0))
        _btn(right, "Refresh All", self._refresh_all,
             accent=True, small=True).pack(side="right", padx=(0, 4))

        # User info block
        info_sep = tk.Frame(right, bg=T.BORDER, width=1, height=22)
        info_sep.pack(side="right", padx=10)
        info = tk.Frame(right, bg=T.BG2)
        info.pack(side="right")
        tk.Label(info, text=user_name,
                 bg=T.BG2, fg=T.TEXT, font=T.F_BOLD, anchor="e").pack(anchor="e")
        tk.Label(info, text=f"{admin_role}",
                 bg=T.BG2, fg=T.TEXT2, font=T.F_SMALL, anchor="e").pack(anchor="e")

        # ── Notebook ─────────────────────────────────────────────────────────
        self.notebook = ttk.Notebook(self.main_frame)
        self.notebook.pack(fill="both", expand=True, padx=4, pady=(2, 4))

        self._build_dashboard_tab()
        self._build_orders_tab()
        self._build_disputes_tab()
        self._build_users_tab()
        self._build_seller_management_dashboard_tab()
        self._build_payments_finance_dashboard_tab()
        self._build_logistics_dashboard_tab()
        self._build_product_category_dashboard_tab()
        self._build_buyer_support_dashboard_tab()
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
            "admins":                 tk.StringVar(value="—"),
            "totalOrders":            tk.StringVar(value="—"),
            "activeOrders":           tk.StringVar(value="—"),
            "openDisputes":           tk.StringVar(value="—"),
            "pendingAccountDeletions": tk.StringVar(value="—"),
        }

        metric_defs = [
            ("Buyers",              "buyers",                  T.ACCENT),
            ("Business Sellers",    "businessSellers",         T.ACCENT),
            ("Admins",              "admins",                  T.SUCCESS),
            ("Total Orders",        "totalOrders",             T.TEXT),
            ("Active Orders",       "activeOrders",            T.WARNING),
            ("Open Disputes",       "openDisputes",            T.DANGER),
            ("Pending Deletions",   "pendingAccountDeletions", T.TEXT2),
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

        recent_list_specs: tuple[tuple[Literal["left", "right"], str, str], ...] = (
            ("left",  "Recent Orders",   "recent_orders_list"),
            ("right", "Recent Disputes", "recent_disputes_list"),
        )
        for side, title, attr in recent_list_specs:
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
    def _build_department_dashboard_tab(self) -> None:
        if self._current_department() == "PRODUCT_AND_CATEGORY_MANAGEMENT":
            self._build_product_category_dashboard_tab()
            return
        if self._current_department() == "SELLER_MANAGEMENT_AND_VENDOR_RELATIONS":
            self._build_seller_management_dashboard_tab()
            return
        if self._current_department() == "BUYER_SUPPORT_AND_CUSTOMER_SERVICE":
            self._build_buyer_support_dashboard_tab()
            return
        if self._current_department() == "PAYMENTS_AND_FINANCE":
            self._build_payments_finance_dashboard_tab()
            return
        if self._current_department() == "LOGISTICS_AND_FULFILLMENT":
            self._build_logistics_dashboard_tab()
            return
        if self._current_department() == "MARKETING_AND_GROWTH":
            self._build_marketing_dashboard_tab()
            return
        if self._current_department() == "LEGAL_AND_COMPLIANCE":
            self._build_legal_dashboard_tab()
            return

        profile = self._department_profile()
        tab = tk.Frame(self.notebook, bg=T.BG2, padx=14, pady=14)
        self.notebook.add(tab, text="  Dashboard  ")
        self.department_dashboard_tab = tab

        header = _card(tab)
        header.pack(fill="x", pady=(0, 12))
        header_inner = tk.Frame(header, bg=T.BG3, padx=16, pady=14)
        header_inner.pack(fill="x")
        tk.Label(header_inner, text=profile["title"], bg=T.BG3,
                 fg=T.TEXT, font=T.F_TITLE).pack(anchor="w")
        tk.Label(header_inner, text=profile["purpose"], bg=T.BG3,
                 fg=T.TEXT2, font=T.F_UI, wraplength=980,
                 justify="left").pack(anchor="w", pady=(4, 0))
        tk.Label(header_inner,
                 text=f"Role: {self._current_admin_role()}",
                 bg=T.BG3, fg=T.TEXT3, font=T.F_SMALL).pack(anchor="w", pady=(6, 0))

        body = tk.Frame(tab, bg=T.BG2)
        body.pack(fill="both", expand=True)
        _section_label(body, "Department Objectives").pack(
            fill="x", pady=(0, 8))
        for title, steps in profile.get("objectives", []):
            card = _card(body)
            card.pack(fill="x", pady=(0, 6))
            inner = tk.Frame(card, bg=T.BG3, padx=14, pady=10)
            inner.pack(fill="x")
            tk.Label(inner, text=title, bg=T.BG3, fg=T.TEXT,
                     font=T.F_BOLD).pack(anchor="w")
            for step in steps:
                step_row = tk.Frame(inner, bg=T.BG3)
                step_row.pack(fill="x", pady=(3, 0))
                tk.Label(step_row, text="→", bg=T.BG3,
                         fg=T.ACCENT, font=T.F_SMALL).pack(side="left", padx=(0, 6))
                tk.Label(step_row, text=step, bg=T.BG3,
                         fg=T.TEXT2, font=T.F_UI, wraplength=1040,
                         justify="left").pack(side="left", anchor="w")
            action = self._seller_department_action(title)
            if action:
                action_text, action_command = action
                action_row = tk.Frame(inner, bg=T.BG3)
                action_row.pack(fill="x", pady=(8, 0))
                _btn(action_row, action_text, action_command,
                     accent=True, small=True).pack(anchor="w")

    def _seller_department_action(self, title: str):
        if self._current_department() != "SELLER_MANAGEMENT_AND_VENDOR_RELATIONS":
            return None
        actions = {
            "Onboarding Verification": ("Onboard Sellers", self._open_seller_users_view),
            "Training & Guidelines": ("Train Sellers", self._open_seller_users_view),
            "Dispute Handling": ("Handle Disputes", self._open_seller_disputes_view),
            "Performance Monitoring": ("Monitor Sellers", self._open_seller_users_view),
            "Relationship Building": ("Support Sellers", self._open_seller_users_view),
        }
        return actions.get(title)

    def _open_seller_users_view(self) -> None:
        if self.users_tab is None:
            messagebox.showwarning(
                "Unavailable", "Users are not available for this department.")
            return
        self.notebook.select(self.users_tab)
        self.users_filter_role.set("seller")
        self.users_filter_seller_type.set("ALL")
        self.users_include_deleted.set(False)
        self.refresh_users()

    def _open_seller_disputes_view(self) -> None:
        if self.disputes_tab is None:
            messagebox.showwarning(
                "Unavailable", "Disputes are not available for this department.")
            return
        self.notebook.select(self.disputes_tab)
        self.disputes_filter_status.set("ALL")
        self.refresh_disputes()

    def _build_seller_management_dashboard_tab(self) -> None:
        tab = tk.Frame(self.notebook, bg=T.BG2, padx=12, pady=12)
        self.notebook.add(tab, text="  Seller Management  ")
        self.department_dashboard_tab = tab

        header = _card(tab)
        header.pack(fill="x", pady=(0, 10))
        header_inner = tk.Frame(header, bg=T.BG3, padx=14, pady=10)
        header_inner.pack(fill="x")
        tk.Label(header_inner, text="Seller Management & Vendor Relations",
                 bg=T.BG3, fg=T.TEXT, font=T.F_TITLE).pack(anchor="w")
        tk.Label(
            header_inner,
            text="Manage seller verification, listing approval, training, dispute mediation, performance review, warnings, penalties, and support follow-ups.",
            bg=T.BG3, fg=T.TEXT2, font=T.F_UI, wraplength=1120,
            justify="left",
        ).pack(anchor="w", pady=(4, 0))

        split = tk.Frame(tab, bg=T.BG2)
        split.pack(fill="both", expand=True)

        left = tk.Frame(split, bg=T.BG2)
        left.pack(side="left", fill="both", expand=True, padx=(0, 6))
        right = tk.Frame(split, bg=T.BG2)
        right.pack(side="right", fill="both", expand=True, padx=(6, 0))

        _section_label(left, "Onboarding & Verification Queue").pack(
            fill="x", pady=(0, 6))
        onboarding_wrap, onboarding_tree = _dark_tree(
            left,
            columns=("id", "name", "type", "proof",
                     "missing", "verified", "listing"),
            headings_cfg=[
                ("id", "Seller ID", 150),
                ("name", "Seller", 170),
                ("type", "Type", 90),
                ("proof", "Proof", 90),
                ("missing", "Missing", 160),
                ("verified", "Verified", 80),
                ("listing", "Can List", 80),
            ],
            height=9,
        )
        self.seller_onboarding_tree = onboarding_tree
        onboarding_wrap.pack(fill="both", expand=True)
        onboarding_tree.bind("<<TreeviewSelect>>", self._on_select_seller)

        verify_actions = _card(left)
        verify_actions.pack(fill="x", pady=(8, 10))
        verify_inner = tk.Frame(verify_actions, bg=T.BG3, padx=10, pady=8)
        verify_inner.pack(fill="x")
        self.selected_seller_var = tk.StringVar(value="No seller selected")
        tk.Label(verify_inner, textvariable=self.selected_seller_var,
                 bg=T.BG3, fg=T.ACCENT, font=T.F_MONO).pack(anchor="w", pady=(0, 6))
        row = tk.Frame(verify_inner, bg=T.BG3)
        row.pack(fill="x")
        _btn(row, "Approve For Listing", self.approve_selected_seller,
             accent=True, small=True).pack(side="left", padx=(0, 8))
        _btn(row, "Send Back For Review", self.send_selected_seller_back,
             danger=True, small=True).pack(side="left", padx=(0, 8))
        _btn(row, "Refresh Sellers", self.refresh_seller_management,
             small=True).pack(side="left")

        _section_label(left, "Training, Warnings, Penalties & Support").pack(
            fill="x", pady=(0, 6))
        action_card = _card(left)
        action_card.pack(fill="x")
        action_inner = tk.Frame(action_card, bg=T.BG3, padx=10, pady=8)
        action_inner.pack(fill="x")
        tk.Label(action_inner, text="Action Note", bg=T.BG3,
                 fg=T.TEXT2, font=T.F_UI).pack(anchor="w")
        self.seller_action_note_var = tk.StringVar()
        _entry(action_inner, self.seller_action_note_var,
               width=80).pack(fill="x", pady=(4, 8))
        action_row = tk.Frame(action_inner, bg=T.BG3)
        action_row.pack(fill="x")
        _btn(action_row, "Record Training", lambda: self.record_seller_action("TRAINING_PROVIDED"),
             accent=True, small=True).pack(side="left", padx=(0, 6))
        _btn(action_row, "Support Note", lambda: self.record_seller_action("SUPPORT_NOTE"),
             small=True).pack(side="left", padx=(0, 6))
        _btn(action_row, "Issue Warning", lambda: self.record_seller_action("WARNING_ISSUED"),
             small=True).pack(side="left", padx=(0, 6))
        _btn(action_row, "Apply Penalty", lambda: self.record_seller_action("PENALTY_APPLIED"),
             danger=True, small=True).pack(side="left")

        _section_label(right, "Performance Monitoring").pack(
            fill="x", pady=(0, 6))
        performance_wrap, performance_tree = _dark_tree(
            right,
            columns=("id", "name", "type", "verified",
                     "listing", "rating", "orders", "risk"),
            headings_cfg=[
                ("id", "Seller ID", 130),
                ("name", "Seller", 150),
                ("type", "Type", 80),
                ("verified", "Verified", 75),
                ("listing", "Can List", 75),
                ("rating", "Rating", 65),
                ("orders", "Orders", 65),
                ("risk", "Review Signal", 130),
            ],
            height=12,
        )
        self.seller_performance_tree = performance_tree
        performance_wrap.pack(fill="both", expand=True)
        performance_tree.bind("<<TreeviewSelect>>", self._on_select_seller)

        _section_label(right, "Dispute & Relationship Work").pack(
            fill="x", pady=(10, 6))
        relation_card = _card(right)
        relation_card.pack(fill="x")
        relation_inner = tk.Frame(relation_card, bg=T.BG3, padx=10, pady=8)
        relation_inner.pack(fill="x")
        _btn(relation_inner, "Open Dispute Mediation", self._open_seller_disputes_view,
             accent=True, small=True).pack(side="left", padx=(0, 8))
        _btn(relation_inner, "Open Seller Records", self._open_seller_users_view,
             small=True).pack(side="left")

        _section_label(right, "Session Action Log").pack(
            fill="x", pady=(10, 6))
        log_card = _card(right)
        log_card.pack(fill="both", expand=True)
        log_inner = tk.Frame(log_card, bg=T.BG3, padx=8, pady=8)
        log_inner.pack(fill="both", expand=True)
        self.seller_actions_list = _listbox(log_inner, height=7)
        self.seller_actions_list.pack(fill="both", expand=True)

    def _seller_row_values(self, item: dict) -> tuple[tuple, tuple]:
        rating = float(item.get("avgRating") or 0)
        orders = int(item.get("totalOrders") or 0)
        verified = "Yes" if item.get("isVerified") else "No"
        can_list = "Yes" if item.get("sellerCanSell") else "No"
        proof_parts = []
        if item.get("hasGovernmentId"):
            proof_parts.append("ID")
        if item.get("hasBusinessRegistration"):
            proof_parts.append("Reg")
        proof = "/".join(proof_parts) if proof_parts else "Missing"
        missing_items = item.get("onboardingMissing") or []
        missing = ", ".join(missing_items[:2])
        if len(missing_items) > 2:
            missing = f"{missing}, +{len(missing_items) - 2}"
        if not missing:
            missing = "-"
        if not item.get("isVerified") or not item.get("sellerCanSell"):
            risk = "Onboarding review"
        elif rating and rating < 3:
            risk = "Low rating"
        elif orders == 0:
            risk = "New seller"
        else:
            risk = "Good standing"
        onboarding_values = (
            item["id"], item.get("name") or "", item.get("sellerType") or "-",
            proof, missing, verified, can_list,
        )
        performance_values = (
            item["id"], item.get("name") or "", item.get("sellerType") or "-",
            verified, can_list, f"{rating:.1f}", orders, risk,
        )
        return onboarding_values, performance_values

    def refresh_seller_management(self) -> None:
        if self.seller_onboarding_tree is None or self.seller_performance_tree is None:
            return
        try:
            data = self.api.list_users(
                role="seller", seller_type="ALL", limit=300)
        except Exception as exc:
            messagebox.showerror("Seller Management Error", str(exc))
            return
        sellers = data.get("users", [])
        self.users_by_id = {item["id"]: item for item in sellers}
        try:
            verification_data = self.api.list_verifications(limit=300)
            self.verifications_by_seller_id = {
                str(item.get("sellerId")): item
                for item in verification_data.get("verifications", [])
                if item.get("sellerId") and item.get("id")
            }
        except Exception:
            # Department-specific admin roles may not have verification access.
            # The legacy queue remains readable, while five-step approvals fail
            # closed through the backend if the reviewer lacks this permission.
            self.verifications_by_seller_id = {}

        for tree in (self.seller_onboarding_tree, self.seller_performance_tree):
            for row_id in tree.get_children():
                tree.delete(row_id)

        for item in sellers:
            onboarding_values, performance_values = self._seller_row_values(
                item)
            if not item.get("isVerified") or not item.get("sellerCanSell"):
                self.seller_onboarding_tree.insert("", tk.END, iid=f"onboard-{item['id']}",
                                                   values=onboarding_values)
            self.seller_performance_tree.insert("", tk.END, iid=f"perf-{item['id']}",
                                                values=performance_values)

    def _selected_seller_id(self) -> str | None:
        for tree in (self.seller_onboarding_tree, self.seller_performance_tree):
            if tree is None:
                continue
            selected = tree.selection()
            if selected:
                return str(selected[0]).split("-", 1)[-1]
        return None

    def _on_select_seller(self, _event=None) -> None:
        seller_id = self._selected_seller_id()
        if not seller_id:
            self.selected_seller_var.set("No seller selected")
            return
        item = self.users_by_id.get(seller_id, {})
        self.selected_seller_var.set(
            f"{item.get('name')} ({item.get('email')}) | "
            f"Verified: {'Yes' if item.get('isVerified') else 'No'} | "
            f"Can list: {'Yes' if item.get('sellerCanSell') else 'No'}"
        )

    def approve_selected_seller(self) -> None:
        seller_id = self._selected_seller_id()
        if not seller_id:
            messagebox.showwarning(
                "No Selection", "Please select a seller first.")
            return
        note = self.seller_action_note_var.get().strip() or "Seller approved for listing."
        verification = self.verifications_by_seller_id.get(str(seller_id))

        def _task():
            if verification:
                return self.api.review_verification(
                    str(verification["id"]), "VERIFIED", note
                )
            return self.api.set_seller_approval(seller_id, True, True, note)

        def _done(_):
            self._log_seller_action(
                "Reviewed seller verification as verified; payout and activation gates still apply."
                if verification else "Approved seller for listing."
            )
            self.refresh_seller_management()
            self.refresh_users()

        self._run_async(
            _task,
            message="Approving Seller…",
            sub="Updating seller listing approval status…",
            on_done=_done,
            on_error=lambda e: self._show_async_error("Approval Failed", e),
            close_before_done=False,
        )

    def send_selected_seller_back(self) -> None:
        seller_id = self._selected_seller_id()
        if not seller_id:
            messagebox.showwarning(
                "No Selection", "Please select a seller first.")
            return
        note = self.seller_action_note_var.get().strip(
        ) or "Seller sent back for verification review."
        verification = self.verifications_by_seller_id.get(str(seller_id))

        def _task():
            if verification:
                return self.api.review_verification(
                    str(verification["id"]), "NEEDS_RESUBMISSION", note
                )
            return self.api.set_seller_approval(seller_id, False, False, note)

        def _done(_):
            self._log_seller_action(
                "Seller verification marked for resubmission."
                if verification else "Seller sent back for verification review."
            )
            self.refresh_seller_management()
            self.refresh_users()

        self._run_async(
            _task,
            message="Sending Back for Review…",
            sub="Updating seller verification status…",
            on_done=_done,
            on_error=lambda e: self._show_async_error(
                "Review Update Failed", e),
            close_before_done=False,
        )

    def record_seller_action(self, action_type: str) -> None:
        seller_id = self._selected_seller_id()
        if not seller_id:
            messagebox.showwarning(
                "No Selection", "Please select a seller first.")
            return
        note = self.seller_action_note_var.get().strip()
        if not note:
            messagebox.showwarning(
                "Missing Note", "Please enter an action note first.")
            return
        label = action_type.replace("_", " ").title()

        def _task():
            return self.api.create_seller_action(seller_id, action_type, note)

        def _done(_):
            self._log_seller_action(f"{label}: {note}")
            self.seller_action_note_var.set("")
            self.refresh_seller_management()
            self.refresh_users()

        self._run_async(
            _task,
            message=f"Recording {label}…",
            sub=f"Saving seller action to server…",
            on_done=_done,
            on_error=lambda e: self._show_async_error(
                "Seller Action Failed", e),
            close_before_done=False,
        )

    def _log_seller_action(self, text: str) -> None:
        self._set_status(text)
        if self.seller_actions_list is not None:
            self.seller_actions_list.insert(
                0, f"{format_dt(datetime.utcnow().isoformat())} | {text}")

    def _build_buyer_support_dashboard_tab(self) -> None:
        tab = tk.Frame(self.notebook, bg=T.BG2, padx=12, pady=12)
        self.notebook.add(tab, text="  Buyer Support  ")
        self.department_dashboard_tab = tab

        header = _card(tab)
        header.pack(fill="x", pady=(0, 10))
        header_inner = tk.Frame(header, bg=T.BG3, padx=14, pady=10)
        header_inner.pack(fill="x")
        tk.Label(header_inner, text="Buyer Support & Customer Service",
                 bg=T.BG3, fg=T.TEXT, font=T.F_TITLE).pack(anchor="w")
        tk.Label(
            header_inner,
            text="Handle buyer inquiries, returns, complaints, escalations, and feedback with fast, fair support decisions.",
            bg=T.BG3, fg=T.TEXT2, font=T.F_UI, wraplength=1120,
            justify="left",
        ).pack(anchor="w", pady=(4, 0))
        self.buyer_support_error_var = tk.StringVar(value="")
        tk.Label(header_inner, textvariable=self.buyer_support_error_var,
                 bg=T.BG3, fg=T.WARNING, font=T.F_SMALL).pack(anchor="w", pady=(6, 0))

        self.buyer_support_metric_vars = {
            "openInquiries": tk.StringVar(value="-"),
            "activeBuyerOrders": tk.StringVar(value="-"),
            "returnRefundCases": tk.StringVar(value="-"),
            "openComplaints": tk.StringVar(value="-"),
            "openBuyerFeedback": tk.StringVar(value="-"),
            "resolved30Days": tk.StringVar(value="-"),
        }
        metric_defs = [
            ("Open Inquiries", "openInquiries", T.WARNING),
            ("Active Orders", "activeBuyerOrders", T.ACCENT),
            ("Returns / Refunds", "returnRefundCases", T.DANGER),
            ("Open Complaints", "openComplaints", T.WARNING),
            ("Buyer Feedback", "openBuyerFeedback", T.ACCENT2),
            ("Resolved 30 Days", "resolved30Days", T.SUCCESS),
        ]

        metrics = tk.Frame(tab, bg=T.BG2)
        metrics.pack(fill="x", pady=(0, 10))
        for i, (label, key, color) in enumerate(metric_defs):
            card = _card(metrics)
            card.grid(row=0, column=i, sticky="nsew", padx=4)
            inner = tk.Frame(card, bg=T.BG3, padx=10, pady=8)
            inner.pack(fill="both", expand=True)
            tk.Label(inner, text=label, bg=T.BG3, fg=T.TEXT2,
                     font=T.F_SMALL).pack(anchor="w")
            tk.Label(inner, textvariable=self.buyer_support_metric_vars[key],
                     bg=T.BG3, fg=color, font=T.F_METRIC).pack(anchor="w")
            metrics.columnconfigure(i, weight=1)

        filter_card = _card(tab)
        filter_card.pack(fill="x", pady=(0, 10))
        filter_inner = tk.Frame(filter_card, bg=T.BG3, padx=10, pady=8)
        filter_inner.pack(fill="x")
        tk.Label(filter_inner, text="Case Type", bg=T.BG3,
                 fg=T.TEXT2, font=T.F_UI).pack(side="left")
        _combo(filter_inner, self.buyer_case_type_filter,
               ["ALL", "Inquiry", "Return/Refund", "Complaint", "Feedback"],
               width=16).pack(side="left", padx=(6, 12))
        tk.Label(filter_inner, text="Status", bg=T.BG3,
                 fg=T.TEXT2, font=T.F_UI).pack(side="left")
        _combo(filter_inner, self.buyer_case_status_filter,
               ["ALL"] + self.DISPUTE_STATUS_OPTIONS +
               self.ORDER_STATUS_OPTIONS + ["open", "reviewed", "closed"],
               width=18).pack(side="left", padx=(6, 12))
        tk.Label(filter_inner, text="Order", bg=T.BG3,
                 fg=T.TEXT2, font=T.F_UI).pack(side="left")
        _combo(filter_inner, self.buyer_order_status_filter,
               ["ALL"] + self.ORDER_STATUS_OPTIONS, width=18).pack(side="left", padx=(6, 12))
        tk.Label(filter_inner, text="Search", bg=T.BG3,
                 fg=T.TEXT2, font=T.F_UI).pack(side="left")
        _entry(filter_inner, self.buyer_case_query_var,
               width=24).pack(side="left", padx=(6, 12))
        _btn(filter_inner, "Apply Filters", self._render_buyer_support_cases,
             accent=True, small=True).pack(side="left", padx=(0, 8))
        _btn(filter_inner, "Refresh Support", self.refresh_buyer_support,
             small=True).pack(side="left")

        body = tk.Frame(tab, bg=T.BG2)
        body.pack(fill="both", expand=True)
        left = tk.Frame(body, bg=T.BG2)
        left.pack(side="left", fill="both", expand=True, padx=(0, 6))
        right = tk.Frame(body, bg=T.BG2, width=420)
        right.pack(side="right", fill="both", padx=(6, 0))

        _section_label(left, "Buyer Support Case Queue").pack(
            fill="x", pady=(0, 6))
        cases_wrap, cases_tree = _dark_tree(
            left,
            columns=("type", "id", "buyer", "order",
                     "issue", "status", "age", "escalation"),
            headings_cfg=[
                ("type", "Type", 105),
                ("id", "Case ID", 145),
                ("buyer", "Buyer", 155),
                ("order", "Order", 135),
                ("issue", "Issue", 190),
                ("status", "Status", 105),
                ("age", "Age", 80),
                ("escalation", "Escalation", 135),
            ],
            height=13,
        )
        self.buyer_support_cases_tree = cases_tree
        cases_wrap.pack(fill="both", expand=True)
        cases_tree.bind("<<TreeviewSelect>>", self._on_select_buyer_case)

        action_card = _card(left)
        action_card.pack(fill="x", pady=(10, 0))
        action_inner = tk.Frame(action_card, bg=T.BG3, padx=10, pady=8)
        action_inner.pack(fill="x")
        tk.Label(action_inner, textvariable=self.selected_buyer_case_var,
                 bg=T.BG3, fg=T.ACCENT, font=T.F_MONO, wraplength=980,
                 justify="left").pack(anchor="w", pady=(0, 8))

        row1 = tk.Frame(action_inner, bg=T.BG3)
        row1.pack(fill="x")
        tk.Label(row1, text="Case Status", bg=T.BG3,
                 fg=T.TEXT2, font=T.F_UI).pack(side="left")
        _combo(row1, self.buyer_case_status_update_var,
               self.DISPUTE_STATUS_OPTIONS, width=14).pack(side="left", padx=(6, 12))
        tk.Label(row1, text="Order Status", bg=T.BG3,
                 fg=T.TEXT2, font=T.F_UI).pack(side="left")
        _combo(row1, self.buyer_case_order_status_update_var,
               [""] + self.ORDER_STATUS_OPTIONS, width=19).pack(side="left", padx=(6, 12))
        tk.Label(row1, text="Escalate To", bg=T.BG3,
                 fg=T.TEXT2, font=T.F_UI).pack(side="left")
        _combo(row1, self.buyer_case_escalation_var,
               ["Seller Management", "Payments & Finance", "Logistics",
                   "Product & Category", "Legal & Compliance"],
               width=20).pack(side="left", padx=(6, 0))

        row2 = tk.Frame(action_inner, bg=T.BG3)
        row2.pack(fill="x", pady=(8, 0))
        tk.Label(row2, text="Support Note", bg=T.BG3,
                 fg=T.TEXT2, font=T.F_UI).pack(side="left")
        _entry(row2, self.buyer_case_note_var, width=56).pack(
            side="left", padx=(6, 10), fill="x", expand=True)
        _btn(row2, "Mark In Review", self.mark_selected_buyer_case_in_review,
             accent=True, small=True).pack(side="left", padx=(0, 6))
        _btn(row2, "Resolve", self.resolve_selected_buyer_case,
             small=True).pack(side="left", padx=(0, 6))
        _btn(row2, "Escalate", self.escalate_selected_buyer_case,
             danger=True, small=True).pack(side="left")

        row3 = tk.Frame(action_inner, bg=T.BG3)
        row3.pack(fill="x", pady=(8, 0))
        _btn(row3, "Open Order", self.open_selected_buyer_case_order,
             small=True).pack(side="left", padx=(0, 6))
        _btn(row3, "Open Dispute", self.open_selected_buyer_case_dispute,
             small=True).pack(side="left", padx=(0, 6))
        _btn(row3, "Open Buyer Record", self.open_selected_buyer_record,
             small=True).pack(side="left")

        _section_label(right, "Response Standards").pack(fill="x", pady=(0, 6))
        standards = [
            ("Inquiry", "Check order, payment, product, and seller context before replying."),
            ("Return", "Verify window, condition, evidence, and seller response."),
            ("Complaint", "Collect proof, mediate fairly, document the outcome."),
            ("Trust", "Acknowledge frustration and provide the next update clearly."),
            ("Feedback", "Tag recurring issues for Seller and Product teams."),
        ]
        standards_card = _card(right)
        standards_card.pack(fill="x", pady=(0, 10))
        standards_inner = tk.Frame(standards_card, bg=T.BG3, padx=10, pady=8)
        standards_inner.pack(fill="x")
        for label, text in standards:
            tk.Label(standards_inner, text=f"{label}: {text}", bg=T.BG3,
                     fg=T.TEXT2, font=T.F_SMALL, wraplength=380,
                     justify="left").pack(anchor="w", pady=(0, 3))

        _section_label(right, "Buyer Feedback Signals").pack(
            fill="x", pady=(0, 6))
        feedback_wrap, feedback_tree = _dark_tree(
            right,
            columns=("title", "category", "status"),
            headings_cfg=[
                ("title", "Signal", 185),
                ("category", "Category", 105),
                ("status", "Status", 80),
            ],
            height=7,
        )
        self.buyer_feedback_tree = feedback_tree
        feedback_wrap.pack(fill="both", expand=True, pady=(0, 10))

        _section_label(right, "Session Action Log").pack(fill="x", pady=(0, 6))
        log_card = _card(right)
        log_card.pack(fill="both", expand=True)
        log_inner = tk.Frame(log_card, bg=T.BG3, padx=8, pady=8)
        log_inner.pack(fill="both", expand=True)
        self.buyer_support_action_log = _listbox(log_inner, height=6)
        self.buyer_support_action_log.pack(fill="both", expand=True)

    def _open_buyer_orders_view(self) -> None:
        if self.orders_tab is None:
            messagebox.showwarning(
                "Unavailable", "Orders are not available for this department.")
            return
        self.notebook.select(self.orders_tab)
        self.orders_filter_status.set("ALL")
        self.refresh_orders()

    def _open_buyer_disputes_view(self) -> None:
        if self.disputes_tab is None:
            messagebox.showwarning(
                "Unavailable", "Disputes are not available for this department.")
            return
        self.notebook.select(self.disputes_tab)
        self.disputes_filter_status.set("ALL")
        self.refresh_disputes()

    def _open_logistics_orders_view(self) -> None:
        if self.orders_tab is None:
            messagebox.showwarning(
                "Unavailable", "Orders are not available for this department.")
            return
        self.notebook.select(self.orders_tab)
        self.orders_filter_status.set("ALL")
        self.refresh_orders()

    def _open_logistics_disputes_view(self) -> None:
        if self.disputes_tab is None:
            messagebox.showwarning(
                "Unavailable", "Disputes are not available for this department.")
            return
        self.notebook.select(self.disputes_tab)
        self.disputes_filter_status.set("ALL")
        self.refresh_disputes()

    def _open_marketing_users_view(self) -> None:
        if self.users_tab is None:
            messagebox.showwarning(
                "Unavailable", "Users are not available for this department.")
            return
        self.notebook.select(self.users_tab)
        self.users_filter_query.set("")
        self.refresh_users()

    def _open_marketing_orders_view(self) -> None:
        if self.orders_tab is None:
            messagebox.showwarning(
                "Unavailable", "Orders are not available for this department.")
            return
        self.notebook.select(self.orders_tab)
        self.orders_filter_status.set("ALL")
        self.refresh_orders()

    def _open_legal_disputes_view(self) -> None:
        if self.disputes_tab is None:
            messagebox.showwarning(
                "Unavailable", "Disputes are not available for this department.")
            return
        self.notebook.select(self.disputes_tab)
        self.disputes_filter_status.set("ALL")
        self.refresh_disputes()

    def _open_legal_users_view(self) -> None:
        if self.users_tab is None:
            messagebox.showwarning(
                "Unavailable", "Users are not available for this department.")
            return
        self.notebook.select(self.users_tab)
        self.users_filter_query.set("")
        self.refresh_users()

    def _selected_logistics_order_id(self) -> str | None:
        if self.logistics_orders_tree is None:
            return None
        selected = self.logistics_orders_tree.selection()
        return selected[0] if selected else None

    def _on_select_logistics_order(self, _event=None) -> None:
        order_id = self._selected_logistics_order_id()
        if not order_id:
            self.selected_logistics_order_var.set(
                "No logistics order selected")
            return
        order = self.logistics_orders_by_id.get(order_id, {})
        self.selected_logistics_order_var.set(
            f"{order_id} | Status: {order.get('status') or '-'} | "
            f"Courier: {order.get('courierPartner') or 'Unassigned'} | "
            f"Tracking: {order.get('courierTrackingId') or 'Pending'}"
        )

    def refresh_logistics_dashboard(self) -> None:
        if self.logistics_orders_tree is None:
            return
        try:
            data = self.api.logistics_summary()
        except Exception as exc:
            if self.logistics_dashboard_error_var is not None:
                self.logistics_dashboard_error_var.set(
                    f"Logistics summary unavailable: {str(exc)}"
                )
            return

        if self.logistics_dashboard_error_var is not None:
            self.logistics_dashboard_error_var.set("")

        metrics = data.get("metrics", {})
        for key, var in self.logistics_metric_vars.items():
            var.set(str(metrics.get(key, 0)))

        self.logistics_orders_by_id = {}
        for row_id in self.logistics_orders_tree.get_children():
            self.logistics_orders_tree.delete(row_id)

        for item in data.get("recentOrders", []):
            order_id = item.get("id") or "-"
            self.logistics_orders_by_id[order_id] = item
            self.logistics_orders_tree.insert("", tk.END, iid=order_id, values=(
                order_id,
                item.get("status") or "-",
                item.get("buyerName") or "Unknown",
                item.get("sellerNames") or "-",
                item.get("courierPartner") or "-",
                item.get("courierTrackingId") or "-",
                format_dt(item.get("createdAt")),
            ))

        if not data.get("recentOrders"):
            self.selected_logistics_order_var.set(
                "No active logistics orders available.")

        self._set_status("Logistics dashboard refreshed")

    def _on_select_marketing_item(self, _event=None) -> None:
        if self.marketing_selected_var is None:
            return
        if self.marketing_campaigns_tree is None:
            self.marketing_selected_var.set("No marketing item selected")
            return
        selected = self.marketing_campaigns_tree.selection()
        if not selected:
            self.marketing_selected_var.set("No marketing item selected")
            return
        item_id = selected[0]
        item = self.marketing_items_by_id.get(item_id, {})
        self.marketing_selected_var.set(
            f"{item_id} | Status: {item.get('status') or '-'} | "
            f"Buyer: {item.get('buyerName') or 'Unknown'} | "
            f"Campaign: {item.get('campaign') or 'General'}"
        )

    def _on_select_legal_item(self, _event=None) -> None:
        if self.legal_selected_var is None:
            return
        if self.legal_compliance_tree is None:
            self.legal_selected_var.set("No compliance case selected")
            return
        selected = self.legal_compliance_tree.selection()
        if not selected:
            self.legal_selected_var.set("No compliance case selected")
            return
        item_id = selected[0]
        item = self.legal_items_by_id.get(item_id, {})
        self.legal_selected_var.set(
            f"{item_id} | Status: {item.get('status') or '-'} | "
            f"Type: {item.get('caseType') or item.get('type') or 'Dispute'}"
        )

    def refresh_marketing_dashboard(self) -> None:
        if self.marketing_campaigns_tree is None:
            return
        try:
            orders_data = self.api.list_orders(status="ALL", limit=120)
            users_data = self.api.list_users(role="ALL", limit=120)
        except Exception as exc:
            if self.marketing_error_var is not None:
                self.marketing_error_var.set(
                    f"Marketing dashboard unavailable: {str(exc)}")
            return

        if self.marketing_error_var is not None:
            self.marketing_error_var.set("")

        orders = orders_data.get("orders", [])
        users = users_data.get("users", [])
        buyers = [u for u in users if str(
            u.get("role") or "").lower() == "buyer"]
        sellers = [u for u in users if str(
            u.get("role") or "").lower() == "seller"]
        conv_orders = [o for o in orders if str(
            o.get("status") or "").upper() in ("COMPLETED", "DELIVERED")]
        returning = [u for u in buyers if u.get("totalOrders", 0) > 1]

        self.marketing_metric_vars["activeCampaigns"].set(str(len(orders)))
        self.marketing_metric_vars["newBuyers"].set(str(len(buyers)))
        self.marketing_metric_vars["newSellers"].set(str(len(sellers)))
        self.marketing_metric_vars["conversionOrders"].set(
            str(len(conv_orders)))
        self.marketing_metric_vars["returningBuyers"].set(str(len(returning)))

        self.marketing_items_by_id = {}
        for row_id in self.marketing_campaigns_tree.get_children():
            self.marketing_campaigns_tree.delete(row_id)
        for item in orders[:80]:
            order_id = item.get("id") or "-"
            self.marketing_items_by_id[order_id] = item
            self.marketing_campaigns_tree.insert("", tk.END, iid=order_id, values=(
                order_id,
                item.get("status") or "-",
                item.get("buyerName") or "Unknown",
                item.get("sellerNames") or "-",
                format_php(item.get("total")) if item.get(
                    "total") is not None else "-",
                item.get("campaignName") or item.get("buyerName") or "General",
                format_dt(item.get("createdAt")),
            ))

        if self.marketing_report_list is not None:
            self.marketing_report_list.delete(0, tk.END)
            if not users and not orders:
                self.marketing_report_list.insert(
                    tk.END, "No marketing signals available.")
            else:
                self.marketing_report_list.insert(
                    tk.END, f"Total buyers: {len(buyers)}")
                self.marketing_report_list.insert(
                    tk.END, f"Total sellers: {len(sellers)}")
                self.marketing_report_list.insert(
                    tk.END, f"Completed orders: {len(conv_orders)}")
                self.marketing_report_list.insert(
                    tk.END, "Review top performing campaigns in Orders tab.")

        self._set_status("Marketing dashboard refreshed")

    def refresh_legal_dashboard(self) -> None:
        if self.legal_compliance_tree is None:
            return
        try:
            disputes_data = self.api.list_disputes(status="ALL", limit=120)
            users_data = self.api.list_users(role="ALL", limit=120)
        except Exception as exc:
            if self.legal_error_var is not None:
                self.legal_error_var.set(
                    f"Legal dashboard unavailable: {str(exc)}")
            return

        if self.legal_error_var is not None:
            self.legal_error_var.set("")

        disputes = disputes_data.get("disputes", [])
        users = users_data.get("users", [])
        policy_flags = [d for d in disputes if str(
            d.get("status") or "").upper() in ("IN_REVIEW", "OPEN")]
        privacy_flags = [u for u in users if u.get("isVerified") is False and str(
            u.get("role") or "").lower() == "buyer"]
        escalations = [d for d in disputes if str(
            d.get("status") or "").upper() == "IN_REVIEW"]

        self.legal_metric_vars["openDisputes"].set(str(len(disputes)))
        self.legal_metric_vars["policyViolations"].set(str(len(policy_flags)))
        self.legal_metric_vars["privacyIncidents"].set(str(len(privacy_flags)))
        self.legal_metric_vars["escalations"].set(str(len(escalations)))
        self.legal_metric_vars["reviewedUsers"].set(
            str(len([u for u in users if u.get("isVerified") is not None])))

        self.legal_items_by_id = {}
        for row_id in self.legal_compliance_tree.get_children():
            self.legal_compliance_tree.delete(row_id)
        for item in disputes[:80]:
            dispute_id = item.get("id") or item.get("disputeId") or "-"
            self.legal_items_by_id[dispute_id] = item
            self.legal_compliance_tree.insert("", tk.END, iid=dispute_id, values=(
                dispute_id,
                item.get("status") or "-",
                item.get("caseType") or item.get("type") or "Dispute",
                item.get("buyerName") or item.get("userName") or "Unknown",
                item.get("orderId") or "-",
                format_dt(item.get("updatedAt") or item.get("createdAt")),
            ))

        if self.legal_report_list is not None:
            self.legal_report_list.delete(0, tk.END)
            if not disputes:
                self.legal_report_list.insert(
                    tk.END, "No compliance alerts available.")
            else:
                self.legal_report_list.insert(
                    tk.END, f"Policy review queue: {len(policy_flags)} items")
                self.legal_report_list.insert(
                    tk.END, f"Escalations in review: {len(escalations)}")
                self.legal_report_list.insert(
                    tk.END, "Use Disputes tab to investigate evidence and negotiate resolutions.")

        self._set_status("Legal dashboard refreshed")

    def generate_pickup_request(self) -> None:
        order_id = self._selected_logistics_order_id()
        if not order_id:
            messagebox.showwarning(
                "No Selection", "Please select a logistics order first.")
            return

        def _task():
            return self.api.update_order_logistics(order_id, "pickup_request")

        def _done(_):
            self._set_status(f"Pickup requested for {order_id}")
            self.refresh_logistics_dashboard()
            self.refresh_orders()

        self._run_async(
            _task,
            message="Requesting Pickup…",
            sub=f"Dispatching pickup request for order {order_id}…",
            on_done=_done,
            on_error=lambda e: self._show_async_error(
                "Pickup Request Failed", e),
            close_before_done=False,
        )

    def create_shipping_label(self) -> None:
        order_id = self._selected_logistics_order_id()
        if not order_id:
            messagebox.showwarning(
                "No Selection", "Please select a logistics order first.")
            return

        def _task():
            return self.api.update_order_logistics(order_id, "shipping_label")

        def _done(_):
            self._set_status(f"Shipping label generated for {order_id}")
            self.refresh_logistics_dashboard()
            self.refresh_orders()

        self._run_async(
            _task,
            message="Generating Shipping Label…",
            sub=f"Creating label for order {order_id}…",
            on_done=_done,
            on_error=lambda e: self._show_async_error(
                "Shipping Label Failed", e),
            close_before_done=False,
        )

    def _buyer_case_key(self, item: dict) -> str:
        case_type = str(item.get("caseType") or "Case").replace("/", "_")
        case_id = str(item.get("id") or item.get("orderId")
                      or item.get("feedbackId") or "unknown")
        return item.get("caseKey") or f"{case_type}:{case_id}"

    def _support_case_age(self, value: str | None) -> str:
        if not value:
            return "-"
        try:
            created = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
            now = datetime.now(
                created.tzinfo) if created.tzinfo else datetime.utcnow()
            days = max((now - created).days, 0)
            if days == 0:
                return "Today"
            if days == 1:
                return "1 day"
            return f"{days} days"
        except Exception:
            return "-"

    def _normalized_buyer_support_cases(self, data: dict) -> list[dict]:
        cases = data.get("cases")
        if cases:
            return list(cases)

        normalized: list[dict] = []
        for item in data.get("inquiries", []):
            normalized.append({
                "caseType": "Complaint",
                "id": item.get("id"),
                "disputeId": item.get("id"),
                "orderId": item.get("orderId"),
                "buyerName": item.get("buyerName"),
                "buyerEmail": item.get("buyerEmail"),
                "sellerNames": item.get("sellerNames") or "",
                "issueType": "Buyer dispute",
                "status": item.get("status"),
                "description": item.get("description"),
                "createdAt": item.get("createdAt"),
                "updatedAt": item.get("updatedAt"),
                "escalationTarget": "Seller Management",
            })
        for item in data.get("returns", []):
            status = item.get("status") or "-"
            issue = "Return/refund review"
            if status in ("DELIVERED", "HANDOVER_VERIFIED"):
                issue = "Return window watch"
            normalized.append({
                "caseType": "Return/Refund",
                "id": item.get("id"),
                "orderId": item.get("id"),
                "buyerName": item.get("buyerName"),
                "buyerEmail": item.get("buyerEmail"),
                "sellerNames": item.get("sellerNames") or "",
                "issueType": issue,
                "status": status,
                "orderStatus": status,
                "description": f"{item.get('itemCount', 0)} item(s), {format_php(item.get('total'))}",
                "createdAt": item.get("createdAt"),
                "updatedAt": item.get("updatedAt"),
                "escalationTarget": "Payments & Finance" if status == "REFUNDED" else "Seller Management",
            })
        for item in data.get("feedback", []):
            signal = " ".join(str(item.get(key) or "") for key in (
                "category", "title", "message"
            )).lower()
            if any(term in signal for term in ("complaint", "wrong", "late", "refund")):
                case_type = "Complaint"
            elif any(term in signal for term in ("question", "inquiry", "support")):
                case_type = "Inquiry"
            else:
                case_type = "Feedback"
            normalized.append({
                "caseType": case_type,
                "id": item.get("id"),
                "feedbackId": item.get("id"),
                "buyerName": item.get("buyerName") or "Buyer feedback",
                "buyerEmail": item.get("buyerEmail"),
                "issueType": item.get("category") or "Feedback",
                "status": item.get("status") or "-",
                "description": item.get("title") or item.get("message") or "Buyer feedback signal",
                "createdAt": item.get("createdAt"),
                "updatedAt": item.get("updatedAt"),
                "escalationTarget": "Product & Category",
            })
        return normalized

    def _buyer_case_matches_filters(self, item: dict) -> bool:
        case_type = self.buyer_case_type_filter.get()
        if case_type != "ALL" and item.get("caseType") != case_type:
            return False
        status_filter = self.buyer_case_status_filter.get()
        status = str(item.get("status") or "").upper()
        if status_filter != "ALL" and status != status_filter.upper():
            return False
        order_filter = self.buyer_order_status_filter.get()
        order_status = str(item.get("orderStatus")
                           or item.get("status") or "").upper()
        if order_filter != "ALL" and order_status != order_filter.upper():
            return False
        query = self.buyer_case_query_var.get().strip().lower()
        if query:
            haystack = " ".join(str(item.get(key) or "") for key in (
                "id", "orderId", "buyerName", "buyerEmail", "sellerNames",
                "issueType", "status", "description"
            )).lower()
            if query not in haystack:
                return False
        return True

    def _render_buyer_support_cases(self) -> None:
        if self.buyer_support_cases_tree is None:
            return
        self.buyer_support_cases_by_id = {}
        for row_id in self.buyer_support_cases_tree.get_children():
            self.buyer_support_cases_tree.delete(row_id)

        visible_cases = [
            item for item in self.buyer_support_summary_data.get("caseList", [])
            if self._buyer_case_matches_filters(item)
        ]
        for item in visible_cases:
            key = self._buyer_case_key(item)
            self.buyer_support_cases_by_id[key] = item
            self.buyer_support_cases_tree.insert("", tk.END, iid=key, values=(
                item.get("caseType") or "Case",
                item.get("id") or "-",
                item.get("buyerName") or "Unknown",
                item.get("orderId") or "-",
                item.get("issueType") or "-",
                item.get("status") or "-",
                self._support_case_age(item.get("createdAt")),
                item.get("escalationTarget") or "Review",
            ))
        if not visible_cases:
            self.selected_buyer_case_var.set(
                "No buyer cases match the current filters.")

    def _selected_buyer_case_key(self) -> str | None:
        if self.buyer_support_cases_tree is None:
            return None
        selected = self.buyer_support_cases_tree.selection()
        return selected[0] if selected else None

    def _selected_buyer_case(self) -> dict | None:
        key = self._selected_buyer_case_key()
        if not key:
            return None
        return self.buyer_support_cases_by_id.get(key)

    def _on_select_buyer_case(self, _event=None) -> None:
        item = self._selected_buyer_case()
        if not item:
            self.selected_buyer_case_var.set("No buyer case selected")
            return
        status = str(item.get("status") or "")
        if status in self.DISPUTE_STATUS_OPTIONS:
            self.buyer_case_status_update_var.set(status)
        order_status = str(item.get("orderStatus") or "")
        if order_status in self.ORDER_STATUS_OPTIONS:
            self.buyer_case_order_status_update_var.set(order_status)
        else:
            self.buyer_case_order_status_update_var.set("")
        target = item.get("escalationTarget") or "Seller Management"
        self.buyer_case_escalation_var.set(target)
        self.selected_buyer_case_var.set(
            f"{item.get('caseType')} | {item.get('id')} | Buyer: {item.get('buyerName') or 'Unknown'} "
            f"| Order: {item.get('orderId') or '-'} | Status: {item.get('status') or '-'} "
            f"| Issue: {item.get('description') or item.get('issueType') or '-'}"
        )

    def _log_buyer_support_action(self, text: str) -> None:
        self._set_status(text)
        if self.buyer_support_action_log is not None:
            self.buyer_support_action_log.insert(
                0, f"{format_dt(datetime.utcnow().isoformat())} | {text}")

    def mark_selected_buyer_case_in_review(self) -> None:
        item = self._selected_buyer_case()
        if not item:
            messagebox.showwarning(
                "No Selection", "Please select a buyer support case first.")
            return
        note = self.buyer_case_note_var.get().strip(
        ) or "Buyer support marked case in review."
        dispute_id = item.get("disputeId")
        order_id = item.get("orderId")

        def _task():
            if dispute_id:
                return self.api.update_dispute(dispute_id, "IN_REVIEW", note)
            elif order_id:
                return self.api.update_order_status(order_id, "DISPUTED", note)
            return None   # feedback-only case — no API call needed

        def _done(result):
            if result is None:
                self._log_buyer_support_action(
                    f"Marked feedback case in review: {item.get('id')}")
                return
            self._log_buyer_support_action(
                f"Marked in review: {item.get('id')}")
            self.refresh_buyer_support()
            self.refresh_disputes()
            self.refresh_orders()

        self._run_async(
            _task,
            message="Marking Case In Review…",
            sub="Updating buyer support case status…",
            on_done=_done,
            on_error=lambda e: self._show_async_error(
                "Buyer Support Update Failed", e),
            close_before_done=False,
        )

    def resolve_selected_buyer_case(self) -> None:
        item = self._selected_buyer_case()
        if not item:
            messagebox.showwarning(
                "No Selection", "Please select a buyer support case first.")
            return
        note = self.buyer_case_note_var.get().strip()
        if not note:
            messagebox.showwarning(
                "Missing Note", "Please enter a support note before resolving.")
            return
        dispute_status = self.buyer_case_status_update_var.get().strip() or "RESOLVED"
        if dispute_status not in ("RESOLVED", "CLOSED"):
            dispute_status = "RESOLVED"
        order_status = self.buyer_case_order_status_update_var.get().strip()
        dispute_id = item.get("disputeId")
        order_id = item.get("orderId")

        def _task():
            if dispute_id:
                return self.api.update_dispute(dispute_id, dispute_status, note, order_status)
            elif order_id:
                next_status = order_status or str(
                    item.get("orderStatus") or item.get("status") or "COMPLETED")
                return self.api.update_order_status(order_id, next_status, note)
            return None   # feedback-only case

        def _done(result):
            if result is None:
                self._log_buyer_support_action(
                    f"Resolved feedback signal: {item.get('id')}")
            else:
                self._log_buyer_support_action(
                    f"Resolved buyer case: {item.get('id')}")
                self.refresh_buyer_support()
                self.refresh_disputes()
                self.refresh_orders()
            self.buyer_case_note_var.set("")

        self._run_async(
            _task,
            message="Submitting Resolution…",
            sub="Sending buyer support resolution to server…",
            on_done=_done,
            on_error=lambda e: self._show_async_error(
                "Buyer Support Resolve Failed", e),
            close_before_done=False,
        )

    def escalate_selected_buyer_case(self) -> None:
        item = self._selected_buyer_case()
        if not item:
            messagebox.showwarning(
                "No Selection", "Please select a buyer support case first.")
            return
        target = self.buyer_case_escalation_var.get().strip() or "Seller Management"
        note = self.buyer_case_note_var.get().strip() or "Escalated from Buyer Support."
        self._log_buyer_support_action(
            f"Escalated {item.get('id')} to {target}: {note}")

    def open_selected_buyer_case_order(self) -> None:
        item = self._selected_buyer_case()
        if not item or not item.get("orderId"):
            messagebox.showwarning(
                "No Order", "Selected case has no linked order.")
            return
        if self.orders_tab is None:
            messagebox.showwarning(
                "Unavailable", "Orders are not available for this department.")
            return
        self.notebook.select(self.orders_tab)
        self.orders_filter_status.set("ALL")
        self.orders_filter_query.set(str(item.get("orderId")))
        self.refresh_orders()

    def open_selected_buyer_case_dispute(self) -> None:
        item = self._selected_buyer_case()
        if not item or not item.get("disputeId"):
            messagebox.showwarning(
                "No Dispute", "Selected case has no linked dispute.")
            return
        if self.disputes_tab is None:
            messagebox.showwarning(
                "Unavailable", "Disputes are not available for this department.")
            return
        self.notebook.select(self.disputes_tab)
        self.disputes_filter_status.set("ALL")
        self.refresh_disputes()
        if self.disputes_tree is not None:
            dispute_id = str(item.get("disputeId"))
            if dispute_id in self.disputes_tree.get_children():
                self.disputes_tree.selection_set(dispute_id)
                self.disputes_tree.see(dispute_id)
                self._on_select_dispute()

    def open_selected_buyer_record(self) -> None:
        item = self._selected_buyer_case()
        if not item:
            messagebox.showwarning(
                "No Selection", "Please select a buyer support case first.")
            return
        if self.users_tab is None:
            messagebox.showwarning(
                "Unavailable", "Users are not available for this department.")
            return
        self.notebook.select(self.users_tab)
        self.users_filter_role.set("buyer")
        self.users_filter_seller_type.set("ALL")
        self.users_filter_query.set(
            item.get("buyerEmail") or item.get("buyerName") or "")
        self.users_include_deleted.set(False)
        self.refresh_users()

    def refresh_buyer_support(self) -> None:
        if self.buyer_support_cases_tree is None:
            return
        try:
            data = self.api.buyer_support_summary()
        except Exception as exc:
            if self.buyer_support_error_var is not None:
                self.buyer_support_error_var.set(
                    f"Buyer support summary unavailable: {str(exc)}")
            return

        case_list = self._normalized_buyer_support_cases(data)
        self.buyer_support_summary_data = {**data, "caseList": case_list}
        if self.buyer_support_error_var is not None:
            self.buyer_support_error_var.set("")

        metrics = data.get("metrics", {})
        for key, var in self.buyer_support_metric_vars.items():
            var.set(str(metrics.get(key, 0)))

        self.buyer_support_cases_by_id = {}
        self._render_buyer_support_cases()

        if self.buyer_feedback_tree is not None:
            for row_id in self.buyer_feedback_tree.get_children():
                self.buyer_feedback_tree.delete(row_id)
            feedback = data.get("feedback", [])
            if feedback:
                for item in feedback:
                    feedback_id = item.get(
                        "id") or f"feedback-{len(self.buyer_feedback_tree.get_children())}"
                    self.buyer_feedback_tree.insert(
                        "", tk.END, iid=feedback_id,
                        values=(
                            item.get("title") or item.get(
                                "message") or "Buyer feedback",
                            item.get("category") or "General",
                            item.get("status") or "-",
                        ),
                    )

        self._set_status("Buyer support dashboard refreshed")

    def _build_payments_finance_dashboard_tab(self) -> None:
        tab = tk.Frame(self.notebook, bg=T.BG2, padx=12, pady=12)
        self.notebook.add(tab, text="  Payments & Finance  ")
        self.department_dashboard_tab = tab

        header = _card(tab)
        header.pack(fill="x", pady=(0, 10))
        header_inner = tk.Frame(header, bg=T.BG3, padx=14, pady=10)
        header_inner.pack(fill="x")
        tk.Label(header_inner, text="Payments & Finance",
                 bg=T.BG3, fg=T.TEXT, font=T.F_TITLE).pack(anchor="w")
        tk.Label(
            header_inner,
            text="Monitor escrow, seller payout readiness, refund/payment exceptions, and finance reporting without replacing Stripe processing.",
            bg=T.BG3, fg=T.TEXT2, font=T.F_UI, wraplength=1120,
            justify="left",
        ).pack(anchor="w", pady=(4, 0))
        self.finance_error_var = tk.StringVar(value="")
        tk.Label(header_inner, textvariable=self.finance_error_var,
                 bg=T.BG3, fg=T.WARNING, font=T.F_SMALL).pack(anchor="w", pady=(6, 0))

        self.finance_metric_vars = {
            "escrowHeldOrders": tk.StringVar(value="-"),
            "completedOrders": tk.StringVar(value="-"),
            "refundedOrders": tk.StringVar(value="-"),
            "disputedFunds": tk.StringVar(value="-"),
            "paymentExceptions": tk.StringVar(value="-"),
            "payoutReadySellers": tk.StringVar(value="-"),
            "financeVolume": tk.StringVar(value="-"),
        }
        metric_defs = [
            ("Escrow Held", "escrowHeldOrders", T.WARNING),
            ("Released", "completedOrders", T.SUCCESS),
            ("Refunded", "refundedOrders", T.DANGER),
            ("Disputed Funds", "disputedFunds", T.WARNING),
            ("Exceptions", "paymentExceptions", T.DANGER),
            ("Payout Ready", "payoutReadySellers", T.ACCENT),
            ("Finance Volume", "financeVolume", T.ACCENT2),
        ]

        metrics = tk.Frame(tab, bg=T.BG2)
        metrics.pack(fill="x", pady=(0, 10))
        for i, (label, key, color) in enumerate(metric_defs):
            card = _card(metrics)
            card.grid(row=0, column=i, sticky="nsew", padx=3)
            inner = tk.Frame(card, bg=T.BG3, padx=9, pady=8)
            inner.pack(fill="both", expand=True)
            tk.Label(inner, text=label, bg=T.BG3, fg=T.TEXT2,
                     font=T.F_SMALL).pack(anchor="w")
            tk.Label(inner, textvariable=self.finance_metric_vars[key],
                     bg=T.BG3, fg=color, font=T.F_HEAD).pack(anchor="w")
            metrics.columnconfigure(i, weight=1)

        body = tk.Frame(tab, bg=T.BG2)
        body.pack(fill="both", expand=True)
        left = tk.Frame(body, bg=T.BG2)
        left.pack(side="left", fill="both", expand=True, padx=(0, 6))
        right = tk.Frame(body, bg=T.BG2, width=430)
        right.pack(side="right", fill="both", padx=(6, 0))

        _section_label(left, "Escrow & Payment Review Queue").pack(
            fill="x", pady=(0, 6))
        escrow_wrap, escrow_tree = _dark_tree(
            left,
            columns=("id", "status", "buyer", "payment",
                     "intent", "total", "fee", "updated"),
            headings_cfg=[
                ("id", "Order ID", 145),
                ("status", "Status", 110),
                ("buyer", "Buyer", 155),
                ("payment", "Method", 95),
                ("intent", "Intent", 95),
                ("total", "Total", 95),
                ("fee", "Escrow Fee", 85),
                ("updated", "Updated", 125),
            ],
            height=12,
        )
        self.finance_escrow_tree = escrow_tree
        escrow_wrap.pack(fill="both", expand=True)
        escrow_tree.bind("<<TreeviewSelect>>", self._on_select_finance_order)

        action_card = _card(left)
        action_card.pack(fill="x", pady=(8, 10))
        action_inner = tk.Frame(action_card, bg=T.BG3, padx=10, pady=8)
        action_inner.pack(fill="x")
        tk.Label(action_inner, textvariable=self.selected_finance_order_var,
                 bg=T.BG3, fg=T.ACCENT, font=T.F_MONO, wraplength=900,
                 justify="left").pack(anchor="w", pady=(0, 8))
        action_row = tk.Frame(action_inner, bg=T.BG3)
        action_row.pack(fill="x")
        tk.Label(action_row, text="Finance Status", bg=T.BG3,
                 fg=T.TEXT2, font=T.F_UI).pack(side="left")
        _combo(action_row, self.finance_order_status_var,
               ["PAYMENT_HELD", "COMPLETED", "REFUNDED", "CANCELLED"],
               width=16).pack(side="left", padx=(6, 12))
        tk.Label(action_row, text="Note", bg=T.BG3,
                 fg=T.TEXT2, font=T.F_UI).pack(side="left")
        _entry(action_row, self.finance_order_note_var, width=42).pack(
            side="left", padx=(6, 10), fill="x", expand=True)
        _btn(action_row, "Apply", self.update_selected_finance_order,
             accent=True, small=True).pack(side="left", padx=(0, 6))
        _btn(action_row, "Open Order", self.open_selected_finance_order,
             small=True).pack(side="left", padx=(0, 6))
        _btn(action_row, "Refresh Finance", self.refresh_payments_finance,
             small=True).pack(side="left")

        _section_label(left, "Payout Readiness Queue").pack(
            fill="x", pady=(0, 6))
        payout_wrap, payout_tree = _dark_tree(
            left,
            columns=("seller", "orders", "gross",
                     "method", "account", "tax", "status"),
            headings_cfg=[
                ("seller", "Seller", 180),
                ("orders", "Orders", 60),
                ("gross", "Seller Net", 100),
                ("method", "Method", 100),
                ("account", "Account", 100),
                ("tax", "Tax ID", 80),
                ("status", "Readiness", 130),
            ],
            height=7,
        )
        self.finance_payout_tree = payout_tree
        payout_wrap.pack(fill="both", expand=True)

        _section_label(right, "Risk Review Signals").pack(
            fill="x", pady=(0, 6))
        risk_wrap, risk_tree = _dark_tree(
            right,
            columns=("type", "order", "status", "amount"),
            headings_cfg=[
                ("type", "Signal", 155),
                ("order", "Order", 125),
                ("status", "Status", 90),
                ("amount", "Amount", 90),
            ],
            height=10,
        )
        self.finance_risk_tree = risk_tree
        risk_wrap.pack(fill="both", expand=True, pady=(0, 10))

        _section_label(right, "Finance Reporting").pack(fill="x", pady=(0, 6))
        report_card = _card(right)
        report_card.pack(fill="both", expand=True)
        report_inner = tk.Frame(report_card, bg=T.BG3, padx=8, pady=8)
        report_inner.pack(fill="both", expand=True)
        self.finance_report_list = _listbox(report_inner, height=9)
        self.finance_report_list.pack(fill="both", expand=True)

    def _build_marketing_dashboard_tab(self) -> None:
        tab = tk.Frame(self.notebook, bg=T.BG2, padx=12, pady=12)
        self.notebook.add(tab, text="  Marketing & Growth  ")
        self.department_dashboard_tab = tab

        header = _card(tab)
        header.pack(fill="x", pady=(0, 10))
        header_inner = tk.Frame(header, bg=T.BG3, padx=14, pady=10)
        header_inner.pack(fill="x")
        tk.Label(header_inner, text="Marketing & Growth",
                 bg=T.BG3, fg=T.TEXT, font=T.F_TITLE).pack(anchor="w")
        tk.Label(
            header_inner,
            text=(
                "Coordinate campaigns, monitor buyer/seller acquisition, "
                "and turn growth signals into action with clear marketing workflows."
            ),
            bg=T.BG3, fg=T.TEXT2, font=T.F_UI, wraplength=1120,
            justify="left",
        ).pack(anchor="w", pady=(4, 0))
        self.marketing_error_var = tk.StringVar(value="")
        tk.Label(header_inner, textvariable=self.marketing_error_var,
                 bg=T.BG3, fg=T.WARNING, font=T.F_SMALL).pack(anchor="w", pady=(6, 0))

        self.marketing_metric_vars = {
            "activeCampaigns": tk.StringVar(value="-"),
            "newBuyers": tk.StringVar(value="-"),
            "newSellers": tk.StringVar(value="-"),
            "conversionOrders": tk.StringVar(value="-"),
            "returningBuyers": tk.StringVar(value="-"),
        }
        metric_defs = [
            ("Active Campaigns", "activeCampaigns", T.ACCENT),
            ("New Buyers", "newBuyers", T.SUCCESS),
            ("New Sellers", "newSellers", T.SUCCESS),
            ("Conversions", "conversionOrders", T.WARNING),
            ("Returning Buyers", "returningBuyers", T.ACCENT2),
        ]

        metrics = tk.Frame(tab, bg=T.BG2)
        metrics.pack(fill="x", pady=(0, 10))
        for i, (label, key, color) in enumerate(metric_defs):
            card = _card(metrics)
            card.grid(row=0, column=i, sticky="nsew", padx=3)
            inner = tk.Frame(card, bg=T.BG3, padx=10, pady=8)
            inner.pack(fill="both", expand=True)
            tk.Label(inner, text=label, bg=T.BG3, fg=T.TEXT2,
                     font=T.F_SMALL).pack(anchor="w")
            tk.Label(inner, textvariable=self.marketing_metric_vars[key],
                     bg=T.BG3, fg=color, font=T.F_METRIC).pack(anchor="w")
            metrics.columnconfigure(i, weight=1)

        body = tk.Frame(tab, bg=T.BG2)
        body.pack(fill="both", expand=True)
        left = tk.Frame(body, bg=T.BG2)
        left.pack(side="left", fill="both", expand=True, padx=(0, 6))
        right = tk.Frame(body, bg=T.BG2, width=420)
        right.pack(side="right", fill="both", padx=(6, 0))

        _section_label(left, "Growth Queue").pack(fill="x", pady=(0, 6))
        queue_wrap, marketing_tree = _dark_tree(
            left,
            columns=("id", "status", "buyer", "seller",
                     "total", "campaign", "created"),
            headings_cfg=[
                ("id", "Order ID", 120),
                ("status", "Status", 100),
                ("buyer", "Buyer", 140),
                ("seller", "Seller", 140),
                ("total", "Total", 90),
                ("campaign", "Campaign", 140),
                ("created", "Created", 120),
            ],
            height=12,
        )
        self.marketing_campaigns_tree = marketing_tree
        self.marketing_items_by_id = {}
        queue_wrap.pack(fill="both", expand=True)
        marketing_tree.bind("<<TreeviewSelect>>",
                            self._on_select_marketing_item)

        action_card = _card(right)
        action_card.pack(fill="x", pady=(0, 10))
        action_inner = tk.Frame(action_card, bg=T.BG3, padx=10, pady=10)
        action_inner.pack(fill="x")
        self.marketing_selected_var = tk.StringVar(
            value="No marketing item selected")
        tk.Label(action_inner, textvariable=self.marketing_selected_var,
                 bg=T.BG3, fg=T.ACCENT, font=T.F_MONO, wraplength=400,
                 justify="left").pack(anchor="w", pady=(0, 10))
        _btn(action_inner, "Refresh Marketing", self.refresh_marketing_dashboard,
             accent=True, small=True).pack(fill="x", pady=(0, 6))
        _btn(action_inner, "Open Users", self._open_marketing_users_view,
             small=True).pack(fill="x", pady=(0, 6))
        _btn(action_inner, "Open Orders", self._open_marketing_orders_view,
             small=True).pack(fill="x", pady=(0, 6))

        _section_label(right, "Acquisition Signals").pack(
            fill="x", pady=(10, 6))
        signal_card = _card(right)
        signal_card.pack(fill="both", expand=True)
        signal_inner = tk.Frame(signal_card, bg=T.BG3, padx=10, pady=10)
        signal_inner.pack(fill="both", expand=True)
        self.marketing_report_list = _listbox(signal_inner, height=10)
        self.marketing_report_list.pack(fill="both", expand=True)

    def _build_legal_dashboard_tab(self) -> None:
        tab = tk.Frame(self.notebook, bg=T.BG2, padx=12, pady=12)
        self.notebook.add(tab, text="  Legal & Compliance  ")
        self.department_dashboard_tab = tab

        header = _card(tab)
        header.pack(fill="x", pady=(0, 10))
        header_inner = tk.Frame(header, bg=T.BG3, padx=14, pady=10)
        header_inner.pack(fill="x")
        tk.Label(header_inner, text="Legal & Compliance",
                 bg=T.BG3, fg=T.TEXT, font=T.F_TITLE).pack(anchor="w")
        tk.Label(
            header_inner,
            text=(
                "Monitor compliance cases, audit violations, review policy risks, "
                "and handle escalated disputes with a legal workflow dashboard."
            ),
            bg=T.BG3, fg=T.TEXT2, font=T.F_UI, wraplength=1120,
            justify="left",
        ).pack(anchor="w", pady=(4, 0))
        self.legal_error_var = tk.StringVar(value="")
        tk.Label(header_inner, textvariable=self.legal_error_var,
                 bg=T.BG3, fg=T.WARNING, font=T.F_SMALL).pack(anchor="w", pady=(6, 0))

        self.legal_metric_vars = {
            "openDisputes": tk.StringVar(value="-"),
            "policyViolations": tk.StringVar(value="-"),
            "privacyIncidents": tk.StringVar(value="-"),
            "escalations": tk.StringVar(value="-"),
            "reviewedUsers": tk.StringVar(value="-"),
        }
        metric_defs = [
            ("Open Disputes", "openDisputes", T.WARNING),
            ("Policy Violations", "policyViolations", T.DANGER),
            ("Privacy Incidents", "privacyIncidents", T.ACCENT),
            ("Escalations", "escalations", T.DANGER),
            ("Reviewed Users", "reviewedUsers", T.ACCENT2),
        ]

        metrics = tk.Frame(tab, bg=T.BG2)
        metrics.pack(fill="x", pady=(0, 10))
        for i, (label, key, color) in enumerate(metric_defs):
            card = _card(metrics)
            card.grid(row=0, column=i, sticky="nsew", padx=3)
            inner = tk.Frame(card, bg=T.BG3, padx=10, pady=8)
            inner.pack(fill="both", expand=True)
            tk.Label(inner, text=label, bg=T.BG3, fg=T.TEXT2,
                     font=T.F_SMALL).pack(anchor="w")
            tk.Label(inner, textvariable=self.legal_metric_vars[key],
                     bg=T.BG3, fg=color, font=T.F_METRIC).pack(anchor="w")
            metrics.columnconfigure(i, weight=1)

        body = tk.Frame(tab, bg=T.BG2)
        body.pack(fill="both", expand=True)
        left = tk.Frame(body, bg=T.BG2)
        left.pack(side="left", fill="both", expand=True, padx=(0, 6))
        right = tk.Frame(body, bg=T.BG2, width=420)
        right.pack(side="right", fill="both", padx=(6, 0))

        _section_label(left, "Compliance Case Queue").pack(
            fill="x", pady=(0, 6))
        queue_wrap, legal_tree = _dark_tree(
            left,
            columns=("id", "status", "type", "user", "order", "updated"),
            headings_cfg=[
                ("id", "Dispute ID", 110),
                ("status", "Status", 110),
                ("type", "Type", 140),
                ("user", "User", 130),
                ("order", "Order", 110),
                ("updated", "Updated", 120),
            ],
            height=12,
        )
        self.legal_compliance_tree = legal_tree
        self.legal_items_by_id = {}
        queue_wrap.pack(fill="both", expand=True)
        legal_tree.bind("<<TreeviewSelect>>", self._on_select_legal_item)

        action_card = _card(right)
        action_card.pack(fill="x", pady=(0, 10))
        action_inner = tk.Frame(action_card, bg=T.BG3, padx=10, pady=10)
        action_inner.pack(fill="x")
        self.legal_selected_var = tk.StringVar(
            value="No compliance case selected")
        tk.Label(action_inner, textvariable=self.legal_selected_var,
                 bg=T.BG3, fg=T.ACCENT, font=T.F_MONO, wraplength=400,
                 justify="left").pack(anchor="w", pady=(0, 10))
        _btn(action_inner, "Refresh Legal", self.refresh_legal_dashboard,
             accent=True, small=True).pack(fill="x", pady=(0, 6))
        _btn(action_inner, "Open Disputes", self._open_legal_disputes_view,
             small=True).pack(fill="x", pady=(0, 6))
        _btn(action_inner, "Open Users", self._open_legal_users_view,
             small=True).pack(fill="x", pady=(0, 6))

        _section_label(right, "Risk & Policy Alerts").pack(
            fill="x", pady=(10, 6))
        alert_card = _card(right)
        alert_card.pack(fill="both", expand=True)
        alert_inner = tk.Frame(alert_card, bg=T.BG3, padx=10, pady=10)
        alert_inner.pack(fill="both", expand=True)
        self.legal_report_list = _listbox(alert_inner, height=10)
        self.legal_report_list.pack(fill="both", expand=True)

    def _on_select_finance_order(self, _event=None) -> None:
        if self.finance_escrow_tree is None:
            self.selected_finance_order_var.set("No finance order selected")
            return
        selected = self.finance_escrow_tree.selection()
        if not selected:
            self.selected_finance_order_var.set("No finance order selected")
            return
        order_id = selected[0]
        item = self.finance_orders_by_id.get(order_id, {})
        self.selected_finance_order_var.set(
            f"{order_id} | Status: {item.get('status') or '-'} | Buyer: {item.get('buyerName') or 'Unknown'} "
            f"| Payment: {item.get('paymentMethod') or '-'} | Total: {format_php(item.get('total'))}"
        )
        if item.get("status") in ("PAYMENT_HELD", "COMPLETED", "REFUNDED", "CANCELLED"):
            self.finance_order_status_var.set(item["status"])

    def update_selected_finance_order(self) -> None:
        if self.finance_escrow_tree is None:
            messagebox.showwarning(
                "Unavailable", "Payments & Finance is not available.")
            return
        selected = self.finance_escrow_tree.selection()
        if not selected:
            messagebox.showwarning(
                "No Selection", "Please select an escrow order first.")
            return
        order_id = selected[0]
        status = self.finance_order_status_var.get().strip()
        note = self.finance_order_note_var.get().strip() or "Finance reviewed payment status."

        def _task():
            return self.api.update_order_status(order_id, status, note)

        def _done(_):
            self._set_status(f"Finance updated {order_id} to {status}")
            self.finance_order_note_var.set("")
            self.refresh_payments_finance()
            self.refresh_orders()

        self._run_async(
            _task,
            message="Processing Finance Update…",
            sub=f"Updating escrow order {order_id} to {status}…",
            on_done=_done,
            on_error=lambda e: self._show_async_error(
                "Finance Update Failed", e),
            close_before_done=False,
        )

    def open_selected_finance_order(self) -> None:
        if self.finance_escrow_tree is None:
            return
        selected = self.finance_escrow_tree.selection()
        if not selected:
            messagebox.showwarning(
                "No Selection", "Please select an escrow order first.")
            return
        if self.orders_tab is None:
            messagebox.showwarning(
                "Unavailable", "Orders are not available for this department.")
            return
        order_id = selected[0]
        self.notebook.select(self.orders_tab)
        self.orders_filter_status.set("ALL")
        self.orders_filter_query.set(order_id)
        self.refresh_orders()

    def refresh_payments_finance(self) -> None:
        if self.finance_escrow_tree is None:
            return
        try:
            data = self.api.payments_finance_summary()
        except Exception as exc:
            if self.finance_error_var is not None:
                self.finance_error_var.set(
                    f"Finance summary unavailable: {str(exc)}")
            return

        self.payments_finance_summary_data = data
        if self.finance_error_var is not None:
            self.finance_error_var.set("")

        metrics = data.get("metrics", {})
        for key, var in self.finance_metric_vars.items():
            value = metrics.get(key, 0)
            if key in ("disputedFunds", "financeVolume"):
                var.set(format_php(value))
            else:
                var.set(str(value))

        self.finance_orders_by_id = {}
        for row_id in self.finance_escrow_tree.get_children():
            self.finance_escrow_tree.delete(row_id)
        for item in data.get("escrowOrders", []):
            order_id = item.get("id") or "-"
            self.finance_orders_by_id[order_id] = item
            self.finance_escrow_tree.insert("", tk.END, iid=order_id, values=(
                order_id,
                item.get("status") or "-",
                item.get("buyerName") or "Unknown",
                item.get("paymentMethod") or "-",
                item.get("paymentIntentId") or "Missing",
                format_php(item.get("total")),
                format_php(item.get("escrowFee")),
                format_dt(item.get("updatedAt")),
            ))

        if self.finance_payout_tree is not None:
            for row_id in self.finance_payout_tree.get_children():
                self.finance_payout_tree.delete(row_id)
            for item in data.get("payoutReadiness", []):
                seller_id = item.get("sellerId") or item.get(
                    "sellerName") or "-"
                self.finance_payout_tree.insert("", tk.END, iid=seller_id, values=(
                    item.get("sellerName") or "Unknown",
                    item.get("completedOrders", 0),
                    format_php(item.get("sellerNetAmount")),
                    item.get("payoutMethod") or "Missing",
                    "Ready" if item.get("hasPayoutAccount") else "Missing",
                    "Ready" if item.get("hasTaxId") else "Missing",
                    item.get("readiness") or "-",
                ))

        if self.finance_risk_tree is not None:
            for row_id in self.finance_risk_tree.get_children():
                self.finance_risk_tree.delete(row_id)
            for index, item in enumerate(data.get("riskSignals", [])):
                self.finance_risk_tree.insert("", tk.END, iid=f"risk-{index}", values=(
                    item.get("type") or "Review",
                    item.get("orderId") or "-",
                    item.get("status") or "-",
                    format_php(item.get("amount")),
                ))

        if self.finance_report_list is not None:
            self.finance_report_list.delete(0, tk.END)
            reporting = data.get("reporting", {})
            rows = [
                ("Subtotal", reporting.get("subtotal")),
                ("Escrow Fees", reporting.get("escrowFees")),
                ("Shipping", reporting.get("shipping")),
                ("Total Volume", reporting.get("totalVolume")),
                ("Pending Release", reporting.get("pendingRelease")),
                ("Refunded Volume", reporting.get("refundedVolume")),
                ("Disputed Volume", reporting.get("disputedVolume")),
            ]
            for label, value in rows:
                self.finance_report_list.insert(
                    tk.END, f"{label}: {format_php(value)}")

        self._set_status("Payments & Finance dashboard refreshed")

    def _build_logistics_dashboard_tab(self) -> None:
        tab = tk.Frame(self.notebook, bg=T.BG2, padx=12, pady=12)
        self.notebook.add(tab, text="  Logistics & Fulfillment  ")
        self.department_dashboard_tab = tab

        header = _card(tab)
        header.pack(fill="x", pady=(0, 10))
        header_inner = tk.Frame(header, bg=T.BG3, padx=14, pady=10)
        header_inner.pack(fill="x")
        tk.Label(header_inner, text="Logistics & Fulfillment",
                 bg=T.BG3, fg=T.TEXT, font=T.F_TITLE).pack(anchor="w")
        tk.Label(
            header_inner,
            text=(
                "Track shipment progress, coordinate courier pickups, generate shipping labels, "
                "and maintain inventory signals for the logistics order queue."
            ),
            bg=T.BG3, fg=T.TEXT2, font=T.F_UI, wraplength=1120,
            justify="left",
        ).pack(anchor="w", pady=(4, 0))
        self.logistics_dashboard_error_var = tk.StringVar(value="")
        tk.Label(header_inner, textvariable=self.logistics_dashboard_error_var,
                 bg=T.BG3, fg=T.WARNING, font=T.F_SMALL).pack(anchor="w", pady=(6, 0))

        self.logistics_metric_vars = {
            "awaitingPickup": tk.StringVar(value="-"),
            "inTransit": tk.StringVar(value="-"),
            "delivered": tk.StringVar(value="-"),
            "handoverVerified": tk.StringVar(value="-"),
            "exceptionOrders": tk.StringVar(value="-"),
            "lowStockProducts": tk.StringVar(value="-"),
        }
        metric_defs = [
            ("Awaiting Pickup", "awaitingPickup", T.WARNING),
            ("In Transit", "inTransit", T.ACCENT),
            ("Delivered", "delivered", T.SUCCESS),
            ("Handover Verified", "handoverVerified", T.ACCENT2),
            ("Exceptions", "exceptionOrders", T.DANGER),
            ("Low Stock SKUs", "lowStockProducts", T.WARNING),
        ]

        metrics = tk.Frame(tab, bg=T.BG2)
        metrics.pack(fill="x", pady=(0, 10))
        for i, (label, key, color) in enumerate(metric_defs):
            card = _card(metrics)
            card.grid(row=0, column=i, sticky="nsew", padx=3)
            inner = tk.Frame(card, bg=T.BG3, padx=10, pady=8)
            inner.pack(fill="both", expand=True)
            tk.Label(inner, text=label, bg=T.BG3, fg=T.TEXT2,
                     font=T.F_SMALL).pack(anchor="w")
            tk.Label(inner, textvariable=self.logistics_metric_vars[key],
                     bg=T.BG3, fg=color, font=T.F_METRIC).pack(anchor="w")
            metrics.columnconfigure(i, weight=1)

        body = tk.Frame(tab, bg=T.BG2)
        body.pack(fill="both", expand=True)
        left = tk.Frame(body, bg=T.BG2)
        left.pack(side="left", fill="both", expand=True, padx=(0, 6))
        right = tk.Frame(body, bg=T.BG2, width=420)
        right.pack(side="right", fill="both", padx=(6, 0))

        _section_label(left, "Logistics Work Queue").pack(
            fill="x", pady=(0, 6))
        queue_wrap, queue_tree = _dark_tree(
            left,
            columns=("id", "status", "buyer", "sellers",
                     "courier", "tracking", "created"),
            headings_cfg=[
                ("id", "Order ID", 130),
                ("status", "Status", 110),
                ("buyer", "Buyer", 140),
                ("sellers", "Sellers", 140),
                ("courier", "Courier", 120),
                ("tracking", "Tracking", 120),
                ("created", "Created", 120),
            ],
            height=12,
        )
        self.logistics_orders_tree = queue_tree
        queue_wrap.pack(fill="both", expand=True)
        queue_tree.bind("<<TreeviewSelect>>", self._on_select_logistics_order)

        action_card = _card(right)
        action_card.pack(fill="x", pady=(0, 10))
        action_inner = tk.Frame(action_card, bg=T.BG3, padx=10, pady=10)
        action_inner.pack(fill="x")
        tk.Label(action_inner, textvariable=self.selected_logistics_order_var,
                 bg=T.BG3, fg=T.ACCENT, font=T.F_MONO, wraplength=400,
                 justify="left").pack(anchor="w", pady=(0, 10))
        _btn(action_inner, "Refresh Logistics", self.refresh_logistics_dashboard,
             accent=True, small=True).pack(anchor="w", pady=(0, 6))
        _btn(action_inner, "Open Orders Queue", self._open_logistics_orders_view,
             small=True).pack(anchor="w", pady=(0, 6))
        _btn(action_inner, "Open Dispute Pipeline", self._open_logistics_disputes_view,
             small=True).pack(anchor="w", pady=(0, 6))

        row = tk.Frame(action_inner, bg=T.BG3)
        row.pack(fill="x", pady=(8, 0))
        _btn(row, "Request Pickup", self.generate_pickup_request,
             accent=True, small=True).pack(side="left", padx=(0, 8))
        _btn(row, "Create Shipping Label", self.create_shipping_label,
             small=True).pack(side="left")

    def _build_product_category_dashboard_tab(self) -> None:
        profile = self._department_profile()
        tab = tk.Frame(self.notebook, bg=T.BG2, padx=14, pady=14)
        self.notebook.add(tab, text="  Product & Category  ")
        self.product_category_dashboard_tab = tab

        header = _card(tab)
        header.pack(fill="x", pady=(0, 12))
        header_inner = tk.Frame(header, bg=T.BG3, padx=16, pady=14)
        header_inner.pack(fill="x")
        tk.Label(header_inner, text=profile["title"], bg=T.BG3,
                 fg=T.TEXT, font=T.F_TITLE).pack(anchor="w")
        tk.Label(header_inner, text=profile["purpose"], bg=T.BG3,
                 fg=T.TEXT2, font=T.F_UI, wraplength=980,
                 justify="left").pack(anchor="w", pady=(4, 0))
        self.product_category_error_var = tk.StringVar(value="")
        tk.Label(header_inner, textvariable=self.product_category_error_var,
                 bg=T.BG3, fg=T.WARNING, font=T.F_SMALL).pack(anchor="w", pady=(6, 0))

        self.product_metric_vars = {
            "totalProducts": tk.StringVar(value="-"),
            "activeProducts": tk.StringVar(value="-"),
            "incompleteProducts": tk.StringVar(value="-"),
            "lowStockProducts": tk.StringVar(value="-"),
            "hiddenOrArchivedProducts": tk.StringVar(value="-"),
            "recentlyCreatedProducts": tk.StringVar(value="-"),
        }
        metric_defs = [
            ("Total Products", "totalProducts", T.ACCENT),
            ("Active Products", "activeProducts", T.SUCCESS),
            ("Incomplete", "incompleteProducts", T.WARNING),
            ("Low Stock", "lowStockProducts", T.WARNING),
            ("Hidden / Archived", "hiddenOrArchivedProducts", T.DANGER),
            ("New This Week", "recentlyCreatedProducts", T.ACCENT2),
        ]

        metrics = tk.Frame(tab, bg=T.BG2)
        metrics.pack(fill="x", pady=(0, 12))
        for i, (label, key, color) in enumerate(metric_defs):
            card = _card(metrics)
            card.grid(row=0, column=i, sticky="nsew", padx=4)
            inner = tk.Frame(card, bg=T.BG3, padx=12, pady=10)
            inner.pack(fill="both", expand=True)
            tk.Label(inner, text=label, bg=T.BG3, fg=T.TEXT2,
                     font=T.F_SMALL).pack(anchor="w")
            tk.Label(inner, textvariable=self.product_metric_vars[key],
                     bg=T.BG3, fg=color, font=T.F_METRIC).pack(anchor="w")
            metrics.columnconfigure(i, weight=1)

        body = tk.Frame(tab, bg=T.BG2)
        body.pack(fill="both", expand=True)

        left = tk.Frame(body, bg=T.BG2)
        left.pack(side="left", fill="both", expand=True, padx=(0, 8))
        right = tk.Frame(body, bg=T.BG2, width=390)
        right.pack(side="right", fill="both", padx=(8, 0))

        # Product Review Queue (Center)
        _section_label(left, "Product Review & Standardization Queue").pack(
            fill="x", pady=(0, 8))

        filter_row = tk.Frame(left, bg=T.BG2)
        filter_row.pack(fill="x", pady=(0, 8))
        tk.Label(filter_row, text="Category Filter:", bg=T.BG2,
                 fg=T.TEXT2, font=T.F_UI).pack(side="left")
        _combo(filter_row, self.product_filter_category, [
               "ALL"] + self.ADMIN_DEPARTMENT_OPTIONS, width=25).pack(side="left", padx=8)

        # Fixed: Using hardcoded common categories until dynamically populated from summary data
        product_categories = ["Furniture", "Appliances",
                              "Kitchenware", "Bedding", "Lighting", "Storage", "Decor"]
        _combo(filter_row, self.product_filter_category, [
               "ALL"] + product_categories, width=25).pack(side="left", padx=8)
        _btn(filter_row, "⟳ Refresh Queue",
             self.refresh_product_review_queue, small=True).pack(side="left")

        tree_wrap, product_tree = _dark_tree(
            left,
            columns=("id", "name", "seller", "price", "stock",
                     "category", "condition", "status"),
            headings_cfg=[
                ("id", "ID", 100),
                ("name", "Product Name", 220),
                ("seller", "Seller", 150),
                ("price", "Price (PHP)", 90),
                ("stock", "Stock", 60),
                ("category", "Category", 130),
                ("condition", "Condition", 100),
                ("status", "Status", 80),
            ],
            height=12
        )
        self.product_review_tree = product_tree
        tree_wrap.pack(fill="both", expand=True)
        product_tree.bind("<<TreeviewSelect>>", self._on_select_product_review)

        # Action Panel
        action_card = _card(left)
        action_card.pack(fill="x", pady=(10, 0))
        action_inner = tk.Frame(action_card, bg=T.BG3, padx=14, pady=10)
        action_inner.pack(fill="x")

        self.selected_product_var = tk.StringVar(value="No product selected")
        tk.Label(action_inner, textvariable=self.selected_product_var,
                 bg=T.BG3, fg=T.ACCENT, font=T.F_MONO).pack(anchor="w", pady=(0, 8))

        input_row = tk.Frame(action_inner, bg=T.BG3)
        input_row.pack(fill="x")

        tk.Label(input_row, text="Action Flag", bg=T.BG3,
                 fg=T.TEXT2, font=T.F_UI).pack(side="left")
        _combo(input_row, self.product_review_flag_var, [
               "STANDARD", "INCOMPLETE", "DUPLICATE", "MISLEADING", "PROMOTED"], width=15).pack(side="left", padx=8)

        tk.Label(input_row, text="Admin Note", bg=T.BG3, fg=T.TEXT2,
                 font=T.F_UI).pack(side="left", padx=(10, 0))
        _entry(input_row, self.product_review_note_var, width=45).pack(
            side="left", padx=8, fill="x", expand=True)

        btn_row = tk.Frame(action_inner, bg=T.BG3)
        btn_row.pack(fill="x", pady=(10, 0))

        _btn(btn_row, "Approve & Standardize", lambda: self.submit_product_review(
            True), accent=True, small=True).pack(side="left", padx=(0, 8))
        _btn(btn_row, "Flag / Hide Listing", lambda: self.submit_product_review(False),
             danger=True, small=True).pack(side="left")

        # Summary and health (Right)
        _section_label(right, "Category Health").pack(fill="x", pady=(0, 8))
        cat_card = _card(right)
        cat_card.pack(fill="both", expand=True, pady=(0, 10))
        cat_inner = tk.Frame(cat_card, bg=T.BG3, padx=8, pady=8)
        cat_inner.pack(fill="both", expand=True)
        product_category_list = _listbox(cat_inner, height=9)
        self.product_category_list = product_category_list
        product_category_list.pack(fill="both", expand=True)

        _section_label(right, "Recent Listings").pack(fill="x", pady=(0, 8))
        recent_card = _card(right)
        recent_card.pack(fill="both", expand=True)
        recent_inner = tk.Frame(recent_card, bg=T.BG3, padx=8, pady=8)
        recent_inner.pack(fill="both", expand=True)
        product_recent_list = _listbox(recent_inner, height=9)
        self.product_recent_list = product_recent_list
        product_recent_list.pack(fill="both", expand=True)

    def refresh_product_review_queue(self) -> None:
        if self.product_review_tree is None:
            return
        try:
            category = self.product_filter_category.get()
            data = self.api.list_products(
                category=category, status="active", limit=150)
            products = data.get("products", [])

            for row_id in self.product_review_tree.get_children():
                self.product_review_tree.delete(row_id)

            for p in products:
                self.product_review_tree.insert("", tk.END, iid=p["id"], values=(
                    p["id"][:8],
                    p.get("name", "Untitled"),
                    p.get("sellerName", "Unknown"),
                    f"{p.get('price', 0):.2f}",
                    p.get("stock", 0),
                    p.get("category", "General"),
                    p.get("condition", "Used"),
                    "Active" if p.get("isActive") else "Hidden"
                ))
            self._set_status(
                f"Refreshed product review queue ({len(products)} items)")
        except Exception as exc:
            messagebox.showerror("Product Load Error", str(exc))

    def _on_select_product_review(self, _event=None) -> None:
        tree = self.product_review_tree
        if tree is None:
            self.selected_product_var.set("No product selected")
            return

        selected = tree.selection()

        if not selected:
            self.selected_product_var.set("No product selected")
            return

        pid = selected[0]

        # In a real app, we'd fetch full detail here. For now, we use the tree row.
        vals = tree.item(pid, "values")
        self.selected_product_var.set(
            f"Selected: {vals[1]} (ID: {pid[:8]}) | Category: {vals[5]}")
        self.product_review_note_var.set("")

    def submit_product_review(self, approve: bool) -> None:
        tree = self.product_review_tree
        if tree is None:
            messagebox.showwarning(
                "Unavailable", "Product review is not available.")
            return

        selected = tree.selection()
        if not selected:
            messagebox.showwarning(
                "No Selection", "Please select a product to review.")
            return

        pid = selected[0]
        note = self.product_review_note_var.get().strip()
        flag = self.product_review_flag_var.get()

        if not note and not approve:
            messagebox.showwarning(
                "Missing Note", "Please provide a reason/note when flagging a listing.")
            return

        action_label = "Standardizing" if approve else "Flagging"

        def _task():
            return self.api.update_product_review(
                product_id=pid,
                is_active=approve,
                note=note or (
                    "Listing standardized." if approve else "Administrative flag."),
                flags=[flag] if flag != "STANDARD" else [],
            )

        def _done(_):
            action = "standardized" if approve else "flagged/hidden"
            self._set_status(f"Product {pid[:8]} {action}")
            self.refresh_product_review_queue()
            self.refresh_product_category_summary()
            self.product_review_note_var.set("")

        self._run_async(
            _task,
            message=f"{action_label} Listing…",
            sub=f"Submitting review decision for product {pid[:8]}…",
            on_done=_done,
            on_error=lambda e: self._show_async_error("Review Failed", e),
            close_before_done=False,
        )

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
        tree_wrap, orders_tree = _dark_tree(tab,
                                            columns=(
                                                "id", "status", "buyer", "courier", "tracking", "total", "items", "sellers", "created"),
                                            headings_cfg=[
                                                ("id",      "Order ID", 140),
                                                ("status",  "Status",   110),
                                                ("buyer",   "Buyer",    150),
                                                ("courier", "Courier",  120),
                                                ("tracking", "Tracking", 130),
                                                ("total",   "Total",    90),
                                                ("items",   "Items",     60),
                                                ("sellers", "Sellers",   70),
                                                ("created", "Created",  130),
                                            ], height=16)
        self.orders_tree = orders_tree
        tree_wrap.pack(fill="both", expand=True)
        orders_tree.bind("<<TreeviewSelect>>", self._on_select_order)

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

        tree_wrap, disputes_tree = _dark_tree(tab,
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
        self.disputes_tree = disputes_tree
        tree_wrap.pack(fill="both", expand=True)
        disputes_tree.bind("<<TreeviewSelect>>", self._on_select_dispute)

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
        reason_row = tk.Frame(inner, bg=T.BG3)
        reason_row.pack(fill="x", pady=(8, 0))
        tk.Label(reason_row, text="Correction Reason (required for DELIVERED)",
                 bg=T.BG3, fg=T.TEXT2, font=T.F_UI).pack(side="left")
        _entry(reason_row, self.dispute_update_reason, width=72).pack(
            side="left", padx=6, fill="x", expand=True)

    # ── USERS TAB ───────────────────────────────────────────────────────────
    def _build_users_tab(self) -> None:
        role_scope = self._department_user_role_scope()
        role_values = self._department_user_role_values()
        seller_type_values = self.SELLER_TYPE_OPTIONS if role_scope != "buyer" else [
            "ALL"]

        tab = tk.Frame(self.notebook, bg=T.BG2, padx=10, pady=10)
        self.notebook.add(
            tab, text=f"  {self._department_users_tab_label()}  ")
        self.users_tab = tab

        ctrl = tk.Frame(tab, bg=T.BG2)
        ctrl.pack(fill="x", pady=(0, 10))

        self.users_filter_role = tk.StringVar(value=role_scope or "ALL")
        self.users_filter_seller_type = tk.StringVar(value="ALL")
        self.users_filter_query = tk.StringVar(value="")
        self.users_include_deleted = tk.BooleanVar(value=False)

        tk.Label(ctrl, text="Role", bg=T.BG2, fg=T.TEXT2,
                 font=T.F_UI).pack(side="left")
        role_combo = _combo(ctrl, self.users_filter_role,
                            role_values, width=12)
        if role_scope:
            role_combo.configure(state="disabled")
        role_combo.pack(side="left", padx=(6, 12))
        tk.Label(ctrl, text="Seller Type", bg=T.BG2,
                 fg=T.TEXT2, font=T.F_UI).pack(side="left")
        seller_type_combo = _combo(
            ctrl, self.users_filter_seller_type, seller_type_values, width=12)
        if role_scope == "buyer":
            seller_type_combo.configure(state="disabled")
        seller_type_combo.pack(side="left", padx=(6, 12))
        tk.Label(ctrl, text="Search", bg=T.BG2,
                 fg=T.TEXT2, font=T.F_UI).pack(side="left")
        _entry(ctrl, self.users_filter_query,
               width=24).pack(side="left", padx=6)
        ttk.Checkbutton(ctrl, text="Include deleted",
                        variable=self.users_include_deleted).pack(side="left", padx=(10, 0))
        _btn(ctrl, "⟳ Refresh", self.refresh_users,
             small=True).pack(side="left", padx=(10, 0))

        tree_wrap, users_tree = _dark_tree(tab,
                                           columns=("id", "name", "email", "role", "seller_type",
                                                    "verified", "listing", "rating", "orders", "deletion", "created"),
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
                                               ("listing",
                                                "Can List",     80),
                                               ("rating",
                                                "Rating",       70),
                                               ("orders",
                                                "Orders",       70),
                                               ("deletion",
                                                "Deletion",    210),
                                               ("created",
                                                "Created",     140),
                                           ], height=16)
        self.users_tree = users_tree
        tree_wrap.pack(fill="both", expand=True)
        users_tree.bind("<<TreeviewSelect>>", self._on_select_user)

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

        role_value = self._current_admin_role()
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

        tree_wrap, admin_members_tree = _dark_tree(members_box,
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
        self.admin_members_tree = admin_members_tree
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

        tree_wrap2, admin_invites_tree = _dark_tree(invites_box,
                                                    columns=(
                                                        "id", "email", "department", "role", "status", "expires", "created"),
                                                    headings_cfg=[
                                                        ("id",
                                                         "Invite ID", 130),
                                                        ("email",
                                                         "Email",     180),
                                                        ("department",
                                                         "Dept",      110),
                                                        ("role",
                                                         "Role",      100),
                                                        ("status",
                                                         "Status",     90),
                                                        ("expires",
                                                         "Expires",   130),
                                                        ("created",
                                                         "Created",   130),
                                                    ], height=9)
        self.admin_invites_tree = admin_invites_tree
        tree_wrap2.pack(fill="both", expand=True)
        admin_invites_tree.bind(
            "<<TreeviewSelect>>", self._on_select_invite)

        # Create invite panel
        create_card = _card(invites_box)
        create_card.pack(fill="x", pady=(10, 0))
        ci = tk.Frame(create_card, bg=T.BG3, padx=14, pady=10)
        ci.pack(fill="x")
        _section_label(ci, "Create Admin Invite").pack(fill="x", pady=(0, 8))

        self.create_invite_email_var = tk.StringVar()
        self.create_invite_department_var = tk.StringVar(
            value=self.ACCESS_CODE_DEPARTMENT_OPTIONS[0])
        self.create_invite_role_var = tk.StringVar()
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
        tk.Label(row1, text="Department", bg=T.BG3, fg=T.TEXT2,
                 font=T.F_UI).pack(side="left")
        self.create_invite_department_combo = _combo(
            row1, self.create_invite_department_var, self.ACCESS_CODE_DEPARTMENT_OPTIONS, width=13
        )
        self.create_invite_department_combo.pack(side="left", padx=(6, 12))
        tk.Label(row1, text="Role", bg=T.BG3, fg=T.TEXT2,
                 font=T.F_UI).pack(side="left")
        self.create_invite_role_combo = _combo(
            row1, self.create_invite_role_var, self.ADMIN_ROLE_OPTIONS, width=13
        )
        self.create_invite_role_combo.pack(side="left", padx=(6, 12))
        tk.Label(row1, text="Expires (hrs)", bg=T.BG3,
                 fg=T.TEXT2, font=T.F_UI).pack(side="left")
        _entry(row1, self.create_invite_hours_var,
               width=6).pack(side="left", padx=(6, 10))
        _btn(row1, "Create Invite", self.create_admin_invite, accent=True, small=True
             ).pack(side="left")
        self.create_invite_role_var.set(self.ADMIN_ROLE_OPTIONS[0])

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
        if self.admin_members_tree is None or self.admin_invites_tree is None:
            return
        self.refresh_admin_members()
        self.refresh_admin_invites()

    def refresh_admin_members(self) -> None:
        if self.admin_members_tree is None:
            return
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
        if self.admin_invites_tree is None:
            return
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
                row["id"], row.get("email") or "", row.get("department") or "",
                row.get("adminRole") or "",
                self._invite_status_text(row),
                format_dt(row.get("expiresAt")), format_dt(
                    row.get("createdAt")),
            ))

    def _on_select_invite(self, _event=None) -> None:
        if self.admin_invites_tree is None:
            self.selected_invite_var.set("No invite selected")
            return
        selected = self.admin_invites_tree.selection()
        if not selected:
            self.selected_invite_var.set("No invite selected")
            return
        invite_id = selected[0]
        row = self.invites_by_id.get(invite_id, {})
        self.selected_invite_var.set(
            f"{invite_id}  |  {row.get('email')}  |  "
            f"{row.get('department')}  |  {row.get('adminRole')}  |  {self._invite_status_text(row)}"
        )

    def create_admin_invite(self) -> None:
        if self.admin_invites_tree is None:
            messagebox.showwarning(
                "Unavailable", "Admin Team tools are not available for this department.")
            return
        email = self.create_invite_email_var.get().strip()
        department = self.create_invite_department_var.get().strip().upper()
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

        def _task():
            return self.api.create_admin_invite(
                email=email, department=department, admin_role=role, expires_hours=hours)

        def _done(payload):
            invite_code = payload.get("inviteCode") or payload.get(
                "accessCode") or "(not returned)"
            assigned_id = payload.get("assignedEmployeeId") or None
            if assigned_id:
                self.generated_invite_code_var.set(
                    f"Access Code (share securely): {invite_code}  |  Employee ID: {assigned_id}")
            else:
                self.generated_invite_code_var.set(
                    f"Access Code (share securely): {invite_code}")
            self._set_status("Admin access created")
            self.refresh_admin_invites()

        self._run_async(
            _task,
            message="Creating Invitation…",
            sub=f"Sending invite to {email}…",
            on_done=_done,
            on_error=lambda e: self._show_async_error(
                "Create Invite Failed", e),
            close_before_done=False,
        )

    def revoke_selected_invite(self) -> None:
        if self.admin_invites_tree is None:
            messagebox.showwarning(
                "Unavailable", "Admin Team tools are not available for this department.")
            return
        selected = self.admin_invites_tree.selection()
        if not selected:
            messagebox.showwarning(
                "No Selection", "Please select an invite first.")
            return
        invite_id = selected[0]

        def _task():
            return self.api.revoke_admin_invite(invite_id)

        def _done(_):
            self._set_status(f"Invite revoked: {invite_id}")
            self.refresh_admin_invites()

        self._run_async(
            _task,
            message="Revoking Invitation…",
            sub=f"Invalidating invite {invite_id}…",
            on_done=_done,
            on_error=lambda e: self._show_async_error(
                "Revoke Invite Failed", e),
            close_before_done=False,
        )

    def _refresh_all(self) -> None:
        def _task():
            return None

        def _done(_):
            if self.metric_vars:
                self.refresh_overview()
            if self.product_metric_vars:
                self.refresh_product_category_summary()
            if self.product_review_tree is not None:
                self.refresh_product_review_queue()
            if self.seller_onboarding_tree is not None and self.seller_performance_tree is not None:
                self.refresh_seller_management()
            if self.buyer_support_cases_tree is not None:
                self.refresh_buyer_support()
            if self.finance_escrow_tree is not None:
                self.refresh_payments_finance()
            if self.orders_tree is not None:
                self.refresh_orders()
            if self.logistics_orders_tree is not None:
                self.refresh_logistics_dashboard()
            if self.disputes_tree is not None:
                self.refresh_disputes()
            if self.users_tree is not None:
                self.refresh_users()
            if self.admin_members_tree is not None and self.admin_invites_tree is not None:
                self.refresh_admin_team()

        self._run_async(
            _task,
            message="Refreshing Data…",
            sub="Loading latest records from server…",
            on_done=_done,
            close_before_done=False,
        )

    def refresh_product_category_summary(self) -> None:
        try:
            data = self.api.product_category_summary()
        except Exception as exc:
            if self.product_category_error_var is not None:
                self.product_category_error_var.set(
                    f"Summary unavailable: {str(exc)}")
            return

        self.product_category_summary = data
        if self.product_category_error_var is not None:
            self.product_category_error_var.set("")

        metrics = data.get("metrics", {})
        for key, var in self.product_metric_vars.items():
            var.set(str(metrics.get(key, 0)))

        if self.product_category_list is not None:
            self.product_category_list.delete(0, tk.END)
            categories = data.get("categories", [])
            if categories:
                for row in categories:
                    self.product_category_list.insert(
                        tk.END,
                        f"{row.get('category') or 'Uncategorized'}  |  {row.get('count', 0)} product(s)",
                    )
            else:
                self.product_category_list.insert(
                    tk.END, "No category activity found.")

        if self.product_recent_list is not None:
            self.product_recent_list.delete(0, tk.END)
            recent = data.get("recentProducts", [])
            if recent:
                for row in recent:
                    active = "Active" if row.get("isActive") else "Hidden"
                    self.product_recent_list.insert(
                        tk.END,
                        f"{row.get('name') or 'Untitled'}  |  {row.get('category') or 'Uncategorized'}  |  {active}",
                    )
            else:
                self.product_recent_list.insert(
                    tk.END, "No recent listings found.")

    def refresh_overview(self) -> None:
        if self.recent_orders_list is None or self.recent_disputes_list is None:
            return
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
        if self.orders_tree is None:
            return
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
                item.get("courierPartner") or "-",
                item.get("courierTrackingId") or "-",
                f"{item['total']:.2f}", item["itemCount"],
                item["sellerCount"], format_dt(item["createdAt"]),
            ))

    def refresh_disputes(self) -> None:
        if self.disputes_tree is None:
            return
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
        if self.users_tree is None:
            return
        role_scope = self._department_user_role_scope()
        role_filter = role_scope or self.users_filter_role.get()
        seller_type_filter = (
            self.users_filter_seller_type.get()
            if role_filter == "seller"
            else "ALL"
        )
        if role_scope:
            self.users_filter_role.set(role_scope)
        if role_filter != "seller":
            self.users_filter_seller_type.set("ALL")
        try:
            data = self.api.list_users(
                role=role_filter,
                seller_type=seller_type_filter,
                query=self.users_filter_query.get().strip(),
                include_deleted=self.users_include_deleted.get(),
                limit=250,
            )
        except Exception as exc:
            messagebox.showerror("Users Error", str(exc))
            return
        users = data.get("users", [])
        if self._current_department() in (
            "PAYMENTS_AND_FINANCE", "LOGISTICS_AND_FULFILLMENT",
            "MARKETING_AND_GROWTH", "LEGAL_AND_COMPLIANCE",
        ):
            users = [item for item in users if str(
                item.get("role") or "").lower() in ("buyer", "seller")]
        self.users_by_id = {item["id"]: item for item in users}
        for r in self.users_tree.get_children():
            self.users_tree.delete(r)
        for item in users:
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
                "Yes" if item.get("sellerCanSell") else "No",
                f"{float(item.get('avgRating') or 0):.1f}",
                int(item.get("totalOrders") or 0),
                del_text, format_dt(item.get("createdAt")),
            ))

    def _on_select_order(self, _event=None) -> None:
        if self.orders_tree is None:
            self.selected_order_var.set("No order selected")
            return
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
        if self.orders_tree is None:
            messagebox.showwarning(
                "Unavailable", "Orders are not available for this department.")
            return
        selected = self.orders_tree.selection()
        if not selected:
            messagebox.showwarning(
                "No Selection", "Please select an order first.")
            return
        order_id = selected[0]
        status = self.order_update_status.get().strip()
        note = self.order_update_note.get().strip()

        def _task():
            return self.api.update_order_status(order_id, status, note)

        def _done(_):
            self._set_status(f"Order {order_id} updated to {status}")
            self.refresh_orders()
            self.refresh_overview()

        self._run_async(
            _task,
            message="Updating Order…",
            sub=f"Setting status to {status}…",
            on_done=_done,
            on_error=lambda e: self._show_async_error("Update Failed", e),
            close_before_done=False,
        )

    def _on_select_dispute(self, _event=None) -> None:
        if self.disputes_tree is None:
            self.selected_dispute_var.set("No dispute selected")
            return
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
        if self.disputes_tree is None:
            messagebox.showwarning(
                "Unavailable", "Disputes are not available for this department.")
            return
        selected = self.disputes_tree.selection()
        if not selected:
            messagebox.showwarning(
                "No Selection", "Please select a dispute first.")
            return
        dispute_id = selected[0]
        status = self.dispute_update_status.get().strip()
        resolution = self.dispute_update_note.get().strip()
        order_status = self.dispute_update_order_status.get().strip()
        reason = self.dispute_update_reason.get().strip()

        def _task():
            return self.api.update_dispute(dispute_id, status, resolution, order_status, reason)

        def _done(_):
            self._set_status(f"Dispute {dispute_id} updated to {status}")
            self.refresh_disputes()
            self.refresh_orders()
            self.refresh_overview()

        self._run_async(
            _task,
            message="Submitting Dispute Resolution…",
            sub=f"Updating dispute status to {status}…",
            on_done=_done,
            on_error=lambda e: self._show_async_error("Update Failed", e),
            close_before_done=False,
        )

    def _on_select_user(self, _event=None) -> None:
        if self.users_tree is None:
            self.selected_user_var.set("No user selected")
            return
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
        if self.users_tree is None:
            messagebox.showwarning(
                "Unavailable", "Users are not available for this department.")
            return
        selected = self.users_tree.selection()
        if not selected:
            messagebox.showwarning(
                "No Selection", "Please select a user first.")
            return
        uid = selected[0]
        label = "verified" if value else "unverified"

        def _task():
            return self.api.set_user_verified(uid, value)

        def _done(_):
            self._set_status(f"User verification updated ({label})")
            self.refresh_users()

        self._run_async(
            _task,
            message=f"{'Verifying' if value else 'Unverifying'} Account…",
            sub=f"Updating verification status for user {uid}…",
            on_done=_done,
            on_error=lambda e: self._show_async_error(
                "Verification Update Failed", e),
            close_before_done=False,
        )


# ── Entry point ──────────────────────────────────────────────────────────────
def main() -> None:
    app = AdminSystemApp()
    app.mainloop()


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        sys.exit(0)
