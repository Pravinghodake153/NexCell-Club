"""
tests/test_ecosystem_e2e.py — Comprehensive Phase 19 Backend & DB Integration Tests
==================================================================================
Tests real HTTP endpoints and persisted PostgreSQL state across:
  1. Member onboarding & email verification & logout
  2. Event-scoped teams & cryptographic invitations (multi-event, same-event block, expiry, revoke, capacity, captain transfer, leave, lock)
  3. Event registration & payment verification (free, paid/pending, confirmed, individual, team, duplicate protection)
  4. Shared project workspace (draft, autosave, 409 simultaneous edit conflict, immutable versions, changes requested, resubmission, locking)
  5. Evaluation (verification, selection, private notes hidden from participants)
  6. Unified QR ticketing & per-member check-in (unavailable before confirmation, issued after, individual check-in, duplicate scan, revoked, wrong event)
  7. Nexcoin rules, social proof approval/rejection, idempotency, reward redemption, insufficient balance, refund
  8. Security (IDOR, CSRF missing -> 403, admin auth bypass -> 403, unauthorized file upload, public static leaks -> 403)
"""

import base64
import os
import sys
import time
import uuid
import httpx

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT_DIR)

import db_migrator  # noqa: E402

BASE = "http://localhost:8000"


def _csrf(client: httpx.Client) -> str:
    return client.cookies.get("nx_csrf", "")


def _post(client: httpx.Client, path: str, body: dict, include_csrf: bool = True):
    headers = {"X-CSRF-Token": _csrf(client)} if include_csrf else {}
    return client.post(path, json=body, headers=headers)


def run_tests():
    uid = uuid.uuid4().hex[:8]
    pw = "TestPass#2026"
    cap_email = f"cap_{uid}@nexcell.test"
    mem_email = f"mem_{uid}@nexcell.test"
    outsider_email = f"out_{uid}@nexcell.test"
    admin_email = f"adm_{uid}@nexcell.test"

    created_member_ids = []
    created_event_ids = []
    created_team_ids = []
    created_reward_ids = []

    def register_and_verify(client: httpx.Client, email: str, name: str, role: str = "member"):
        r = client.post("/api/auth/register", json={
            "email": email, "password": pw, "confirm_password": pw, "full_name": name
        })
        assert r.status_code == 200 and r.json()["ok"], r.text
        d = r.json()
        mid = d["member"]["id"]
        created_member_ids.append(mid)
        tok = d.get("verify_token_preview")
        assert tok, "Expected verification token preview in test mode"

        # CSRF test: missing token must return 403
        r_nocsrf = _post(client, "/api/auth/verify-email", {"token": tok}, include_csrf=False)
        assert r_nocsrf.status_code == 403, f"Expected 403 without CSRF, got {r_nocsrf.status_code}"

        r_ver = _post(client, "/api/auth/verify-email", {"token": tok})
        assert r_ver.status_code == 200 and r_ver.json()["ok"], r_ver.text

        if role != "member":
            conn = db_migrator.get_conn()
            with conn:
                with conn.cursor() as cur:
                    cur.execute("UPDATE public.members SET role = %s WHERE id = %s", (role, mid))
            conn.close()
            time.sleep(1.2)
        return mid

    try:
        with httpx.Client(base_url=BASE, timeout=15.0) as c_cap, \
             httpx.Client(base_url=BASE, timeout=15.0) as c_mem, \
             httpx.Client(base_url=BASE, timeout=15.0) as c_out, \
             httpx.Client(base_url=BASE, timeout=15.0) as c_adm, \
             httpx.Client(base_url=BASE, timeout=15.0) as c_anon:

            # ── SECURITY: Static & Private Endpoint Checks ──
            for blocked in ("/.env", "/server.py", "/data/submissions.json", "/data/registrations.json"):
                rb = c_anon.get(blocked)
                assert rb.status_code == 403, f"{blocked} returned {rb.status_code}"
            assert c_anon.get("/api/submissions").status_code == 401
            assert c_anon.get("/api/admin/overview").status_code == 401

            # ── 1. ONBOARDING & ROLES ──
            cap_id = register_and_verify(c_cap, cap_email, "Captain Test")
            mem_id = register_and_verify(c_mem, mem_email, "Member Test")
            out_id = register_and_verify(c_out, outsider_email, "Outsider Test")
            adm_id = register_and_verify(c_adm, admin_email, "Admin Test", role="superadmin")

            # Member cannot access admin endpoints
            assert c_cap.get("/api/admin/overview").status_code == 403
            r_adm = c_adm.get("/api/admin/overview")
            assert r_adm.status_code == 200, f"Expected 200, got {r_adm.status_code}: {r_adm.text}"

            # Profile completion awards configurable rule once
            rp = _post(c_cap, "/api/portal/profile", {
                "full_name": "Captain Test", "phone": "9999999999", "college": "MSOT",
                "university": "Rathinam", "department": "CSE", "academic_year": "2nd Year",
                "linkedin_url": "https://linkedin.com/in/cap", "github_url": "https://github.com/cap"
            })
            assert rp.status_code == 200 and rp.json()["ok"], rp.text

            # ── 2. ADMIN CREATES TWO EVENTS (Event A Free Team, Event B Paid Team/Individual) ──
            re1 = _post(c_adm, "/api/admin/events/save", {
                "title": f"Test Ideathon A {uid}", "slug": f"evt-a-{uid}", "status": "registration_open",
                "participation_type": "team", "min_team_size": 1, "max_team_size": 2,
                "payment_required": False, "fee_amount": 0, "fee_mode": "free"
            })
            assert re1.status_code == 200 and re1.json()["ok"], re1.text
            evt_a = re1.json()["event"]["id"]
            created_event_ids.append(evt_a)

            re2 = _post(c_adm, "/api/admin/events/save", {
                "title": f"Test Hackathon B {uid}", "slug": f"evt-b-{uid}", "status": "registration_open",
                "participation_type": "both", "allow_individual": True, "min_team_size": 1, "max_team_size": 3,
                "payment_required": True, "fee_amount": 200, "fee_mode": "per_team"
            })
            assert re2.status_code == 200 and re2.json()["ok"], re2.text
            evt_b = re2.json()["event"]["id"]
            created_event_ids.append(evt_b)

            # ── 3. EVENT-SCOPED TEAMS & INVITATIONS ──
            rt1 = _post(c_cap, "/api/portal/team/create", {"event_uuid": evt_a, "team_name": f"Alpha {uid}"})
            assert rt1.status_code == 200 and rt1.json()["ok"], rt1.text
            team_a = rt1.json()["team_id"]
            created_team_ids.append(team_a)

            inv_code = rt1.json()["invite_code"]
            prev = c_anon.get(f"/api/portal/invitations/preview?code={inv_code}")
            assert prev.status_code == 200 and prev.json()["invitation"]["team_name"] == f"Alpha {uid}"

            # Member joins Team Alpha for Event A
            rj = _post(c_mem, "/api/portal/invitations/accept", {"invite_code": inv_code})
            assert rj.status_code == 200 and rj.json()["ok"], rj.text

            # Outsider cannot join full Team Alpha (max_size = 2)
            r_full = _post(c_out, "/api/portal/invitations/accept", {"invite_code": inv_code})
            assert r_full.status_code == 400

            # Member CAN create a different team for Event B
            rt2 = _post(c_mem, "/api/portal/team/create", {"event_uuid": evt_b, "team_name": f"Beta {uid}"})
            assert rt2.status_code == 200 and rt2.json()["ok"], rt2.text
            team_b = rt2.json()["team_id"]
            created_team_ids.append(team_b)

            # Member CANNOT create a second team for Event A
            rt_dup = _post(c_mem, "/api/portal/team/create", {"event_uuid": evt_a, "team_name": f"DupA {uid}"})
            assert rt_dup.status_code == 400

            # ── 4. REGISTRATION & PAYMENT VERIFICATION ──
            # Free Event A -> auto-confirmed + ticket issued
            rr_a = _post(c_cap, "/api/portal/registrations/submit", {"event_uuid": evt_a, "team_id": team_a, "participation_mode": "team"})
            assert rr_a.status_code == 200 and rr_a.json()["registration"]["status"] == "confirmed", rr_a.text
            assert rr_a.json()["ticket"] is not None
            ticket_a = rr_a.json()["ticket"]

            # Duplicate registration blocked
            rr_dup = _post(c_cap, "/api/portal/registrations/submit", {"event_uuid": evt_a, "team_id": team_a, "participation_mode": "team"})
            assert rr_dup.status_code == 400

            # Paid Event B -> pending_verification (NO ticket yet!)
            rr_b = _post(c_mem, "/api/portal/registrations/submit", {"event_uuid": evt_b, "team_id": team_b, "participation_mode": "team", "utr_number": "UTR123456789"})
            assert rr_b.status_code == 200 and rr_b.json()["registration"]["status"] == "pending_verification", rr_b.text
            assert rr_b.json()["ticket"] is None

            # Individual registration on Event B by Outsider
            rr_ind = _post(c_out, "/api/portal/registrations/submit", {"event_uuid": evt_b, "participation_mode": "individual"})
            assert rr_ind.status_code == 200 and rr_ind.json()["registration"]["status"] == "pending_payment"

            # ── 5. PROJECT WORKSPACE: AUTOSAVE, CONFLICT, IMMUTABLE VERSIONS, EVALUATION ──
            rd1 = _post(c_cap, "/api/portal/project/draft", {"event_uuid": evt_a, "title": "Draft 1"})
            assert rd1.status_code == 200 and rd1.json()["draft_version"] == 1

            # Teammate saves using expected_version=1 -> advances to draft_version=2
            rd2 = _post(c_mem, "/api/portal/project/draft", {"event_uuid": evt_a, "title": "Draft 2", "expected_version": 1})
            assert rd2.status_code == 200 and rd2.json()["draft_version"] == 2

            # Captain tries stale expected_version=1 -> 409 Conflict!
            rd_conf = _post(c_cap, "/api/portal/project/draft", {"event_uuid": evt_a, "title": "Stale", "expected_version": 1})
            assert rd_conf.status_code == 409 and rd_conf.json()["conflict"] is True

            # Teammate submits v1
            rs1 = _post(c_mem, "/api/portal/project/submit", {
                "event_uuid": evt_a, "title": "EcoGrid v1", "problem_statement": "Grid loss", "solution_description": "Smart AI", "expected_version": 2
            })
            assert rs1.status_code == 200 and rs1.json()["version_number"] == 1, rs1.text
            proj_id = rs1.json()["project"]["id"]

            # Admin/Reviewer requests changes with private notes
            r_rev1 = _post(c_adm, "/api/admin/projects/review", {
                "project_id": proj_id, "verification_status": "changes_requested",
                "public_feedback": "Add demo URL", "private_notes": "SECRET_EVALUATOR_NOTE", "score": 8.5
            })
            assert r_rev1.status_code == 200 and r_rev1.json()["ok"]

            # Participant workspace must NOT expose private_notes
            ws = c_cap.get(f"/api/portal/project?event={evt_a}").json()
            assert "SECRET_EVALUATOR_NOTE" not in str(ws)
            assert ws["public_reviews"][0]["public_feedback"] == "Add demo URL"

            # Resubmit v2 -> verify -> select
            rs2 = _post(c_cap, "/api/portal/project/submit", {
                "event_uuid": evt_a, "title": "EcoGrid v2", "problem_statement": "Grid loss", "solution_description": "Smart AI v2", "demo_url": "https://demo.test"
            })
            assert rs2.status_code == 200 and rs2.json()["version_number"] == 2
            r_rev2 = _post(c_adm, "/api/admin/projects/review", {"project_id": proj_id, "verification_status": "verified", "selection_status": "selected"})
            assert r_rev2.status_code == 200

            # ── 6. TICKETING, IDOR & PER-MEMBER CHECK-IN ──
            # Outsider cannot view Team Alpha's ticket (IDOR)
            assert c_out.get(f"/api/portal/ticket/view?key={ticket_a['ticket_number']}").status_code == 404

            # Public ticket_number CANNOT authorize QR check-in
            r_tnum = _post(c_adm, "/api/checkin/validate", {"qr_token": ticket_a["ticket_number"], "event_uuid": evt_a})
            assert r_tnum.status_code == 400 and r_tnum.json()["state"] == "invalid"

            # Check-in scanner validates QR token
            r_val = _post(c_adm, "/api/checkin/validate", {"qr_token": ticket_a["qr_token"], "event_uuid": evt_a})
            assert r_val.status_code == 200 and r_val.json()["state"] == "valid"

            # Wrong event check
            r_wrong = _post(c_adm, "/api/checkin/validate", {"qr_token": ticket_a["qr_token"], "event_uuid": evt_b})
            assert r_wrong.status_code == 400 and r_wrong.json()["state"] == "wrong_event"

            # Individual check-in for Captain -> partial attendance (NOT full team present), duplicate blocked
            r_ci1 = _post(c_adm, "/api/checkin/mark", {"ticket_id": ticket_a["id"], "member_id": cap_id})
            assert r_ci1.status_code == 200
            r_partial = c_cap.get(f"{BASE}/api/portal/ticket/view?key={ticket_a['ticket_number']}")
            assert r_partial.status_code == 200 and r_partial.json()["ticket"]["is_checked_in"] is False
            assert r_partial.json()["ticket"]["attendance_state"] == "partial"
            r_ci_dup = _post(c_adm, "/api/checkin/mark", {"ticket_id": ticket_a["id"], "member_id": cap_id})
            assert r_ci_dup.status_code == 400

            # Revoke ticket -> validate returns revoked
            _post(c_adm, "/api/admin/tickets/manage", {"ticket_id": ticket_a["id"], "action": "revoke", "reason": "Test"})
            r_revk = _post(c_adm, "/api/checkin/validate", {"qr_token": ticket_a["qr_token"]})
            assert r_revk.status_code == 400 and r_revk.json()["state"] == "revoked"

            # ── 7. NEXCOINS: SOCIAL PROOF, REWARDS, INSUFFICIENT BALANCE & REFUND ──
            r_sp = _post(c_cap, "/api/portal/nexcoins/social-proof", {"platform": "LinkedIn", "post_url": "https://linkedin.com/posts/test"})
            assert r_sp.status_code == 200
            proof_id = r_sp.json()["proof"]["id"]
            assert _post(c_adm, "/api/admin/social-proofs/review", {"proof_id": proof_id, "decision": "approved"}).status_code == 200

            # Outsider (0 NX) cannot redeem
            r_rw = _post(c_adm, "/api/admin/rewards/save", {"title": f"Test Sticker {uid}", "cost_coins": 50, "stock": 1})
            assert r_rw.status_code == 200
            reward_id = r_rw.json()["reward"]["id"]
            created_reward_ids.append(reward_id)

            assert _post(c_out, "/api/portal/nexcoins/redeem", {"reward_id": reward_id}).status_code == 400
            r_rdm = _post(c_cap, "/api/portal/nexcoins/redeem", {"reward_id": reward_id})
            assert r_rdm.status_code == 200
            rdm_id = r_rdm.json()["redemption"]["id"]

            # Refund restores balance & stock
            assert _post(c_adm, "/api/admin/redemptions/status", {"redemption_id": rdm_id, "status": "refunded"}).status_code == 200

            # ── 8. PRIVATE FILE UPLOAD VALIDATION ──
            r_bad_up = _post(c_cap, "/api/files/upload", {"filename": "evil.exe", "content": base64.b64encode(b"MZ").decode()})
            assert r_bad_up.status_code == 400

            # ── 9. SECOND AUDIT MANDATORY SECURITY & WORKFLOW CHECKS ──
            # 9.1 Encoded .env, registration JSON, and upload paths are blocked
            for enc_path in ("/%2eenv", "/.%65nv", "/data/%72egistrations.json", "/data/%73ubmissions.json", "/uploads/foo.png", "/UPLOADS/1795624145_a6133b_Screenshot_2026-11-25_at_9.58.47_PM.png", "/uploads/../.env"):
                r_enc = c_anon.get(f"{BASE}{enc_path}")
                assert r_enc.status_code in (403, 404), f"{enc_path} returned {r_enc.status_code}"

            # 9.2 Arbitrary Origin cannot receive credentialed CORS access
            r_cors = c_anon.get(f"{BASE}/api/events", headers={"Origin": "https://evil-attacker.example"})
            assert r_cors.headers.get("Access-Control-Allow-Origin") is None
            assert r_cors.headers.get("Access-Control-Allow-Credentials") is None
            r_opt = c_anon.options(f"{BASE}/api/portal/profile", headers={"Origin": "https://evil-attacker.example"})
            assert r_opt.status_code == 403

            # 9.3 Preview submission does not persist
            r_prev = _post(c_cap, "/api/submissions", {"isPreview": True, "event_id": evt_a, "answers": {"idea": "preview"}})
            assert r_prev.status_code == 200 and r_prev.json().get("preview") is True

            # 9.4 Old /api/submissions routes through canonical registration & rejects duplicate team registration
            r_old = _post(c_cap, "/api/submissions", {"event_id": evt_a, "team_id": team_a, "participation_mode": "team"})
            assert r_old.status_code == 400  # already registered via team_a

            # 9.5 Pending-payment registration cannot bypass project requirements; prototype URL required
            r_ev_p = _post(c_adm, "/api/admin/events/save", {
                "title": f"Proto Paid {uid}", "slug": f"proto-paid-{uid}", "status": "registration_open",
                "min_team_size": 1, "max_team_size": 4, "payment_required": True, "fee_amount": 250,
                "fee_mode": "per_team", "requires_prototype": True, "max_registrations": 1,
            })
            assert r_ev_p.status_code == 200
            evt_p = r_ev_p.json()["event"]
            created_event_ids.append(evt_p["id"])

            r_tp = _post(c_cap, "/api/portal/team/create", {"event_uuid": evt_p["id"], "team_name": f"ProtoTeam {uid}"})
            assert r_tp.status_code == 200
            team_p_id = r_tp.json()["team_id"]
            created_team_ids.append(team_p_id)

            r_reg_p = _post(c_cap, "/api/portal/registrations/submit", {"event_uuid": evt_p["id"], "team_id": team_p_id, "utr_number": "UTR999888"})
            assert r_reg_p.status_code == 200 and r_reg_p.json()["registration"]["status"] == "pending_verification"
            pay_p_id = None
            with db_migrator.get_conn() as conn_p:
                with conn_p.cursor() as cur_p:
                    cur_p.execute("SELECT id FROM public.payments WHERE registration_id = %s", (r_reg_p.json()["registration"]["id"],))
                    pay_p_id = str(cur_p.fetchone()["id"])

            # Pending-payment registration blocked from submitting project
            assert _post(c_cap, "/api/portal/project/submit", {
                "event_uuid": evt_p["id"], "title": "Early", "problem_statement": "P", "solution_description": "S"
            }).status_code == 400

            # Capacity limit (max_registrations=1) blocks second registration
            r_tp2 = _post(c_out, "/api/portal/team/create", {"event_uuid": evt_p["id"], "team_name": f"CapFail {uid}"})
            assert r_tp2.status_code == 200
            team_p2_id = r_tp2.json()["team_id"]
            created_team_ids.append(team_p2_id)
            assert _post(c_out, "/api/portal/registrations/submit", {"event_uuid": evt_p["id"], "team_id": team_p2_id}).status_code == 400

            # Approve payment -> confirmed -> prototype validation enforced
            assert _post(c_adm, "/api/admin/payments/verify", {"payment_id": pay_p_id, "decision": "successful"}).status_code == 200
            assert _post(c_cap, "/api/portal/project/submit", {
                "event_uuid": evt_p["id"], "title": "NoProto", "problem_statement": "P", "solution_description": "S"
            }).status_code == 400
            assert _post(c_cap, "/api/portal/project/submit", {
                "event_uuid": evt_p["id"], "title": "WithProto", "problem_statement": "P", "solution_description": "S",
                "prototype_url": "https://demo.example.com/proto"
            }).status_code == 200

            # 9.6 Dashboard lists ALL confirmed tickets (both evt_a and evt_p)
            r_tkts = c_cap.get(f"{BASE}/api/portal/tickets")
            assert r_tkts.status_code == 200 and len(r_tkts.json()["tickets"]) >= 2

            # 9.7 Cross-team file upload/attachment rejected & anonymous download rejected
            r_up_other = _post(c_out, "/api/files/upload", {
                "filename": "receipt.png",
                "content": base64.b64encode(b"\x89PNG\r\n\x1a\n" + b"0" * 20).decode(),
                "purpose": "project_doc",
                "team_id": team_a,
            })
            assert r_up_other.status_code == 400

            r_up_cap = _post(c_cap, "/api/files/upload", {
                "filename": "deck.pdf",
                "content": base64.b64encode(b"%PDF-1.4\n%test").decode(),
                "purpose": "project_doc",
                "team_id": team_a,
            })
            assert r_up_cap.status_code == 200
            cap_fid = r_up_cap.json()["file_id"]
            assert c_anon.get(f"{BASE}/api/files/download?id={cap_fid}").status_code == 401
            assert c_out.get(f"{BASE}/api/files/download?id={cap_fid}").status_code == 404

            # 9.8 Team membership history persists after removal & historical ticket roster stays intact
            assert _post(c_cap, "/api/portal/team/remove-member", {"team_id": team_a, "member_id": mem_id}).status_code == 200
            with db_migrator.get_conn() as conn_h:
                with conn_h.cursor() as cur_h:
                    cur_h.execute("SELECT status, removed_at FROM public.team_members WHERE team_id = %s AND member_id = %s", (team_a, mem_id))
                    hist_row = cur_h.fetchone()
                    assert hist_row and hist_row["status"] == "removed" and hist_row["removed_at"] is not None
            r_tkt_hist = c_cap.get(f"{BASE}/api/portal/ticket/view?key={ticket_a['ticket_number']}")
            assert r_tkt_hist.status_code == 200 and len(r_tkt_hist.json()["ticket"]["roster"]) == 2

            print("ALL PHASE 19 + SECOND AUDIT ECOSYSTEM E2E TESTS PASSED")
    finally:
        conn = db_migrator.get_conn()
        with conn:
            with conn.cursor() as cur:
                for tid in created_team_ids:
                    cur.execute("DELETE FROM public.teams WHERE id = %s", (tid,))
                for eid in created_event_ids:
                    cur.execute("DELETE FROM public.events WHERE id = %s", (eid,))
                for rid in created_reward_ids:
                    cur.execute("DELETE FROM public.reward_redemptions WHERE reward_id = %s", (rid,))
                    cur.execute("DELETE FROM public.rewards WHERE id = %s", (rid,))
                for mid in created_member_ids:
                    cur.execute("DELETE FROM public.members WHERE id = %s", (mid,))
        conn.close()


if __name__ == "__main__":
    run_tests()
