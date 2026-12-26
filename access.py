"""Who is asking, and are they allowed to."""
from functools import wraps

from flask import g, jsonify
from flask_jwt_extended import get_jwt_identity, verify_jwt_in_request

from models import User, db


def signed_in(role=None):
    def wrap(view):
        @wraps(view)
        def checked(*args, **kwargs):
            verify_jwt_in_request()
            user = db.session.get(User, int(get_jwt_identity()))
            if not user:
                return jsonify(msg='The demo data was reset, so please sign in again.'), 401
            if not user.active:
                return jsonify(msg='This account has been turned off.'), 401
            if role and user.role != role:
                return jsonify(msg="Your account can't open that page."), 403
            if role == 'company' and user.company_profile.approval_status != 'Approved':
                return jsonify(msg='The placement office has not approved this company.'), 401
            g.user = user
            return view(*args, **kwargs)
        return checked
    return wrap


class BadInput(ValueError):
    """Raised with a message that is safe to show to the user."""


def text(data, key, label, limit=150, required=True):
    value = str(data.get(key) or '').strip()
    if required and not value:
        raise BadInput(f'{label} is missing.')
    return value[:limit]


def number(data, key, label, low, high, kind=float):
    try:
        value = kind(data.get(key))
    except (TypeError, ValueError):
        raise BadInput(f'{label} should be a number.')
    if not low <= value <= high:
        raise BadInput(f'{label} should be between {low} and {high}.')
    return value


def link(data, key, label):
    value = text(data, key, label, 255, required=False)
    if value and not value.lower().startswith(('http://', 'https://')):
        raise BadInput(f'{label} should start with https://')
    return value
