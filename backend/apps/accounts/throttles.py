import hashlib

from rest_framework.throttling import SimpleRateThrottle


class PasswordResetRequestIPThrottle(SimpleRateThrottle):
    """Limits password reset requests per client IP address."""

    scope = 'password_reset_request_ip'

    def get_cache_key(self, request, view):
        ident = self.get_ident(request)
        if not ident:
            return None
        return self.cache_format % {'scope': self.scope, 'ident': ident}


class PasswordResetRequestEmailThrottle(SimpleRateThrottle):
    """Limits repeated reset emails targeting the same normalized email address."""

    scope = 'password_reset_request_email'

    def get_cache_key(self, request, view):
        raw_email = (
            request.data.get('email')
            if hasattr(request, 'data') and isinstance(request.data, dict)
            else None
        )
        if not isinstance(raw_email, str):
            return None
        normalized = raw_email.strip().lower()
        if not normalized:
            return None
        digest = hashlib.sha256(normalized.encode('utf-8')).hexdigest()
        return self.cache_format % {'scope': self.scope, 'ident': digest}


class PasswordResetConfirmIPThrottle(SimpleRateThrottle):
    """Limits token validation and password reset completion attempts per client IP."""

    scope = 'password_reset_confirm_ip'

    def get_cache_key(self, request, view):
        ident = self.get_ident(request)
        if not ident:
            return None
        return self.cache_format % {'scope': self.scope, 'ident': ident}


class EmailVerifyRequestIPThrottle(SimpleRateThrottle):
    """Limits verification email dispatches and resends per client IP."""

    scope = 'email_verify_request_ip'

    def get_cache_key(self, request, view):
        ident = self.get_ident(request)
        if not ident:
            return None
        return self.cache_format % {'scope': self.scope, 'ident': ident}


class EmailVerifyConfirmIPThrottle(SimpleRateThrottle):
    """Limits verification code/link submissions per client IP."""

    scope = 'email_verify_confirm_ip'

    def get_cache_key(self, request, view):
        ident = self.get_ident(request)
        if not ident:
            return None
        return self.cache_format % {'scope': self.scope, 'ident': ident}
