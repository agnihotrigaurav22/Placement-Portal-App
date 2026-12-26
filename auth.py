from flask import Blueprint, current_app, g, jsonify, request
from flask_jwt_extended import create_access_token
from werkzeug.security import check_password_hash, generate_password_hash

from access import BadInput, link, number, signed_in, text
from models import CompanyProfile, StudentProfile, User, db
import sandbox
from seed import DEMO_EMAILS

auth_bp = Blueprint('auth', __name__)


@auth_bp.errorhandler(BadInput)
def bad_input(error):
    return jsonify(msg=str(error)), 400


def display_name(user):
    if user.role == 'student':
        return user.student_profile.name
    if user.role == 'company':
        return user.company_profile.company_name
    return 'Placement office'


def token_for(user):
    token = create_access_token(identity=str(user.id), additional_claims={'role': user.role})
    return jsonify(access_token=token, role=user.role, name=display_name(user))


def student_fields(data):
    return dict(name=text(data, 'name', 'Name', 120), branch=text(data, 'branch', 'Branch', 100),
                cgpa=number(data, 'cgpa', 'CGPA', 0, 10),
                year_of_graduation=number(data, 'year_of_graduation', 'Graduation year', 2000, 2100, int),
                resume_link=link(data, 'resume_link', 'Resume link'))


def company_fields(data):
    return dict(company_name=text(data, 'company_name', 'Company name'),
                hr_contact=text(data, 'hr_contact', 'HR contact', 100),
                website=link(data, 'website', 'Website'))


@auth_bp.post('/register')
def register():
    data = request.get_json()
    role = data.get('role')
    if role not in ('student', 'company'):
        raise BadInput('Choose student or company.')
    email = text(data, 'email', 'Email', 120).lower()
    if len(data.get('password') or '') < 6:
        raise BadInput('Use a password with at least 6 characters.')
    if User.query.filter_by(email=email).first():
        raise BadInput('That email already has an account.')

    user = User(email=email, password=generate_password_hash(data['password']), role=role)
    if role == 'student':
        user.student_profile = StudentProfile(**student_fields(data))
    else:
        user.company_profile = CompanyProfile(**company_fields(data), approval_status='Pending')
    db.session.add(user)
    db.session.commit()
    if role == 'company':
        return jsonify(msg='Account made. You can sign in once the placement office approves your company.'), 201
    return token_for(user), 201


@auth_bp.post('/login')
def login():
    data = request.get_json()
    user = User.query.filter_by(email=str(data.get('email') or '').strip().lower()).first()
    if not user or not check_password_hash(user.password, data.get('password') or ''):
        return jsonify(msg="That email and password don't match."), 401
    if not user.active:
        return jsonify(msg='This account has been turned off.'), 403
    if user.role == 'company' and user.company_profile.approval_status != 'Approved':
        return jsonify(msg='The placement office has not approved this company yet.'), 403
    return token_for(user)


@auth_bp.post('/demo/<role>')
def demo(role):
    user = User.query.filter_by(email=DEMO_EMAILS.get(role)).first()
    if not user:
        return jsonify(msg='The demo accounts are not in this database.'), 404
    if not user.active or (role == 'company' and user.company_profile.approval_status != 'Approved'):
        return jsonify(msg='You blocked this account while signed in as the placement office. Start the demo again to use it.'), 403
    return token_for(user)


@auth_bp.post('/demo-reset')
def demo_reset():
    if current_app.config['SANDBOX']:
        db.session.remove()
        sandbox.reset()
    return jsonify(msg='Sample data is back to how it started.')


@auth_bp.get('/me')
@signed_in()
def me():
    user = g.user
    data = dict(id=user.id, email=user.email, role=user.role, name=display_name(user))
    if user.role == 'student':
        p = user.student_profile
        data['profile'] = dict(name=p.name, branch=p.branch, cgpa=p.cgpa, year_of_graduation=p.year_of_graduation, resume_link=p.resume_link)
    elif user.role == 'company':
        p = user.company_profile
        data['profile'] = dict(company_name=p.company_name, hr_contact=p.hr_contact, website=p.website)
    return jsonify(data)


@auth_bp.put('/me')
@signed_in()
def update_me():
    user, data = g.user, request.get_json()
    if user.role == 'admin':
        raise BadInput('This account has no profile.')
    profile, fields = (user.student_profile, student_fields) if user.role == 'student' else (user.company_profile, company_fields)
    for key, value in fields(data).items():
        setattr(profile, key, value)
    db.session.commit()
    return jsonify(msg='Saved.', name=display_name(user))
