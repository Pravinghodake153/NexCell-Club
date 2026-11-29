import sys
import os
import uuid
import httpx
import json
import time

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT_DIR)
import db_migrator

BASE = "http://localhost:8000"

def _csrf(c: httpx.Client) -> str:
    return c.cookies.get("nx_csrf", "")

def _post(c: httpx.Client, path: str, body: dict, csrf: bool = True):
    headers = {"X-CSRF-Token": _csrf(c)} if csrf else {}
    return c.post(path, json=body, headers=headers)

def _get(c: httpx.Client, path: str):
    return c.get(path)

def audit_workflows():
    print("=== STARTING DEEP AUDIT OF NEXCELL v2.0 ===")
    tag = uuid.uuid4().hex[:6]
    pw = "AuditPass#2026"
    
    cleanup_members = []
    cleanup_events = []
    cleanup_teams = []
    cleanup_rewards = []

    try:
        # -------------------------------------------------------------
        # 1. DATABASE SCHEMA CONSISTENCY & IDEMPOTENCY
        # -------------------------------------------------------------
        print("\n--- 1. Testing Database Migration Idempotency ---")
        mig_res = db_migrator.run_all_migrations()
        print(f"Idempotent migration run (newly applied migrations): {mig_res}")
        assert isinstance(mig_res, list), "Migration run failed"

        # -------------------------------------------------------------
        # 2. STUDENT LIFECYCLE: REGISTRATION, VERIFICATION, PROFILE
        # -------------------------------------------------------------
        print("\n--- 2. Testing Student Lifecycle ---")
        student1_email = f"student1_{tag}@mirai.edu"
        student2_email = f"student2_{tag}@mirai.edu"
        
        c1 = httpx.Client(base_url=BASE, timeout=15)
        c2 = httpx.Client(base_url=BASE, timeout=15)

        # Pre-auth navbar check
        r_home = c1.get("/")
        assert "navRegisterBtn" in r_home.text
        assert 'id="navDashBtn" style="display:none;"' in r_home.text

        # Register Student 1
        r_reg = _post(c1, "/api/auth/register", {
            "email": student1_email,
            "password": pw,
            "confirm_password": pw,
            "full_name": f"Student One {tag}",
            "college": "MSOT Bengaluru"
        })
        assert r_reg.status_code == 200, f"Student 1 register failed: {r_reg.text}"
        d_reg = r_reg.json()
        cleanup_members.append(d_reg["member"]["id"])
        token1 = d_reg.get("verify_token_preview")
        assert token1, "Verification token missing"

        # Verify Email
        r_ver = _post(c1, "/api/auth/verify-email", {"token": token1})
        assert r_ver.status_code == 200, f"Verify email failed: {r_ver.text}"
        assert r_ver.json()["ok"], "Verify email ok is False"

        # Complete Profile
        r_prof = _post(c1, "/api/portal/profile", {
            "full_name": f"Student One {tag} Updated",
            "phone": "+919876543210",
            "department": "Computer Science & AI",
            "academic_year": "2nd Year",
            "github_url": "https://github.com/student1"
        })
        assert r_prof.status_code == 200 and r_prof.json()["ok"]

        # Check me
        r_me = _get(c1, "/api/auth/me")
        assert r_me.status_code == 200 and r_me.json()["user"]["department"] == "Computer Science & AI"

        # Register Student 2
        r_reg2 = _post(c2, "/api/auth/register", {
            "email": student2_email,
            "password": pw,
            "confirm_password": pw,
            "full_name": f"Student Two {tag}",
            "college": "MSOT Bengaluru"
        })
        assert r_reg2.status_code == 200
        cleanup_members.append(r_reg2.json()["member"]["id"])
        _post(c2, "/api/auth/verify-email", {"token": r_reg2.json()["verify_token_preview"]})

        # -------------------------------------------------------------
        # 3. ADMIN WORKFLOWS & EVENT CREATION
        # -------------------------------------------------------------
        print("\n--- 3. Testing Admin Workflows ---")
        admin_email = f"admin_{tag}@mirai.edu"
        c_adm = httpx.Client(base_url=BASE, timeout=15)
        r_adm_reg = _post(c_adm, "/api/auth/register", {
            "email": admin_email,
            "password": pw,
            "confirm_password": pw,
            "full_name": f"Admin {tag}"
        })
        adm_id = r_adm_reg.json()["member"]["id"]
        cleanup_members.append(adm_id)
        _post(c_adm, "/api/auth/verify-email", {"token": r_adm_reg.json()["verify_token_preview"]})

        # Promote admin directly in DB for testing
        conn = db_migrator.get_conn()
        with conn:
            with conn.cursor() as cur:
                cur.execute("UPDATE public.members SET role = 'admin' WHERE id = %s", (adm_id,))
        conn.close()
        time.sleep(1.2)  # Allow burst cache in server process to sync role

        # Admin creates paid event with prototype required via canonical /api/admin/events/save
        r_evt_create = _post(c_adm, "/api/admin/events/save", {
            "title": f"Robothon {tag}",
            "slug": f"robothon-{tag}",
            "description": "Campus Robotics Flagship Challenge",
            "status": "registration_open",
            "participation_type": "team",
            "min_team_size": 2,
            "max_team_size": 4,
            "payment_required": True,
            "fee_mode": "per_team",
            "fee_amount": 350.0,
            "requires_prototype": True
        })
        assert r_evt_create.status_code == 200, f"Event create failed: {r_evt_create.text}"
        evt_robothon = r_evt_create.json()["event"]
        cleanup_events.append(evt_robothon["id"])
        print(f"Created event: {evt_robothon['title']} ({evt_robothon['id']})")

        # -------------------------------------------------------------
        # 4. TEAMS, INVITATIONS, AND EVENT REGISTRATION
        # -------------------------------------------------------------
        print("\n--- 4. Testing Team, Invitation, and Registration Flows ---")
        # Student 1 creates team for Robothon
        r_tm = _post(c1, "/api/portal/team/create", {
            "event_uuid": evt_robothon["id"],
            "team_name": f"RoboWarriors {tag}",
            "domain": "Hardware & Robotics"
        })
        assert r_tm.status_code == 200, f"Team create failed: {r_tm.text}"
        team_id = r_tm.json()["team_id"]
        cleanup_teams.append(team_id)

        # Generate Invite
        r_inv = _post(c1, "/api/portal/team/invite", {
            "team_id": team_id,
            "max_uses": 2,
            "expires_in_hours": 24
        })
        assert r_inv.status_code == 200
        inv_code = r_inv.json()["invitation"]["invite_code"]

        # Student 2 previews invite
        r_prev = _get(c2, f"/api/portal/invitations/preview?code={inv_code}")
        assert r_prev.status_code == 200 and r_prev.json()["invitation"]["team_name"] == f"RoboWarriors {tag}"

        # Student 2 joins team
        r_join = _post(c2, "/api/portal/team/join", {"invite_code": inv_code})
        assert r_join.status_code == 200, f"Join failed: {r_join.text}"

        # Student 1 registers team for Robothon with UTR
        r_sub_reg = _post(c1, "/api/portal/registrations/submit", {
            "event_uuid": evt_robothon["id"],
            "participation_mode": "team",
            "utr_number": f"UTR{tag}123456",
            "answers": {
                "hardware_platform": "ESP32",
                "motor_driver": "L298N"
            }
        })
        assert r_sub_reg.status_code == 200, f"Registration submit failed: {r_sub_reg.text}"
        reg_obj = r_sub_reg.json()["registration"]
        print(f"Submitted registration: {reg_obj['registration_code']}, status: {reg_obj['status']}")
        assert reg_obj["status"] in ("pending_verification", "pending_payment")

        # Check ticket should NOT be issued yet
        r_tkt_early = _get(c1, f"/api/portal/ticket/view?key={evt_robothon['id']}")
        assert r_tkt_early.status_code == 404 or r_tkt_early.json().get("ok") is False

        # Admin approves payment
        conn = db_migrator.get_conn()
        with conn:
            with conn.cursor() as cur:
                cur.execute("SELECT id FROM public.payments WHERE registration_id = %s", (reg_obj["id"],))
                pay_row = cur.fetchone()
                pay_id = pay_row["id"]
        conn.close()

        r_pay_app = _post(c_adm, "/api/admin/payments/verify", {
            "payment_id": pay_id,
            "decision": "successful",
            "notes": "Verified on bank ledger"
        })
        assert r_pay_app.status_code == 200, f"Payment verify failed: {r_pay_app.text}"

        # Verify registration became confirmed
        conn = db_migrator.get_conn()
        with conn:
            with conn.cursor() as cur:
                cur.execute("SELECT status FROM public.event_registrations WHERE id = %s", (reg_obj["id"],))
                assert cur.fetchone()["status"] == "confirmed"
        conn.close()

        # -------------------------------------------------------------
        # 5. TICKETING, QR SCAN, AND ATTENDANCE
        # -------------------------------------------------------------
        print("\n--- 5. Testing Ticketing, QR Verification, and Attendance ---")
        # Fetch ticket for confirmed registration
        conn = db_migrator.get_conn()
        with conn:
            with conn.cursor() as cur:
                cur.execute("SELECT id, ticket_number, qr_token FROM public.tickets WHERE registration_id = %s", (reg_obj["id"],))
                tkt_row = cur.fetchone()
                tkt_id = tkt_row["id"]
                tkt_num = tkt_row["ticket_number"]
                qr_token = tkt_row["qr_token"]
        conn.close()

        r_tkt = _get(c1, f"/api/portal/ticket/view?key={tkt_num}")
        assert r_tkt.status_code == 200, f"Ticket fetch failed: {r_tkt.text}"
        ticket_data = r_tkt.json()["ticket"]
        assert qr_token, "QR token missing"
        print(f"Issued ticket: {ticket_data['ticket_number']}, QR Token: {qr_token[:12]}...")

        # QR validation endpoint
        r_val = _post(c_adm, "/api/checkin/validate", {
            "qr_token": qr_token,
            "event_uuid": evt_robothon["id"]
        })
        assert r_val.status_code == 200, f"Checkin validate failed: {r_val.text}"
        assert r_val.json()["ticket"]["id"] == tkt_id

        # Staff marks check-in for Student 1
        r_scan = _post(c_adm, "/api/checkin/mark", {
            "ticket_id": tkt_id,
            "member_id": cleanup_members[0]
        })
        assert r_scan.status_code == 200, f"Checkin mark failed: {r_scan.text}"

        # Duplicate scan check (same member)
        r_scan_dup = _post(c_adm, "/api/checkin/mark", {
            "ticket_id": tkt_id,
            "member_id": cleanup_members[0]
        })
        assert r_scan_dup.status_code == 400 or r_scan_dup.json().get("ok") is False

        # -------------------------------------------------------------
        # 6. PROJECT WORKSPACE, VERSIONS, AND EVALUATION
        # -------------------------------------------------------------
        print("\n--- 6. Testing Project Submission, Versions, and Evaluation ---")
        # Student 1 submits project draft
        r_prj_draft = _post(c1, "/api/portal/project/draft", {
            "event_uuid": evt_robothon["id"],
            "title": f"Autonomous Rover {tag}",
            "short_summary": "Obstacle avoiding rover",
            "problem_statement": "Navigation without GPS",
            "solution_description": "LiDAR and visual odometry",
            "repo_url": "https://github.com/team/rover",
            "demo_url": "https://rover.example.com",
            "draft_version": 1
        })
        assert r_prj_draft.status_code == 200

        # Submit final version
        r_prj_sub = _post(c1, "/api/portal/project/submit", {
            "event_uuid": evt_robothon["id"],
            "title": f"Autonomous Rover {tag} Final",
            "short_summary": "Production ready obstacle rover",
            "problem_statement": "Navigation without GPS under low light",
            "solution_description": "Multi-spectral sensors",
            "repo_url": "https://github.com/team/rover-final",
            "demo_url": "https://rover-final.example.com",
            "draft_version": 2
        })
        assert r_prj_sub.status_code == 200
        prj_id = r_prj_sub.json()["project"]["id"]
        print(f"Project submitted: {prj_id}, version: {r_prj_sub.json()['project']['version']}")

        # Admin verifies & evaluates project
        r_eval = _post(c_adm, "/api/admin/projects/review", {
            "project_id": prj_id,
            "verification_status": "verified",
            "selection_status": "selected",
            "public_feedback": "Exceptional hardware prototype!",
            "private_reviewer_notes": "Internal: Top candidate for incubation grant"
        })
        assert r_eval.status_code == 200, f"Project review failed: {r_eval.text}"

        # Student views feedback - ensure private notes are NEVER leaked
        r_prj_view = _get(c1, f"/api/portal/project?event={evt_robothon['id']}")
        assert r_prj_view.status_code == 200
        assert r_prj_view.json()["project"]["verification_status"] == "verified"
        assert r_prj_view.json()["project"]["selection_status"] == "selected"
        # Check feedback list
        fb_list = r_prj_view.json().get("public_reviews", [])
        assert any(f["public_feedback"] == "Exceptional hardware prototype!" for f in fb_list)
        assert not any("Internal: Top candidate" in json.dumps(f) for f in fb_list), "LEAK: Private notes exposed to student!"

        # -------------------------------------------------------------
        # 7. NEXCOIN RULES, SOCIAL PROOFS, AND REWARD STORE
        # -------------------------------------------------------------
        print("\n--- 7. Testing Nexcoin Ledger, Social Proof, and Atomic Redemption ---")
        # Student submits social proof
        r_sp = _post(c1, "/api/portal/nexcoins/social-proof", {
            "platform": "LinkedIn",
            "post_url": f"https://linkedin.com/posts/rover-{tag}",
            "campaign": "Robothon2026",
            "description": "Built an awesome rover!"
        })
        assert r_sp.status_code == 200, f"Social proof submit failed: {r_sp.text}"
        sp_id = r_sp.json()["proof"]["id"]

        # Admin approves social proof
        r_sp_app = _post(c_adm, "/api/admin/social-proofs/review", {
            "proof_id": sp_id,
            "decision": "approved",
            "notes": "Great technical post"
        })
        assert r_sp_app.status_code == 200, f"Social proof review failed: {r_sp_app.text}"

        # Check Student 1 balance
        r_me_coin = _get(c1, "/api/auth/me")
        coins_after = r_me_coin.json()["user"]["nexcoin_balance"]
        print(f"Student 1 Nexcoin balance: {coins_after} NX")
        assert coins_after >= 25

        # Admin creates reward in catalog via /api/admin/rewards/save
        r_rw_create = _post(c_adm, "/api/admin/rewards/save", {
            "title": f"NexCell Hoodie {tag}",
            "description": "Exclusive Venture Cell Member Hoodie",
            "cost_coins": 20,
            "stock": 2,
            "is_active": True
        })
        assert r_rw_create.status_code == 200, f"Reward create failed: {r_rw_create.text}"
        reward_id = r_rw_create.json()["reward"]["id"]
        cleanup_rewards.append(reward_id)

        # Student redeems reward
        r_rdm = _post(c1, "/api/portal/nexcoins/redeem", {
            "reward_id": reward_id
        })
        assert r_rdm.status_code == 200, f"Redeem failed: {r_rdm.text}"
        assert r_rdm.json()["redemption"]["status"] == "pending"

        # Verify balance decremented by 20
        r_me_coin2 = _get(c1, "/api/auth/me")
        assert r_me_coin2.json()["user"]["nexcoin_balance"] == coins_after - 20

        # -------------------------------------------------------------
        # 8. SECURITY ATTACK VECTORS (CSRF, IDOR, ROLE ESCALATION, STATIC)
        # -------------------------------------------------------------
        print("\n--- 8. Testing Security Attack Vectors ---")
        # A. CSRF Missing on mutation
        r_no_csrf = _post(c1, "/api/portal/profile", {"full_name": "Hacked"}, csrf=False)
        assert r_no_csrf.status_code == 403, f"Expected 403 on missing CSRF, got {r_no_csrf.status_code}"

        # B. Unauthorized Admin Access
        r_unauth_adm = _post(c1, "/api/admin/events/save", {"title": "Hacked Event"})
        assert r_unauth_adm.status_code == 403, f"Expected 403 for student accessing admin, got {r_unauth_adm.status_code}"

        # C. Static Path Traversal and Sensitive File Exposure
        r_env = _get(c1, "/.env")
        assert r_env.status_code == 403 or r_env.status_code == 404
        r_trav = _get(c1, "/../../server.py")
        assert r_trav.status_code == 403 or r_trav.status_code == 404
        r_priv = _get(c1, "/private_uploads/test.txt")
        assert r_priv.status_code == 403 or r_priv.status_code == 404

        # D. IDOR: Outsider student tries to autosave team's project directly
        c_outsider = httpx.Client(base_url=BASE, timeout=15)
        r_out_reg = _post(c_outsider, "/api/auth/register", {"email": f"outsider_{tag}@mirai.edu", "password": pw, "confirm_password": pw, "full_name": "Outsider"})
        cleanup_members.append(r_out_reg.json()["member"]["id"])
        _post(c_outsider, "/api/auth/verify-email", {"token": r_out_reg.json()["verify_token_preview"]})
        
        r_outsider_idor = _post(c_outsider, "/api/portal/project/draft", {
            "event_uuid": evt_robothon["id"],
            "title": "Hacked Title",
            "draft_version": 1
        })
        assert r_outsider_idor.status_code == 400 or r_outsider_idor.status_code == 403, "Outsider was allowed to autosave!"

        print("\n=== ALL DEEP AUDIT WORKFLOW & SECURITY TESTS PASSED SUCCESSFULLY! ===")

    finally:
        # Cleanup test records
        print("\nCleaning up test records from database...")
        conn = db_migrator.get_conn()
        with conn:
            with conn.cursor() as cur:
                for rid in cleanup_rewards:
                    cur.execute("DELETE FROM public.reward_redemptions WHERE reward_id = %s", (rid,))
                    cur.execute("DELETE FROM public.rewards WHERE id = %s", (rid,))
                for tid in cleanup_teams:
                    cur.execute("DELETE FROM public.teams WHERE id = %s", (tid,))
                for eid in cleanup_events:
                    cur.execute("DELETE FROM public.events WHERE id = %s", (eid,))
                for mid in cleanup_members:
                    cur.execute("DELETE FROM public.members WHERE id = %s", (mid,))
        conn.close()
        print("Cleanup complete.")

if __name__ == "__main__":
    audit_workflows()
