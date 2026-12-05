import json
import logging
from typing import Optional
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.enhancements import NotificationDeliveryLog
from app.models.notification import Notification, NotificationDelivery, NotificationPreference
from app.models.user import Profile

logger = logging.getLogger(__name__)

_firebase_initialized = False


def _ensure_firebase() -> bool:
    global _firebase_initialized
    if not settings.fcm_configured:
        return False
    try:
        import firebase_admin
        from firebase_admin import credentials

        if not firebase_admin._apps:
            if settings.FIREBASE_CREDENTIALS_JSON:
                cred_dict = json.loads(settings.FIREBASE_CREDENTIALS_JSON)
                cred = credentials.Certificate(cred_dict)
            else:
                cred = credentials.Certificate(settings.FIREBASE_CREDENTIALS_PATH)
            firebase_admin.initialize_app(cred)
        _firebase_initialized = True
        return True
    except Exception as exc:
        logger.warning("Firebase initialization failed: %s", exc)
        return False


def _send_fcm(device_token: Optional[str], title: str, body: str) -> tuple[str, Optional[str]]:
    if not settings.fcm_configured:
        return "not_configured", "Push provider not connected"
    if not device_token:
        return "suppressed", "No device token registered for user"
    if not _ensure_firebase():
        return "failed", "Firebase initialization failed"
    try:
        from firebase_admin import messaging

        msg = messaging.Message(
            notification=messaging.Notification(title=title, body=body),
            token=device_token,
        )
        msg_id = messaging.send(msg)
        return "delivered", f"FCM message id: {msg_id}"
    except Exception as exc:
        return "failed", str(exc)[:300]


def _send_email(to_email: str, title: str, body: str) -> tuple[str, Optional[str]]:
    if not settings.sendgrid_configured:
        return "not_configured", "Email provider not connected"
    if not to_email:
        return "suppressed", "User has no email address"
    try:
        from sendgrid import SendGridAPIClient
        from sendgrid.helpers.mail import Mail

        mail = Mail(
            from_email=settings.SENDGRID_FROM_EMAIL,
            to_emails=to_email,
            subject=f"PillSync: {title}",
            plain_text_content=body,
        )
        sg = SendGridAPIClient(settings.SENDGRID_API_KEY)
        resp = sg.send(mail)
        if 200 <= resp.status_code < 300:
            return "delivered", f"SendGrid status {resp.status_code}"
        return "failed", f"SendGrid returned status {resp.status_code}"
    except Exception as exc:
        return "failed", str(exc)[:300]


def _send_sms(to_phone: Optional[str], title: str, body: str) -> tuple[str, Optional[str]]:
    if not settings.twilio_configured:
        return "not_configured", "SMS provider not connected"
    if not to_phone:
        return "suppressed", "User has no phone number"
    try:
        from twilio.rest import Client

        client = Client(settings.TWILIO_ACCOUNT_SID, settings.TWILIO_AUTH_TOKEN)
        msg = client.messages.create(
            body=f"PillSync - {title}: {body}",
            from_=settings.TWILIO_FROM_NUMBER,
            to=to_phone,
        )
        return "delivered", f"Twilio SID: {msg.sid}"
    except Exception as exc:
        return "failed", str(exc)[:300]


def _send_whatsapp(to_phone: Optional[str], title: str, body: str) -> tuple[str, Optional[str]]:
    if not settings.whatsapp_configured:
        return "not_configured", "WhatsApp provider not connected"
    if not to_phone:
        return "suppressed", "User has no WhatsApp/phone number"
    try:
        import httpx

        url = f"https://graph.facebook.com/v19.0/{settings.WHATSAPP_PHONE_NUMBER_ID}/messages"
        headers = {
            "Authorization": f"Bearer {settings.WHATSAPP_ACCESS_TOKEN}",
            "Content-Type": "application/json",
        }
        digits = "".join(ch for ch in to_phone if ch.isdigit())
        payload = {
            "messaging_product": "whatsapp",
            "to": digits,
            "type": "text",
            "text": {"body": f"PillSync - {title}\n{body}"},
        }
        with httpx.Client(timeout=10.0) as client:
            resp = client.post(url, headers=headers, json=payload)
            if 200 <= resp.status_code < 300:
                return "delivered", f"WhatsApp message sent ({resp.status_code})"
            return "failed", f"WhatsApp API status {resp.status_code}: {resp.text[:200]}"
    except Exception as exc:
        return "failed", str(exc)[:300]


def get_channel_status() -> list[dict]:
    return [
        {
            "channel": "in_app",
            "name": "In-app notifications",
            "connected": True,
            "note": "Built in. Delivered by the reminder engine automatically.",
        },
        {
            "channel": "push",
            "name": "Browser push (Firebase Cloud Messaging)",
            "connected": settings.fcm_configured,
            "note": "Configured via FIREBASE_CREDENTIALS_PATH / FIREBASE_CREDENTIALS_JSON."
            if settings.fcm_configured
            else "Needs a Firebase project credentials JSON configured in environment variables.",
        },
        {
            "channel": "email",
            "name": "Email (SendGrid)",
            "connected": settings.sendgrid_configured,
            "note": "Configured via SENDGRID_API_KEY and SENDGRID_FROM_EMAIL."
            if settings.sendgrid_configured
            else "Needs a SendGrid API key and verified sender.",
        },
        {
            "channel": "sms",
            "name": "SMS (Twilio)",
            "connected": settings.twilio_configured,
            "note": "Configured via TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, and TWILIO_FROM_NUMBER."
            if settings.twilio_configured
            else "Needs a Twilio account SID, auth token and phone number.",
        },
        {
            "channel": "whatsapp",
            "name": "WhatsApp (Business Cloud API)",
            "connected": settings.whatsapp_configured,
            "note": "Configured via WHATSAPP_ACCESS_TOKEN and WHATSAPP_PHONE_NUMBER_ID."
            if settings.whatsapp_configured
            else "Needs WHATSAPP_ACCESS_TOKEN and WHATSAPP_PHONE_NUMBER_ID in environment variables.",
        },
    ]


def dispatch_notification(
    db: Session,
    *,
    user_id: str,
    title: str,
    message: str,
    notification_type: str,
    related_patient_id: Optional[str] = None,
    related_medication_id: Optional[str] = None,
    dedupe_key: Optional[str] = None,
    is_read: bool = False,
    created_at=None,
) -> Optional[Notification]:
    """Create a deduped notification and record multi-channel deliveries."""
    if dedupe_key:
        existing = db.query(Notification).filter(Notification.dedupe_key == dedupe_key).first()
        if existing:
            return None

    notif = Notification(
        user_id=user_id,
        title=title,
        message=message,
        notification_type=notification_type,
        is_read=is_read,
        related_patient_id=related_patient_id,
        related_medication_id=related_medication_id,
        dedupe_key=dedupe_key,
    )
    if created_at is not None:
        notif.created_at = created_at
    db.add(notif)
    db.flush()

    pref = db.query(NotificationPreference).filter(NotificationPreference.user_id == user_id).first()
    user = db.get(Profile, user_id)

    in_app_on = pref.in_app_enabled if pref else True
    in_app_status = "delivered" if in_app_on else "suppressed"
    in_app_detail = None if in_app_on else "In-app alerts turned off by user"
    db.add(
        NotificationDelivery(
            notification_id=notif.id,
            user_id=user_id,
            channel="in_app",
            status=in_app_status,
            detail=in_app_detail,
        )
    )
    db.add(
        NotificationDeliveryLog(
            notification_id=notif.id,
            channel="in_app",
            delivery_status=in_app_status,
            retry_count=0,
            detail=in_app_detail,
        )
    )

    if pref and pref.push_enabled:
        st, detail = _send_fcm(pref.fcm_device_token, title, message)
        db.add(NotificationDelivery(notification_id=notif.id, user_id=user_id, channel="push", status=st, detail=detail))
        db.add(NotificationDeliveryLog(notification_id=notif.id, channel="push", delivery_status=st, retry_count=1 if st == "failed" else 0, detail=detail))

    if pref and pref.email_enabled:
        st, detail = _send_email(user.email if user else "", title, message)
        db.add(NotificationDelivery(notification_id=notif.id, user_id=user_id, channel="email", status=st, detail=detail))
        db.add(NotificationDeliveryLog(notification_id=notif.id, channel="email", delivery_status=st, retry_count=1 if st == "failed" else 0, detail=detail))

    if pref and pref.sms_enabled:
        st, detail = _send_sms(user.phone if user else None, title, message)
        db.add(NotificationDelivery(notification_id=notif.id, user_id=user_id, channel="sms", status=st, detail=detail))
        db.add(NotificationDeliveryLog(notification_id=notif.id, channel="sms", delivery_status=st, retry_count=1 if st == "failed" else 0, detail=detail))

    if pref and getattr(pref, "whatsapp_enabled", False):
        st, detail = _send_whatsapp(user.phone if user else None, title, message)
        db.add(NotificationDelivery(notification_id=notif.id, user_id=user_id, channel="whatsapp", status=st, detail=detail))
        db.add(NotificationDeliveryLog(notification_id=notif.id, channel="whatsapp", delivery_status=st, retry_count=1 if st == "failed" else 0, detail=detail))

    return notif
