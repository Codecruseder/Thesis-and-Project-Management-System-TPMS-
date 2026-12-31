"""
Django settings for Thesis and Project Management System (TPMS).

Configuration is loaded from environment variables (and backend/.env during
local development) so secrets and database credentials are never hardcoded.
"""

import os
from pathlib import Path

from django.core.exceptions import ImproperlyConfigured
from dotenv import load_dotenv

# Build paths inside the project like this: BASE_DIR / 'subdir'.
BASE_DIR = Path(__file__).resolve().parent.parent

# Load environment variables from backend/.env if present.
load_dotenv(BASE_DIR / '.env')


def _parse_bool(value: str | None, default: bool = False) -> bool:
    if value is None:
        return default
    return value.strip().lower() in {'1', 'true', 'yes', 'on'}


def _parse_csv(value: str | None, default: list[str]) -> list[str]:
    if not value:
        return default
    return [item.strip() for item in value.split(',') if item.strip()]


SECRET_KEY = os.environ.get('DJANGO_SECRET_KEY')
if not SECRET_KEY:
    raise ImproperlyConfigured(
        'DJANGO_SECRET_KEY is not set. Copy backend/.env.example to backend/.env '
        'and provide a secret key.'
    )

DEBUG = _parse_bool(os.environ.get('DJANGO_DEBUG'), default=False)

ALLOWED_HOSTS = _parse_csv(
    os.environ.get('DJANGO_ALLOWED_HOSTS'),
    default=['localhost', '127.0.0.1'],
)


# Application definition

INSTALLED_APPS = [
    'django.contrib.admin',
    'django.contrib.auth',
    'django.contrib.contenttypes',
    'django.contrib.sessions',
    'django.contrib.messages',
    'django.contrib.staticfiles',
    # Third-party packages
    'rest_framework',
    'corsheaders',
    # Local TPMS apps
    'apps.core',
    'apps.accounts',
    'apps.research',
    'apps.teams',
    'apps.projects',
]

AUTH_USER_MODEL = 'accounts.User'

MIDDLEWARE = [
    'django.middleware.security.SecurityMiddleware',
    'django.middleware.gzip.GZipMiddleware',
    # CorsMiddleware must run before CommonMiddleware so CORS headers are added cleanly.
    'corsheaders.middleware.CorsMiddleware',
    'django.contrib.sessions.middleware.SessionMiddleware',
    'django.middleware.common.CommonMiddleware',
    'django.middleware.csrf.CsrfViewMiddleware',
    'django.contrib.auth.middleware.AuthenticationMiddleware',
    'django.contrib.messages.middleware.MessageMiddleware',
    'django.middleware.clickjacking.XFrameOptionsMiddleware',
]

ROOT_URLCONF = 'config.urls'

TEMPLATES = [
    {
        'BACKEND': 'django.template.backends.django.DjangoTemplates',
        'DIRS': [],
        'APP_DIRS': True,
        'OPTIONS': {
            'context_processors': [
                'django.template.context_processors.request',
                'django.contrib.auth.context_processors.auth',
                'django.contrib.messages.context_processors.messages',
            ],
        },
    },
]

WSGI_APPLICATION = 'config.wsgi.application'


# Database (PostgreSQL via environment variables)
# https://docs.djangoproject.com/en/6.1/ref/settings/#databases

DB_HOST = os.environ.get('DB_HOST', 'localhost')
DB_PORT = os.environ.get('DB_PORT', '5432')
DB_OPTIONS: dict[str, object] = {}

DB_SSLMODE = os.environ.get('DB_SSLMODE', '').strip()
if DB_SSLMODE:
    DB_OPTIONS['sslmode'] = DB_SSLMODE
elif DB_HOST not in {'localhost', '127.0.0.1', ''}:
    DB_OPTIONS['sslmode'] = 'require'

# Supabase's transaction pooler (port 6543) does not support server-side prepared statements in psycopg 3.
DB_DISABLE_PREPARED_STATEMENTS = _parse_bool(
    os.environ.get('DB_DISABLE_PREPARED_STATEMENTS'),
    default=(DB_PORT.strip() == '6543'),
)
if DB_DISABLE_PREPARED_STATEMENTS:
    DB_OPTIONS['prepare_threshold'] = None

DATABASES = {
    'default': {
        'ENGINE': 'django.db.backends.postgresql',
        'NAME': os.environ.get('DB_NAME', 'capstone_connect'),
        'USER': os.environ.get('DB_USER', 'postgres'),
        'PASSWORD': os.environ.get('DB_PASSWORD', ''),
        'HOST': DB_HOST,
        'PORT': DB_PORT,
        'CONN_MAX_AGE': int(os.environ.get('DB_CONN_MAX_AGE', '300') or '300'),
        'CONN_HEALTH_CHECKS': _parse_bool(os.environ.get('DB_CONN_HEALTH_CHECKS'), default=False),
        'OPTIONS': DB_OPTIONS,
    }
}


# Password validation
# https://docs.djangoproject.com/en/6.1/ref/settings/#auth-password-validators

AUTH_PASSWORD_VALIDATORS = [
    {
        'NAME': 'django.contrib.auth.password_validation.MinimumLengthValidator',
        'OPTIONS': {
            'min_length': 6,
        },
    },
    {
        'NAME': 'django.contrib.auth.password_validation.CommonPasswordValidator',
    },
]


# Internationalization
# https://docs.djangoproject.com/en/6.1/topics/i18n/

LANGUAGE_CODE = 'en-us'

TIME_ZONE = 'UTC'

USE_I18N = True

USE_TZ = True


# Static files (CSS, JavaScript, Images)
# https://docs.djangoproject.com/en/6.1/howto/static-files/

STATIC_URL = 'static/'
MEDIA_URL = '/media/'
MEDIA_ROOT = BASE_DIR / 'media'

DEFAULT_AUTO_FIELD = 'django.db.models.BigAutoField'


# Django REST Framework
REST_FRAMEWORK = {
    'DEFAULT_AUTHENTICATION_CLASSES': [
        'rest_framework.authentication.SessionAuthentication',
    ],
    'DEFAULT_PERMISSION_CLASSES': [
        'rest_framework.permissions.IsAuthenticated',
    ],
    'DEFAULT_RENDERER_CLASSES': (
        ['rest_framework.renderers.JSONRenderer', 'rest_framework.renderers.BrowsableAPIRenderer']
        if DEBUG
        else ['rest_framework.renderers.JSONRenderer']
    ),
    'DEFAULT_PARSER_CLASSES': [
        'rest_framework.parsers.JSONParser',
    ],
    'DEFAULT_THROTTLE_RATES': {
        'password_reset_request_ip': os.environ.get(
            'PASSWORD_RESET_REQUEST_RATE',
            '5/hour',
        ),
        'password_reset_request_email': os.environ.get(
            'PASSWORD_RESET_EMAIL_RATE',
            '3/hour',
        ),
        'password_reset_confirm_ip': os.environ.get(
            'PASSWORD_RESET_CONFIRM_RATE',
            '10/hour',
        ),
        'email_verify_request_ip': os.environ.get(
            'EMAIL_VERIFY_REQUEST_RATE',
            '15/hour',
        ),
        'email_verify_confirm_ip': os.environ.get(
            'EMAIL_VERIFY_CONFIRM_RATE',
            '30/hour',
        ),
    },
}


# CORS, CSRF, and Session cookie configuration for the React + Vite SPA
CORS_ALLOWED_ORIGINS = _parse_csv(
    os.environ.get('CORS_ALLOWED_ORIGINS'),
    default=['http://localhost:5173', 'http://127.0.0.1:5173'],
)
CORS_ALLOW_CREDENTIALS = True

CSRF_TRUSTED_ORIGINS = _parse_csv(
    os.environ.get('CSRF_TRUSTED_ORIGINS'),
    default=['http://localhost:5173', 'http://127.0.0.1:5173'],
)

SECURE_PROXY_SSL_HEADER = ('HTTP_X_FORWARDED_PROTO', 'https')

SESSION_COOKIE_HTTPONLY = True
SESSION_COOKIE_SAMESITE = os.environ.get('SESSION_COOKIE_SAMESITE', 'Lax').strip() or 'Lax'
CSRF_COOKIE_SAMESITE = os.environ.get('CSRF_COOKIE_SAMESITE', 'Lax').strip() or 'Lax'
SESSION_COOKIE_SECURE = _parse_bool(os.environ.get('SESSION_COOKIE_SECURE'), default=False)
CSRF_COOKIE_SECURE = _parse_bool(os.environ.get('CSRF_COOKIE_SECURE'), default=False)
CSRF_COOKIE_HTTPONLY = False

# Frontend base URL used when constructing email links (e.g. password reset)
FRONTEND_URL = os.environ.get('FRONTEND_URL', 'http://localhost:5173').strip().rstrip('/')

# Password reset token lifetime in seconds (default: 1 hour)
PASSWORD_RESET_TIMEOUT = int(os.environ.get('PASSWORD_RESET_TIMEOUT', '3600') or '3600')

# Email verification code/link lifetime in seconds (default: 30 minutes)
EMAIL_VERIFICATION_TIMEOUT = int(os.environ.get('EMAIL_VERIFICATION_TIMEOUT', '1800') or '1800')

# Default fallback team size policy when a department has no explicit DepartmentTeamPolicy row
TPMS_DEFAULT_TEAM_MIN_SIZE = int(os.environ.get('TPMS_DEFAULT_TEAM_MIN_SIZE', '2') or '2')
TPMS_DEFAULT_TEAM_MAX_SIZE = int(os.environ.get('TPMS_DEFAULT_TEAM_MAX_SIZE', '4') or '4')

# Email configuration
# Priority: explicit EMAIL_BACKEND -> Brevo HTTPS API (Render free tier) -> SMTP -> console
BREVO_API_KEY = os.environ.get('BREVO_API_KEY', '').strip()
EMAIL_HOST = os.environ.get('EMAIL_HOST', '').strip()
EMAIL_PORT = int(os.environ.get('EMAIL_PORT', '587') or '587')
EMAIL_HOST_USER = os.environ.get('EMAIL_HOST_USER', '').strip()
EMAIL_HOST_PASSWORD = os.environ.get('EMAIL_HOST_PASSWORD', '')
EMAIL_USE_TLS = _parse_bool(os.environ.get('EMAIL_USE_TLS'), default=True)
EMAIL_USE_SSL = _parse_bool(os.environ.get('EMAIL_USE_SSL'), default=False)
EMAIL_TIMEOUT = int(os.environ.get('EMAIL_TIMEOUT', '10') or '10')
DEFAULT_FROM_EMAIL = (
    os.environ.get('DEFAULT_FROM_EMAIL', 'TPMS Support <no-reply@tpms.local>').strip()
    or 'TPMS Support <no-reply@tpms.local>'
)
EMAIL_BACKEND = os.environ.get('EMAIL_BACKEND', '').strip() or (
    'apps.accounts.email_backends.BrevoEmailBackend'
    if BREVO_API_KEY
    else 'django.core.mail.backends.smtp.EmailBackend'
    if EMAIL_HOST
    else 'django.core.mail.backends.console.EmailBackend'
)
