from flask_caching import Cache
from flask_jwt_extended import JWTManager

cache = Cache()
jwt = JWTManager()


@jwt.token_in_blocklist_loader
def account_is_blocked(header, token):
    # A deactivated or blacklisted account must stop working at once, not when its token expires
    from models import User, db
    user = db.session.get(User, int(token['sub']))
    if not user or user.email != token['email'] or not user.active:
        return True
    return user.role == 'company' and user.company_profile.approval_status != 'Approved'
