import os
from dotenv import dotenv_values, load_dotenv
from urllib.parse import urlparse
from pathlib import Path
from datetime import timedelta

# Build paths inside the project like this: BASE_DIR / 'subdir'.
BASE_DIR = Path(__file__).resolve().parent.parent
_ENV_PATH = os.path.join(BASE_DIR, '.env')
load_dotenv(_ENV_PATH)
_DOTENV_VALUES = dotenv_values(_ENV_PATH)


def _get_env(key, default=""):
    """Read a non-empty environment variable, falling back to backend/.env and then default."""
    value = os.getenv(key)
    if value is not None and value != "":
        return value
    dotenv_value = _DOTENV_VALUES.get(key)
    if dotenv_value is not None and str(dotenv_value) != "":
        return str(dotenv_value)
    return default


def _clean_env_item(value):
    return str(value or "").strip().strip('"').strip("'").strip()


def _parse_csv_env(raw_value, *, strip_trailing_slashes=False):
    items = []
    for part in str(raw_value or "").split(","):
        cleaned = _clean_env_item(part)
        if strip_trailing_slashes:
            cleaned = cleaned.rstrip("/")
        if cleaned and cleaned not in items:
            items.append(cleaned)
    return items


# Quick-start development settings - unsuitable for production
# See https://docs.djangoproject.com/en/6.1/howto/deployment/checklist/

# SECURITY WARNING: keep the secret key used in production secret!
SECRET_KEY = _clean_env_item(_get_env("DJANGO_SECRET_KEY"))

_django_env = _clean_env_item(_get_env("DJANGO_ENV")).lower()
_is_render = _clean_env_item(_get_env("RENDER")).lower() == "true"
is_dev = _django_env == "development"
IS_DEV = is_dev

# SECURITY WARNING: don't run with debug turned on in production!
DEBUG = _clean_env_item(
    _get_env(
        "DJANGO_DEBUG",
        "false" if (_django_env == "production" or _is_render or not is_dev) else "true",
    )
).lower() in ("1", "true", "yes", "on")

ALLOWED_HOSTS = _parse_csv_env(_get_env("ALLOWED_HOSTS", "localhost,127.0.0.1"))
_render_external_hostname = _clean_env_item(os.getenv("RENDER_EXTERNAL_HOSTNAME"))
if _render_external_hostname and _render_external_hostname not in ALLOWED_HOSTS:
    ALLOWED_HOSTS.append(_render_external_hostname)

GOOGLE_OAUTH_CLIENT_ID = _clean_env_item(_get_env("GOOGLE_OAUTH_CLIENT_ID", ""))

FILE_UPLOAD_HANDLERS = [
    "django.core.files.uploadhandler.MemoryFileUploadHandler",
]

FILE_UPLOAD_MAX_MEMORY_SIZE = 30 * 1024 * 1024

DATA_UPLOAD_MAX_MEMORY_SIZE = 32 * 1024 * 1024

# Application definition

INSTALLED_APPS = [
    'django.contrib.admin',
    'django.contrib.auth',
    'django.contrib.contenttypes',
    'django.contrib.sessions',
    'django.contrib.messages',
    'django.contrib.staticfiles',

    # 3rd party
    'rest_framework',
    'corsheaders',
    'rest_framework_simplejwt',

    # custom apps
    'accounts',
    'activity',
    'chats',
    'friends',
    'notifications',
    'projects',
    'tasks',
    'workspaces',
]

MIDDLEWARE = [
    'corsheaders.middleware.CorsMiddleware',

    'django.middleware.security.SecurityMiddleware',
    'django.contrib.sessions.middleware.SessionMiddleware',
    'django.middleware.common.CommonMiddleware',
    'django.middleware.csrf.CsrfViewMiddleware',
    'django.contrib.auth.middleware.AuthenticationMiddleware',
    'django.contrib.messages.middleware.MessageMiddleware',
    'django.middleware.clickjacking.XFrameOptionsMiddleware',
]

ROOT_URLCONF = 'backend.urls'

AUTH_USER_MODEL = 'accounts.User'

REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": [
        "accounts.authentication.CookieJWTAuthentication",
    ],
    "DEFAULT_PERMISSION_CLASSES": [
        "rest_framework.permissions.IsAuthenticated",
    ],
}

SIMPLE_JWT = {
    # Increase access token lifetime (e.g., from default 5 mins to 60 mins or 1 day)
    "ACCESS_TOKEN_LIFETIME": timedelta(minutes=60),
    "REFRESH_TOKEN_LIFETIME": timedelta(days=7),

    # Optional: rotate refresh tokens automatically when /api/auth/token/refresh/ is hit
    "ROTATE_REFRESH_TOKENS": True,
    "BLACKLIST_AFTER_ROTATION": False,
    "UPDATE_LAST_LOGIN": True,
}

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

WSGI_APPLICATION = 'backend.wsgi.application'


# Database
# https://docs.djangoproject.com/en/6.1/ref/settings/#databases

db_url = urlparse(_get_env("LOCAL_DB") if is_dev else _get_env("DATABASE_URL"))
is_local = db_url.hostname in ('localhost', '127.0.0.1', 'db', None)
db_sslmode = _get_env("DB_SSLMODE").lower() or ('disable' if is_local else 'require')

DATABASES = {
    'default': {
        'ENGINE': 'django.db.backends.postgresql',
        'NAME': db_url.path.lstrip('/') or 'neondb',
        'USER': db_url.username,
        'PASSWORD': db_url.password,
        'HOST': db_url.hostname,
        'PORT': db_url.port or 5432,
        'CONN_MAX_AGE': 600,
        'CONN_HEALTH_CHECKS': True,
        'OPTIONS': {
            'sslmode': db_sslmode,
        },
    }
}

# Allow your Vite React app and Vercel frontend to make cross-origin credentialed requests
_DEFAULT_FRONTEND_ORIGINS = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:1000",
    "http://127.0.0.1:1000",
]

FRONTEND_ORIGINS = _parse_csv_env(
    _get_env("FRONTEND_URL", "http://localhost:5173"),
    strip_trailing_slashes=True,
)
FRONTEND_URL = FRONTEND_ORIGINS[0] if FRONTEND_ORIGINS else "http://localhost:5173"

CORS_ALLOWED_ORIGINS = list(_DEFAULT_FRONTEND_ORIGINS)
for _origin in FRONTEND_ORIGINS:
    if _origin not in CORS_ALLOWED_ORIGINS:
        CORS_ALLOWED_ORIGINS.append(_origin)

CORS_ALLOWED_ORIGIN_REGEXES = [
    r"^https://work-pilot.*\.vercel\.app$",
]

CORS_ALLOW_CREDENTIALS = True

CSRF_TRUSTED_ORIGINS = list(CORS_ALLOWED_ORIGINS)

_use_secure_cross_site_cookies = (not DEBUG) or (not is_dev)
SESSION_COOKIE_SECURE = _use_secure_cross_site_cookies
CSRF_COOKIE_SECURE = _use_secure_cross_site_cookies
SESSION_COOKIE_SAMESITE = "None" if _use_secure_cross_site_cookies else "Lax"
CSRF_COOKIE_SAMESITE = "None" if _use_secure_cross_site_cookies else "Lax"

# Password validation
# https://docs.djangoproject.com/en/6.1/ref/settings/#auth-password-validators

AUTH_PASSWORD_VALIDATORS = [
    {
        'NAME': 'django.contrib.auth.password_validation.UserAttributeSimilarityValidator',
    },
    {
        'NAME': 'django.contrib.auth.password_validation.MinimumLengthValidator',
    },
    {
        'NAME': 'django.contrib.auth.password_validation.CommonPasswordValidator',
    },
    {
        'NAME': 'django.contrib.auth.password_validation.NumericPasswordValidator',
    },
    {
        'NAME': 'accounts.validators.WorkPilotPasswordValidator',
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


# Email
# https://docs.djangoproject.com/en/6.1/topics/email/#topic-email-configuration

_EMAIL_USER = _clean_env_item(_get_env("EMAIL_USER", ""))
_EMAIL_APP_PASSWORD = _clean_env_item(_get_env("EMAIL_APP_PASSWORD", "")).replace(" ", "")
_EMAIL_PORT = int(_clean_env_item(_get_env("EMAIL_PORT", "465")) or "465")

EMAIL_PROVIDER = _clean_env_item(_get_env("EMAIL_PROVIDER", "")).lower()
BREVO_API_KEY = _clean_env_item(_get_env("BREVO_API_KEY", ""))
RESEND_API_KEY = _clean_env_item(_get_env("RESEND_API_KEY", ""))

_explicit_from_email = _clean_env_item(
    _get_env("DEFAULT_FROM_EMAIL")
    or _get_env("BREVO_FROM_EMAIL")
    or _get_env("RESEND_FROM_EMAIL")
)
_from_candidate = _explicit_from_email or _EMAIL_USER
if not _from_candidate and RESEND_API_KEY:
    _from_candidate = "onboarding@resend.dev"

if _from_candidate:
    DEFAULT_FROM_EMAIL = (
        _from_candidate if "<" in _from_candidate else f"WorkPilot <{_from_candidate}>"
    )
else:
    DEFAULT_FROM_EMAIL = "WorkPilot <noreply@workpilot.local>"

if _EMAIL_USER and _EMAIL_APP_PASSWORD:
    MAILERS = {
        "default": {
            "BACKEND": "django.core.mail.backends.smtp.EmailBackend",
            "OPTIONS": {
                "host": _clean_env_item(_get_env("EMAIL_HOST", "smtp.gmail.com")),
                "port": _EMAIL_PORT,
                "username": _EMAIL_USER,
                "password": _EMAIL_APP_PASSWORD,
                "use_tls": _EMAIL_PORT == 587,
                "use_ssl": _EMAIL_PORT == 465,
                "timeout": 15,
            },
        },
    }
else:
    MAILERS = {
        "default": {
            "BACKEND": "django.core.mail.backends.console.EmailBackend",
        },
    }


# Realtime Socket.IO bridge settings
REALTIME_ENABLED = _get_env("REALTIME_ENABLED", "true").strip().lower() not in (
    "0",
    "false",
    "no",
    "off",
)
REALTIME_SERVER_URL = _clean_env_item(
    _get_env("REALTIME_SERVER_URL")
    or _get_env("NODE_SERVER_URL")
    or "http://127.0.0.1:3000"
).rstrip("/")
_realtime_internal_secret = _clean_env_item(
    _get_env("REALTIME_INTERNAL_SECRET")
    or _get_env("NODE_INTERNAL_SECRET")
    or SECRET_KEY
    or "workpilot-dev-internal-secret"
)
NODE_INTERNAL_SECRET = _realtime_internal_secret
REALTIME_INTERNAL_SECRET = _realtime_internal_secret
REALTIME_TIMEOUT_SECONDS = float(_get_env("REALTIME_TIMEOUT_SECONDS", "2.5").strip())