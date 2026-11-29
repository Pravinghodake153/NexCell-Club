"""
notification_service.py — Reusable Member & Team Notification Engine
====================================================================
"""

from typing import Optional
import db_migrator
import security_utils


def notify_member(
    cur,
    member_id: str,
    title: str,
    message: str,
    notif_type: str = 'system',
    link_url: str = '',
    event_uuid: Optional[str] = None,
) -> None:
    """Insert a notification for a single member within an active DB transaction."""
    if not member_id:
        return
    cur.execute(
        """
        INSERT INTO public.notifications (member_id, title, message, type, link_url, event_uuid)
        VALUES (%s, %s, %s, %s, %s, %s)
        """,
        (member_id, title[:180], message[:600], notif_type[:40], link_url[:250], event_uuid),
    )


def notify_team(
    cur,
    team_id: str,
    title: str,
    message: str,
    notif_type: str = 'team',
    link_url: str = '',
    event_uuid: Optional[str] = None,
    exclude_member_id: Optional[str] = None,
) -> None:
    """Send a notification to every active member of a team."""
    if not team_id:
        return
    cur.execute(
        """
        SELECT member_id FROM public.team_members
        WHERE team_id = %s AND status = 'active'
        """,
        (team_id,),
    )
    for row in cur.fetchall():
        mid = str(row['member_id'])
        if exclude_member_id and mid == str(exclude_member_id):
            continue
        notify_member(cur, mid, title, message, notif_type=notif_type, link_url=link_url, event_uuid=event_uuid)


def list_notifications(member_id: str, limit: int = 40) -> dict:
    try:
        conn = db_migrator.get_conn()
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT id, title, message, type, is_read, link_url, event_uuid, created_at
                FROM public.notifications
                WHERE member_id = %s
                ORDER BY created_at DESC
                LIMIT %s
                """,
                (member_id, limit),
            )
            rows = [dict(r) for r in cur.fetchall()]
            cur.execute(
                "SELECT COUNT(*) AS cnt FROM public.notifications WHERE member_id = %s AND is_read = FALSE",
                (member_id,),
            )
            unread = cur.fetchone()['cnt']
        conn.close()
        return {
            'ok': True,
            'unread_count': unread,
            'notifications': [
                {
                    **security_utils.json_safe(r),
                    'created_at_display': r['created_at'].strftime('%b %d, %H:%M') if r.get('created_at') else 'Just now',
                }
                for r in rows
            ],
        }
    except Exception as e:
        return {'ok': False, 'error': str(e)}


def mark_read(member_id: str, notif_id: str) -> dict:
    try:
        conn = db_migrator.get_conn()
        with conn:
            with conn.cursor() as cur:
                cur.execute(
                    "UPDATE public.notifications SET is_read = TRUE WHERE id = %s AND member_id = %s",
                    (notif_id, member_id),
                )
        conn.close()
        return {'ok': True}
    except Exception as e:
        return {'ok': False, 'error': str(e)}


def mark_all_read(member_id: str) -> dict:
    try:
        conn = db_migrator.get_conn()
        with conn:
            with conn.cursor() as cur:
                cur.execute(
                    "UPDATE public.notifications SET is_read = TRUE WHERE member_id = %s AND is_read = FALSE",
                    (member_id,),
                )
        conn.close()
        return {'ok': True}
    except Exception as e:
        return {'ok': False, 'error': str(e)}
