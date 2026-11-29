"""
nexcoin_service.py — Configurable Nexcoin Rules, Append-Only Ledger, Social Proof & Rewards
===========================================================================================
All coin amounts come from public.nexcoin_rules (never hardcoded in business logic).
Uses row-level locks (FOR UPDATE) and idempotency keys to guarantee integrity.
"""

import secrets
from typing import Optional
import db_migrator
import notification_service
import security_utils


def _credit_tx(
    cur,
    member_id: str,
    amount: int,
    tx_type: str,
    description: str,
    source: str = 'system',
    reference_id: str = '',
    approval_status: str = 'available',
    idempotency_key: Optional[str] = None,
) -> Optional[dict]:
    """Append-only balance-locked ledger mutation. Idempotent when idempotency_key is provided."""
    if amount == 0:
        return None
    if idempotency_key:
        cur.execute("SELECT id FROM public.nexcoin_transactions WHERE idempotency_key = %s", (idempotency_key,))
        if cur.fetchone():
            return None

    cur.execute(
        "SELECT nexcoin_balance, pending_nexcoin_balance FROM public.members WHERE id = %s FOR UPDATE",
        (member_id,),
    )
    row = cur.fetchone()
    if not row:
        return None

    avail = int(row['nexcoin_balance'] or 0)
    pend = int(row['pending_nexcoin_balance'] or 0)

    if approval_status == 'pending':
        new_pend = max(0, pend + amount)
        cur.execute("UPDATE public.members SET pending_nexcoin_balance = %s WHERE id = %s", (new_pend, member_id))
        bal_after = avail
    else:
        new_avail = max(0, avail + amount)
        cur.execute("UPDATE public.members SET nexcoin_balance = %s WHERE id = %s", (new_avail, member_id))
        bal_after = new_avail

    cur.execute(
        """
        INSERT INTO public.nexcoin_transactions
            (member_id, amount, type, description, balance_after, source, reference_id, approval_status, idempotency_key)
        VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)
        RETURNING id
        """,
        (member_id, amount, tx_type, description[:250], bal_after, source[:60], str(reference_id)[:120], approval_status, idempotency_key),
    )
    return {'id': str(cur.fetchone()['id']), 'balance_after': bal_after}


def award_by_rule(
    cur,
    rule_key: str,
    recipient_member_ids: list[str],
    reference_id: str,
    description: str = '',
    idempotency_prefix: str = '',
    event_uuid: Optional[str] = None,
) -> int:
    """Award Nexcoins strictly according to admin-configured public.nexcoin_rules."""
    if not recipient_member_ids:
        return 0
    cur.execute("SELECT * FROM public.nexcoin_rules WHERE rule_key = %s", (rule_key,))
    rule = cur.fetchone()
    if not rule or not rule['is_active'] or int(rule['amount'] or 0) <= 0:
        return 0

    total_amount = int(rule['amount'])
    mode = rule['distribution_mode']
    unique_ids = list(dict.fromkeys(str(m) for m in recipient_member_ids if m))
    if not unique_ids:
        return 0

    if mode == 'team_split':
        per_member = max(1, total_amount // len(unique_ids))
        targets = unique_ids
    elif mode == 'team_each':
        per_member = total_amount
        targets = unique_ids
    else:
        per_member = total_amount
        targets = [unique_ids[0]]

    awarded_total = 0
    desc = description or rule['title']
    prefix = idempotency_prefix or f"{rule_key}:{reference_id}"
    for mid in targets:
        idem = f"{prefix}:{mid}"
        res = _credit_tx(
            cur, mid, per_member, rule_key, desc,
            source=rule_key, reference_id=str(reference_id),
            approval_status='available', idempotency_key=idem,
        )
        if res:
            awarded_total += per_member
            notification_service.notify_member(
                cur, mid, f"+{per_member} NX Earned", f"{desc} ({per_member} NX credited).",
                notif_type='nexcoin', link_url='/dashboard/nexcoin', event_uuid=event_uuid,
            )
    return awarded_total


def list_rules() -> dict:
    try:
        conn = db_migrator.get_conn()
        with conn.cursor() as cur:
            cur.execute("SELECT * FROM public.nexcoin_rules ORDER BY rule_key ASC")
            rows = [security_utils.json_safe(dict(r)) for r in cur.fetchall()]
        conn.close()
        return {'ok': True, 'rules': rows}
    except Exception as e:
        return {'ok': False, 'error': str(e)}


def update_rule(actor: dict, rule_key: str, data: dict, ip: str = '') -> dict:
    amount = max(0, int(data.get('amount', 0) or 0))
    mode = str(data.get('distribution_mode', 'individual')).strip().lower()
    if mode not in ('individual', 'team_split', 'team_each'):
        return {'ok': False, 'error': 'Invalid distribution_mode'}
    is_active = bool(data.get('is_active', True))
    title = str(data.get('title', rule_key)).strip()[:120]
    desc = str(data.get('description', '')).strip()[:300]
    try:
        conn = db_migrator.get_conn()
        with conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    INSERT INTO public.nexcoin_rules (rule_key, title, description, amount, distribution_mode, is_active, updated_by, updated_at)
                    VALUES (%s, %s, %s, %s, %s, %s, %s, NOW())
                    ON CONFLICT (rule_key) DO UPDATE
                        SET title = EXCLUDED.title,
                            description = EXCLUDED.description,
                            amount = EXCLUDED.amount,
                            distribution_mode = EXCLUDED.distribution_mode,
                            is_active = EXCLUDED.is_active,
                            updated_by = EXCLUDED.updated_by,
                            updated_at = NOW()
                    RETURNING *
                    """,
                    (rule_key[:60], title, desc, amount, mode, is_active, str(actor['id'])),
                )
                row = cur.fetchone()
                security_utils.record_audit_log(
                    cur, str(actor['id']), actor.get('role', ''), 'nexcoin.rule_update', 'nexcoin_rule', rule_key,
                    {'amount': amount, 'mode': mode, 'is_active': is_active}, ip,
                )
        conn.close()
        return {'ok': True, 'rule': security_utils.json_safe(dict(row))}
    except Exception as e:
        return {'ok': False, 'error': str(e)}


def get_wallet(member_id: str) -> dict:
    try:
        conn = db_migrator.get_conn()
        with conn.cursor() as cur:
            cur.execute("SELECT nexcoin_balance, pending_nexcoin_balance FROM public.members WHERE id = %s", (member_id,))
            m = cur.fetchone()
            avail = int(m['nexcoin_balance'] or 0) if m else 0
            pend = int(m['pending_nexcoin_balance'] or 0) if m else 0

            cur.execute("""
                SELECT
                    COALESCE(SUM(CASE WHEN amount > 0 AND approval_status = 'available' THEN amount ELSE 0 END), 0) AS lifetime_earned,
                    COALESCE(SUM(CASE WHEN amount < 0 AND type = 'reward_redemption' THEN ABS(amount) ELSE 0 END), 0) AS total_redeemed
                FROM public.nexcoin_transactions
                WHERE member_id = %s
            """, (member_id,))
            stats = cur.fetchone()

            cur.execute("""
                SELECT id, amount, type, description, source, reference_id, approval_status, balance_after, created_at
                FROM public.nexcoin_transactions
                WHERE member_id = %s
                ORDER BY created_at DESC LIMIT 40
            """, (member_id,))
            txs = [dict(r) for r in cur.fetchall()]

            cur.execute("SELECT * FROM public.rewards WHERE is_active = TRUE ORDER BY cost_coins ASC")
            rewards = [security_utils.json_safe(dict(r)) for r in cur.fetchall()]

            cur.execute("""
                SELECT rr.*, rw.title AS reward_title, rw.terms
                FROM public.reward_redemptions rr
                JOIN public.rewards rw ON rw.id = rr.reward_id
                WHERE rr.member_id = %s
                ORDER BY rr.created_at DESC LIMIT 20
            """, (member_id,))
            redemptions = [security_utils.json_safe(dict(r)) for r in cur.fetchall()]

            cur.execute("""
                SELECT * FROM public.social_proof_submissions
                WHERE member_id = %s
                ORDER BY created_at DESC LIMIT 20
            """, (member_id,))
            proofs = [security_utils.json_safe(dict(r)) for r in cur.fetchall()]

            cur.execute("SELECT rule_key, title, description, amount, distribution_mode FROM public.nexcoin_rules WHERE is_active = TRUE ORDER BY amount DESC")
            rules = [dict(r) for r in cur.fetchall()]

        conn.close()
        return {
            'ok': True,
            'balance': avail,
            'available_balance': avail,
            'pending_balance': pend,
            'lifetime_earned': int(stats['lifetime_earned'] or 0),
            'total_redeemed': int(stats['total_redeemed'] or 0),
            'transactions': [
                {
                    **security_utils.json_safe(t),
                    'created_at_display': t['created_at'].strftime('%b %d, %Y %H:%M') if t.get('created_at') else '',
                }
                for t in txs
            ],
            'rewards': [{**r, 'cost': r['cost_coins']} for r in rewards],
            'redemptions': redemptions,
            'social_proofs': proofs,
            'rules': rules,
        }
    except Exception as e:
        return {'ok': False, 'error': str(e)}


def submit_social_proof(member_id: str, data: dict) -> dict:
    platform = str(data.get('platform', '')).strip()[:40]
    post_url = str(data.get('post_url', '')).strip()[:300]
    campaign = str(data.get('campaign', '')).strip()[:120]
    desc = str(data.get('description', '')).strip()[:500]
    file_id = data.get('screenshot_file_id') or None
    event_uuid = data.get('event_uuid') or None

    if not platform or not post_url or not security_utils.is_safe_http_url(post_url):
        return {'ok': False, 'error': 'Valid platform and http(s) post URL are required'}

    try:
        conn = db_migrator.get_conn()
        with conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    INSERT INTO public.social_proof_submissions
                        (member_id, event_uuid, platform, post_url, screenshot_file_id, campaign, description, status)
                    VALUES (%s, %s, %s, %s, %s, %s, %s, 'pending_review')
                    RETURNING *
                    """,
                    (member_id, event_uuid, platform, post_url, file_id, campaign, desc),
                )
                row = cur.fetchone()
        conn.close()
        return {'ok': True, 'proof': security_utils.json_safe(dict(row))}
    except Exception as e:
        return {'ok': False, 'error': str(e)}


def review_social_proof(actor: dict, proof_id: str, decision: str, notes: str = '', ip: str = '') -> dict:
    dec = decision.strip().lower()
    if dec not in ('approved', 'rejected'):
        return {'ok': False, 'error': 'Decision must be approved or rejected'}
    try:
        conn = db_migrator.get_conn()
        with conn:
            with conn.cursor() as cur:
                cur.execute("SELECT * FROM public.social_proof_submissions WHERE id = %s FOR UPDATE", (proof_id,))
                proof = cur.fetchone()
                if not proof:
                    return {'ok': False, 'error': 'Social proof not found'}
                if proof['status'] != 'pending_review':
                    return {'ok': False, 'error': f"Proof already {proof['status']}"}

                awarded = 0
                if dec == 'approved':
                    awarded = award_by_rule(
                        cur, 'social_post', [str(proof['member_id'])],
                        reference_id=str(proof_id),
                        description=f"Approved {proof['platform']} social post",
                        idempotency_prefix=f"social_post:{proof_id}",
                        event_uuid=str(proof['event_uuid']) if proof.get('event_uuid') else None,
                    )
                else:
                    notification_service.notify_member(
                        cur, str(proof['member_id']),
                        'Social Proof Rejected',
                        f"Your {proof['platform']} submission was rejected. {notes}".strip(),
                        notif_type='nexcoin', link_url='/dashboard/nexcoin',
                    )

                cur.execute(
                    """
                    UPDATE public.social_proof_submissions
                    SET status = %s, coins_awarded = %s, reviewer_id = %s, review_notes = %s, reviewed_at = NOW()
                    WHERE id = %s
                    RETURNING *
                    """,
                    (dec, awarded, str(actor['id']), notes[:400], proof_id),
                )
                updated = cur.fetchone()
                security_utils.record_audit_log(
                    cur, str(actor['id']), actor.get('role', ''), f'social_proof.{dec}',
                    'social_proof', proof_id, {'awarded': awarded, 'notes': notes[:200]}, ip,
                )
        conn.close()
        return {'ok': True, 'proof': security_utils.json_safe(dict(updated))}
    except Exception as e:
        return {'ok': False, 'error': str(e)}


def redeem_reward(member_id: str, reward_id: str) -> dict:
    """Atomic reward redemption with stock lock, per-member limit check, and redemption record."""
    try:
        conn = db_migrator.get_conn()
        with conn:
            with conn.cursor() as cur:
                cur.execute("SELECT * FROM public.rewards WHERE id = %s FOR UPDATE", (reward_id,))
                reward = cur.fetchone()
                if not reward or not reward['is_active']:
                    return {'ok': False, 'error': 'Reward is not available'}
                if reward['stock'] <= 0:
                    return {'ok': False, 'error': 'This reward is currently out of stock'}

                max_per = int(reward.get('max_per_member') or 1)
                cur.execute(
                    """
                    SELECT COUNT(*) AS cnt FROM public.reward_redemptions
                    WHERE member_id = %s AND reward_id = %s AND status NOT IN ('rejected','cancelled','refunded')
                    """,
                    (member_id, reward_id),
                )
                if cur.fetchone()['cnt'] >= max_per:
                    return {'ok': False, 'error': f'Redemption limit reached for this reward (max {max_per})'}

                cost = int(reward['cost_coins'])
                cur.execute("SELECT nexcoin_balance FROM public.members WHERE id = %s FOR UPDATE", (member_id,))
                member = cur.fetchone()
                if not member or int(member['nexcoin_balance'] or 0) < cost:
                    have = int(member['nexcoin_balance'] or 0) if member else 0
                    return {'ok': False, 'error': f'Insufficient Nexcoins. Need {cost} NX, have {have} NX'}

                redemption_code = f"NX-RDM-{secrets.token_hex(4).upper()}"
                _credit_tx(
                    cur, member_id, -cost, 'reward_redemption',
                    f"Redeemed: {reward['title']} ({redemption_code})",
                    source='reward_store', reference_id=redemption_code,
                    idempotency_key=f"redeem:{redemption_code}",
                )
                cur.execute("UPDATE public.rewards SET stock = stock - 1 WHERE id = %s", (reward_id,))
                cur.execute(
                    """
                    INSERT INTO public.reward_redemptions (redemption_code, reward_id, member_id, cost_coins, status)
                    VALUES (%s, %s, %s, %s, 'pending')
                    RETURNING *
                    """,
                    (redemption_code, reward_id, member_id, cost),
                )
                redemption = cur.fetchone()
                notification_service.notify_member(
                    cur, member_id,
                    f"Reward Requested: {reward['title']}",
                    f"Reference {redemption_code} ({cost} NX). You will be notified when ready for collection.",
                    notif_type='reward', link_url='/dashboard/nexcoin',
                )
        conn.close()
        return {'ok': True, 'reward_title': reward['title'], 'spent': cost, 'redemption': security_utils.json_safe(dict(redemption))}
    except Exception as e:
        return {'ok': False, 'error': str(e)}


def update_redemption_status(actor: dict, redemption_id: str, new_status: str, pickup_notes: str = '', ip: str = '') -> dict:
    allowed = {'approved', 'ready_for_collection', 'fulfilled', 'rejected', 'cancelled', 'refunded'}
    st = new_status.strip().lower()
    if st not in allowed:
        return {'ok': False, 'error': f'Invalid redemption status: {st}'}
    try:
        conn = db_migrator.get_conn()
        with conn:
            with conn.cursor() as cur:
                cur.execute("SELECT * FROM public.reward_redemptions WHERE id = %s FOR UPDATE", (redemption_id,))
                rdm = cur.fetchone()
                if not rdm:
                    return {'ok': False, 'error': 'Redemption not found'}
                old_st = rdm['status']
                if old_st in ('rejected', 'cancelled', 'refunded'):
                    return {'ok': False, 'error': f'Redemption already {old_st}'}

                # Compensating refund + stock restore when rejecting/cancelling/refunding
                if st in ('rejected', 'cancelled', 'refunded'):
                    _credit_tx(
                        cur, str(rdm['member_id']), int(rdm['cost_coins']), 'reward_refund',
                        f"Refund for {rdm['redemption_code']} ({st})",
                        source='reward_refund', reference_id=str(rdm['redemption_code']),
                        idempotency_key=f"refund:{rdm['id']}",
                    )
                    cur.execute("UPDATE public.rewards SET stock = stock + 1 WHERE id = %s", (rdm['reward_id'],))

                cur.execute(
                    """
                    UPDATE public.reward_redemptions
                    SET status = %s, pickup_notes = %s, fulfilled_by = %s, updated_at = NOW()
                    WHERE id = %s
                    RETURNING *
                    """,
                    (st, pickup_notes[:400], str(actor['id']), redemption_id),
                )
                updated = cur.fetchone()
                notification_service.notify_member(
                    cur, str(rdm['member_id']),
                    f"Reward Update ({rdm['redemption_code']})",
                    f"Status changed to {st.replace('_', ' ').title()}. {pickup_notes}".strip(),
                    notif_type='reward', link_url='/dashboard/nexcoin',
                )
                security_utils.record_audit_log(
                    cur, str(actor['id']), actor.get('role', ''), 'reward.redemption_update',
                    'reward_redemption', redemption_id, {'old': old_st, 'new': st}, ip,
                )
        conn.close()
        return {'ok': True, 'redemption': security_utils.json_safe(dict(updated))}
    except Exception as e:
        return {'ok': False, 'error': str(e)}


def upsert_reward(actor: dict, data: dict, ip: str = '') -> dict:
    title = str(data.get('title', '')).strip()[:120]
    if not title:
        return {'ok': False, 'error': 'Reward title is required'}
    cost = max(1, int(data.get('cost_coins', 50) or 50))
    stock = max(0, int(data.get('stock', 10) or 0))
    max_per = max(1, int(data.get('max_per_member', 1) or 1))
    is_active = bool(data.get('is_active', True))
    reward_id = data.get('id') or None
    try:
        conn = db_migrator.get_conn()
        with conn:
            with conn.cursor() as cur:
                if reward_id:
                    cur.execute(
                        """
                        UPDATE public.rewards
                        SET title=%s, description=%s, image_url=%s, cost_coins=%s, stock=%s,
                            max_per_member=%s, terms=%s, is_active=%s
                        WHERE id=%s RETURNING *
                        """,
                        (title, str(data.get('description', ''))[:400], str(data.get('image_url', ''))[:300],
                         cost, stock, max_per, str(data.get('terms', ''))[:400], is_active, reward_id),
                    )
                else:
                    cur.execute(
                        """
                        INSERT INTO public.rewards (title, description, image_url, cost_coins, stock, max_per_member, terms, is_active)
                        VALUES (%s, %s, %s, %s, %s, %s, %s, %s) RETURNING *
                        """,
                        (title, str(data.get('description', ''))[:400], str(data.get('image_url', ''))[:300],
                         cost, stock, max_per, str(data.get('terms', ''))[:400], is_active),
                    )
                row = cur.fetchone()
                security_utils.record_audit_log(
                    cur, str(actor['id']), actor.get('role', ''), 'reward.upsert',
                    'reward', str(row['id']), {'title': title, 'cost': cost, 'stock': stock}, ip,
                )
        conn.close()
        return {'ok': True, 'reward': security_utils.json_safe(dict(row))}
    except Exception as e:
        return {'ok': False, 'error': str(e)}
