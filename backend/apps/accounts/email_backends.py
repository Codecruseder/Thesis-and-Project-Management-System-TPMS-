"""Custom HTTP-based Django email backend for Brevo (works over HTTPS on Render free tier)."""

from __future__ import annotations

import json
import logging
import urllib.error
import urllib.request
from email.utils import parseaddr

from django.conf import settings
from django.core.mail.backends.base import BaseEmailBackend
from django.core.mail.message import EmailMessage

logger = logging.getLogger(__name__)

BREVO_SEND_URL = 'https://api.brevo.com/v3/smtp/email'


def _parse_sender(raw_from: str) -> dict[str, str]:
    display_name, email_address = parseaddr(raw_from or '')
    if not email_address:
        email_address = (raw_from or '').strip()
    sender: dict[str, str] = {'email': email_address}
    if display_name:
        sender['name'] = display_name
    return sender


class BrevoEmailBackend(BaseEmailBackend):
    """
    Sends Django EmailMessage / EmailMultiAlternatives via Brevo's HTTPS REST API.

    Uses only Python stdlib (`urllib.request`) so it requires no extra dependencies
    and bypasses outbound SMTP port restrictions on Render free web services.
    """

    def __init__(self, fail_silently: bool = False, **kwargs):
        super().__init__(fail_silently=fail_silently, **kwargs)
        self.api_key = (getattr(settings, 'BREVO_API_KEY', '') or '').strip()
        self.timeout = int(getattr(settings, 'EMAIL_TIMEOUT', 10) or 10)
        self.api_url = (getattr(settings, 'BREVO_API_URL', '') or BREVO_SEND_URL).strip()

    def _build_payload(self, message: EmailMessage) -> dict:
        sender = _parse_sender(message.from_email or settings.DEFAULT_FROM_EMAIL)
        to_list = [
            {'email': addr, **({'name': name} if name else {})}
            for name, addr in (parseaddr(r) for r in (message.to or []))
            if addr
        ]
        payload: dict = {
            'sender': sender,
            'to': to_list,
            'subject': message.subject or '',
            'textContent': message.body or '',
        }

        if message.cc:
            payload['cc'] = [
                {'email': addr, **({'name': name} if name else {})}
                for name, addr in (parseaddr(r) for r in message.cc)
                if addr
            ]
        if message.bcc:
            payload['bcc'] = [
                {'email': addr, **({'name': name} if name else {})}
                for name, addr in (parseaddr(r) for r in message.bcc)
                if addr
            ]

        alternatives = getattr(message, 'alternatives', None) or []
        for content, mimetype in alternatives:
            if mimetype == 'text/html':
                payload['htmlContent'] = content
                break

        return payload

    def send_messages(self, email_messages) -> int:
        if not email_messages:
            return 0

        if not self.api_key:
            msg = 'BREVO_API_KEY is not configured.'
            if self.fail_silently:
                logger.warning(msg)
                return 0
            raise ValueError(msg)

        sent_count = 0
        for message in email_messages:
            if not message.recipients():
                continue
            payload = self._build_payload(message)
            if not payload['to']:
                continue
            data = json.dumps(payload).encode('utf-8')
            req = urllib.request.Request(
                self.api_url,
                data=data,
                headers={
                    'api-key': self.api_key,
                    'Content-Type': 'application/json',
                    'Accept': 'application/json',
                },
                method='POST',
            )
            try:
                with urllib.request.urlopen(req, timeout=self.timeout) as resp:
                    if 200 <= resp.status < 300:
                        sent_count += 1
                    elif not self.fail_silently:
                        raise RuntimeError(f'Brevo API returned HTTP {resp.status}.')
            except urllib.error.HTTPError as exc:
                # Log status code only; never log API keys or reset URLs.
                logger.warning('Brevo API email dispatch failed with HTTP %s.', exc.code)
                if not self.fail_silently:
                    raise
            except Exception:
                logger.warning('Brevo API email dispatch failed.')
                if not self.fail_silently:
                    raise

        return sent_count
