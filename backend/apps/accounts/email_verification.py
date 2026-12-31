"""Helpers for issuing, sending, and verifying email codes and links."""

from __future__ import annotations

import hashlib
import hmac
import re
import secrets
from datetime import timedelta

from django.conf import settings
from django.core.exceptions import ValidationError as DjangoValidationError
from django.core.mail import EmailMultiAlternatives
from django.core.validators import validate_email
from django.db import transaction
from django.template.loader import render_to_string
from django.utils import timezone

from .models import EmailVerificationPurpose, EmailVerificationToken, User

_GMAIL_LOCAL_RE = re.compile(r'^[a-z0-9](?:[a-z0-9.]*[a-z0-9])?$')


def validate_gmail_address(raw_email: str, *, field_label: str = 'Email address') -> str:
    """Validate and normalize a strict @gmail.com address matching real Gmail rules."""
    cleaned = (raw_email or '').strip().lower()
    if not cleaned:
        raise DjangoValidationError(f'{field_label} is required.')
    try:
        validate_email(cleaned)
    except DjangoValidationError as exc:
        raise DjangoValidationError(f'Enter a valid Gmail address for {field_label.lower()}.') from exc

    local_part, _, domain = cleaned.rpartition('@')
    if domain != 'gmail.com':
        raise DjangoValidationError(
            f'Only valid @gmail.com addresses are allowed for {field_label.lower()} (e.g. yourname@gmail.com).'
        )

    base_local = local_part.split('+', 1)[0]
    if '..' in base_local or not _GMAIL_LOCAL_RE.fullmatch(base_local):
        raise DjangoValidationError(
            f'Enter a valid Gmail username for {field_label.lower()} (letters, numbers, and single dots only).'
        )

    dotless_length = len(base_local.replace('.', ''))
    if dotless_length < 6 or dotless_length > 30:
        raise DjangoValidationError(
            f'Gmail username must be between 6 and 30 characters for {field_label.lower()}.'
        )
    return cleaned


def _hash_secret(value: str) -> str:
    return hashlib.sha256(value.encode('utf-8')).hexdigest()


def _format_expiry_label(timeout_seconds: int) -> str:
    timeout_seconds = max(60, int(timeout_seconds))
    if timeout_seconds % 3600 == 0:
        hours = timeout_seconds // 3600
        return f'{hours} {"hour" if hours == 1 else "hours"}'
    minutes = max(1, timeout_seconds // 60)
    return f'{minutes} {"minute" if minutes == 1 else "minutes"}'


def get_pending_email_change(user: User) -> str | None:
    """Return the active pending target email if the user has an unexpired CHANGE_EMAIL request."""
    if not user or not user.pk:
        return None
    token = (
        EmailVerificationToken.objects.filter(
            user=user,
            purpose=EmailVerificationPurpose.CHANGE_EMAIL,
            used_at__isnull=True,
            expires_at__gt=timezone.now(),
        )
        .order_by('-created_at', '-id')
        .first()
    )
    return token.target_email if token is not None else None


def issue_email_verification(
    user: User,
    *,
    purpose: str,
    target_email: str,
) -> tuple[EmailVerificationToken, str, str]:
    """Invalidate older unused tokens for (user, purpose) and create a fresh code + link token."""
    normalized_target = target_email.strip().lower()
    raw_code = f'{secrets.randbelow(1_000_000):06d}'
    raw_link_token = secrets.token_urlsafe(32)
    timeout_seconds = max(60, int(getattr(settings, 'EMAIL_VERIFICATION_TIMEOUT', 1800)))
    now = timezone.now()

    with transaction.atomic():
        EmailVerificationToken.objects.filter(
            user=user,
            purpose=purpose,
            used_at__isnull=True,
        ).update(used_at=now)
        record = EmailVerificationToken.objects.create(
            user=user,
            purpose=purpose,
            target_email=normalized_target,
            code_hash=_hash_secret(raw_code),
            link_token_hash=_hash_secret(raw_link_token),
            expires_at=now + timedelta(seconds=timeout_seconds),
        )

    return record, raw_code, raw_link_token


def send_email_verification(
    user: User,
    *,
    purpose: str,
    target_email: str,
    raw_code: str,
    raw_link_token: str,
) -> None:
    """Send verification email with both a 6-digit code and a one-click link."""
    timeout_seconds = max(60, int(getattr(settings, 'EMAIL_VERIFICATION_TIMEOUT', 1800)))
    expiry_label = _format_expiry_label(timeout_seconds)
    verify_url = f'{settings.FRONTEND_URL}/verify-email?token={raw_link_token}'

    if purpose == EmailVerificationPurpose.CHANGE_EMAIL:
        subject = 'Verify your new TPMS email address'
        heading_text = (
            f'You requested to change your TPMS login email address to {target_email}. '
            'Enter the 6-digit code or click the link below to confirm this change.'
        )
    else:
        subject = 'Verify your TPMS account email'
        heading_text = (
            'Thanks for registering with the Thesis and Project Management System (TPMS). '
            'Verify your email address using the 6-digit code or link below to activate your account.'
        )

    context = {
        'subject': subject,
        'recipient_name': user.first_name or user.full_name or 'TPMS User',
        'heading_text': heading_text,
        'code': raw_code,
        'verify_url': verify_url,
        'expiry_label': expiry_label,
    }
    text_body = render_to_string('accounts/emails/email_verification.txt', context)
    html_body = render_to_string('accounts/emails/email_verification.html', context)

    message = EmailMultiAlternatives(
        subject=subject,
        body=text_body,
        from_email=settings.DEFAULT_FROM_EMAIL,
        to=[target_email.strip().lower()],
    )
    message.attach_alternative(html_body, 'text/html')
    message.send(fail_silently=False)


def verify_by_link_token(raw_token: str) -> tuple[EmailVerificationToken | None, str | None]:
    """Validate an emailed one-click verification token."""
    cleaned = (raw_token or '').strip()
    if not cleaned:
        return None, 'Verification link token is missing.'
    token_hash = _hash_secret(cleaned)
    record = (
        EmailVerificationToken.objects.select_related('user')
        .filter(link_token_hash=token_hash, used_at__isnull=True)
        .first()
    )
    if record is None:
        return None, 'This verification link is invalid or has already been used.'
    if record.expires_at <= timezone.now():
        record.used_at = timezone.now()
        record.save(update_fields=['used_at'])
        return None, 'This verification link has expired. Please request a new code.'
    return record, None


def verify_by_code(
    *,
    email: str,
    code: str,
    purpose: str | None = None,
) -> tuple[EmailVerificationToken | None, str | None]:
    """Validate a 6-digit code against the latest active token for target_email."""
    normalized_email = (email or '').strip().lower()
    cleaned_code = (code or '').strip()
    if not normalized_email or not cleaned_code:
        return None, 'Email address and 6-digit verification code are required.'

    qs = EmailVerificationToken.objects.select_related('user').filter(
        target_email__iexact=normalized_email,
        used_at__isnull=True,
    )
    if purpose:
        qs = qs.filter(purpose=purpose)
    record = qs.order_by('-created_at', '-id').first()
    if record is None:
        return None, 'No active verification code was found for that email address.'
    if record.expires_at <= timezone.now():
        record.used_at = timezone.now()
        record.save(update_fields=['used_at'])
        return None, 'This verification code has expired. Please request a new code.'
    if record.attempts >= EmailVerificationToken.MAX_ATTEMPTS:
        record.used_at = timezone.now()
        record.save(update_fields=['used_at'])
        return None, 'Too many invalid attempts. Please request a new verification code.'

    candidate_hash = _hash_secret(cleaned_code)
    if not hmac.compare_digest(record.code_hash, candidate_hash):
        record.attempts += 1
        update_fields = ['attempts']
        if record.attempts >= EmailVerificationToken.MAX_ATTEMPTS:
            record.used_at = timezone.now()
            update_fields.append('used_at')
        record.save(update_fields=update_fields)
        remaining = max(0, EmailVerificationToken.MAX_ATTEMPTS - record.attempts)
        if remaining == 0:
            return None, 'Too many invalid attempts. Please request a new verification code.'
        return None, f'Invalid verification code. {remaining} attempt{"s" if remaining != 1 else ""} remaining.'

    return record, None
