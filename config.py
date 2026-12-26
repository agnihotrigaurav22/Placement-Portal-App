import os
import secrets
from datetime import timedelta


class Config:
    SECRET_KEY = os.environ.get('SECRET_KEY') or secrets.token_hex(32)
    JWT_SECRET_KEY = os.environ.get('JWT_SECRET_KEY') or SECRET_KEY
    JWT_ACCESS_TOKEN_EXPIRES = timedelta(days=1)

    # On the public demo every visitor gets a private copy of the sample data.
    SANDBOX = bool(os.environ.get('VERCEL') or os.environ.get('SANDBOX'))
    SANDBOX_DIR = os.environ.get('SANDBOX_DIR', '/tmp/placement')

    # The demo never touches the shared database, and Vercel has nowhere to put one.
    SQLALCHEMY_DATABASE_URI = 'sqlite://' if SANDBOX else os.environ.get('DATABASE_URL', 'sqlite:///ppa_database.db')

    # Set your own before putting this online with real data.
    ADMIN_PASSWORD = os.environ.get('ADMIN_PASSWORD', 'admin123')

    SESSION_COOKIE_SAMESITE = 'Lax'
    SESSION_COOKIE_SECURE = bool(os.environ.get('VERCEL'))

    # Use CACHE_TYPE=RedisCache with CACHE_REDIS_URL when running several workers
    CACHE_TYPE = os.environ.get('CACHE_TYPE', 'SimpleCache')
    CACHE_REDIS_URL = os.environ.get('CACHE_REDIS_URL')
    CACHE_DEFAULT_TIMEOUT = 300

    # Background jobs (tasks.py). No email is sent unless the mail settings are set.
    CELERY_BROKER_URL = os.environ.get('CELERY_BROKER_URL', 'redis://localhost:6379/1')
    CELERY_RESULT_BACKEND = os.environ.get('CELERY_RESULT_BACKEND', 'redis://localhost:6379/2')
    MAIL_SERVER = os.environ.get('MAIL_SERVER', 'smtp.gmail.com')
    MAIL_PORT = int(os.environ.get('MAIL_PORT', 587))
    MAIL_USERNAME = os.environ.get('MAIL_USERNAME')
    MAIL_PASSWORD = os.environ.get('MAIL_PASSWORD')
    REPORT_RECIPIENT = os.environ.get('REPORT_RECIPIENT')
