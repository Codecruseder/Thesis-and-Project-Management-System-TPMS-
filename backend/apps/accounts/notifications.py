from .models import Notification, NotificationType, User


def create_notification(
    *,
    recipient: User | None,
    notification_type: str = NotificationType.SYSTEM,
    title: str,
    message: str,
    actor: User | None = None,
    link: str = '',
) -> Notification | None:
    """Persist an in-app notification for an active TPMS user."""
    if recipient is None or not recipient.pk or not recipient.is_active:
        return None
    cleaned_title = (title or '').strip()[:160]
    cleaned_message = (message or '').strip()
    if not cleaned_title or not cleaned_message:
        return None
    return Notification.objects.create(
        recipient=recipient,
        actor=actor if actor is not None and actor.pk else None,
        notification_type=notification_type,
        title=cleaned_title,
        message=cleaned_message,
        link=(link or '').strip()[:255],
    )
