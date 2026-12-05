import os
from dotenv import load_dotenv
from urllib.parse import urlparse
from pathlib import Path
from datetime import timedelta

# Build paths inside the project like this: BASE_DIR / 'subdir'.
BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(os.path.join(BASE_DIR, '.env'))

# Quick-start development settings - unsuitable for production
# See https://docs.djangoproject.com/en/6.1/howto/deployment/checklist/

# SECURITY WARNING: keep the secret key used in production secret!
SECRET_KEY = os.getenv("DJANGO_SECRET_KEY")

# SECURITY WARNING: don't run with debug turned on in production!
DEBUG = True

ALLOWED_HOSTS = ["localhost", "127.0.0.1"]

GOOGLE_OAUTH_CLIENT_ID = os.getenv("GOOGLE_OAUTH_CLIENT_ID", "")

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

is_dev = os.getenv('DJANGO_ENV') == 'development'
db_url = urlparse(os.getenv("LOCAL_DB") if is_dev else os.getenv('DATABASE_URL'))
is_local = db_url.hostname in ('localhost', '127.0.0.1', None)

DATABASES = {
    'default': {
        'ENGINE': 'django.db.backends.postgresql',
        'NAME': db_url.path.lstrip('/') or 'neondb',
        'USER': db_url.username,
        'PASSWORD': db_url.password,
        'HOST': db_url.hostname,
        'PORT': 5432,
        'CONN_MAX_AGE': 600,
        'CONN_HEALTH_CHECKS': True,
        'ssl_require': True,
        'OPTIONS': {
            'sslmode': 'disable' if is_local else 'require',
        },
    }
}

# Allow your Vite React app to make requests
CORS_ALLOWED_ORIGINS = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:1000",
    "http://127.0.0.1:1000",
]

CORS_ALLOW_CREDENTIALS = True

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

_EMAIL_USER = os.getenv("EMAIL_USER", "").strip()
_EMAIL_APP_PASSWORD = os.getenv("EMAIL_APP_PASSWORD", "").replace(" ", "").strip()
_EMAIL_PORT = int(os.getenv("EMAIL_PORT", "465"))
FRONTEND_URL = os.getenv("FRONTEND_URL", "http://localhost:5173").rstrip("/")

if _EMAIL_USER and _EMAIL_APP_PASSWORD:
    MAILERS = {
        "default": {
            "BACKEND": "django.core.mail.backends.smtp.EmailBackend",
            "OPTIONS": {
                "host": os.getenv("EMAIL_HOST", "smtp.gmail.com"),
                "port": _EMAIL_PORT,
                "username": _EMAIL_USER,
                "password": _EMAIL_APP_PASSWORD,
                "use_tls": _EMAIL_PORT == 587,
                "use_ssl": _EMAIL_PORT == 465,
                "timeout": 15,
            },
        },
    }
    DEFAULT_FROM_EMAIL = f"WorkPilot <{_EMAIL_USER}>"
else:
    MAILERS = {
        "default": {
            "BACKEND": "django.core.mail.backends.console.EmailBackend",
        },
    }
    DEFAULT_FROM_EMAIL = "WorkPilot <noreply@workpilot.local>"


# Realtime Socket.IO bridge settings
REALTIME_ENABLED = os.getenv("REALTIME_ENABLED", "true").strip().lower() not in (
    "0",
    "false",
    "no",
    "off",
)
REALTIME_SERVER_URL = (
    os.getenv("REALTIME_SERVER_URL")
    or os.getenv("NODE_SERVER_URL")
    or "http://127.0.0.1:3000"
).rstrip("/")
NODE_INTERNAL_SECRET = os.getenv("NODE_INTERNAL_SECRET", "")
REALTIME_INTERNAL_SECRET = (
    os.getenv("REALTIME_INTERNAL_SECRET")
    or NODE_INTERNAL_SECRET
    or SECRET_KEY
    or "workpilot-dev-internal-secret"
)
REALTIME_TIMEOUT_SECONDS = float(os.getenv("REALTIME_TIMEOUT_SECONDS", "2.5"))