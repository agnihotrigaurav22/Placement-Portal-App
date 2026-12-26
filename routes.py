import csv
import io
from datetime import datetime, timezone

from flask import Blueprint, Response, current_app, g, jsonify, request
from sqlalchemy import func

import sandbox
from access import BadInput, link, number, signed_in, text
from extensions import cache
from models import Application, CompanyProfile, PlacementDrive, StudentProfile, User, db

api_bp = Blueprint('api', __name__)
STAGES = ('Applied', 'Shortlisted', 'Selected', 'Rejected')


@api_bp.errorhandler(BadInput)
def bad_input(error):
    return jsonify(msg=str(error)), 400


def iso(moment):
    return moment.strftime('%Y-%m-%dT%H:%M:%SZ') if moment else None


def read_time(value, label):
    """Accepts an ISO time with a zone and stores it as plain UTC."""
    try:
        moment = datetime.fromisoformat(str(value).replace('Z', '+00:00'))
    except ValueError:
        raise BadInput(f'{label} is not a date.')
    return moment.astimezone(timezone.utc).replace(tzinfo=None) if moment.tzinfo else moment


def branches(drive):
    return [b.strip() for b in drive.branch_eligibility.split(',') if b.strip()]


def why_not(student, drive):
    """Every reason this student can't apply. An empty list means they can."""
    reasons, allowed = [], [b.lower() for b in branches(drive)]
    if student.cgpa < drive.min_cgpa:
        reasons.append(f'Needs a CGPA of {drive.min_cgpa:g}. Yours is {student.cgpa:g}.')
    if student.year_of_graduation != drive.year_eligibility:
        reasons.append(f'For the class of {drive.year_eligibility}.')
    if student.branch.lower() not in allowed and 'any' not in allowed:
        reasons.append(f'Not open to {student.branch}.')
    return reasons


def drive_json(d, **extra):
    return dict(id=d.id, company_name=d.company.company_name, job_title=d.job_title, job_description=d.job_description,
                branches=branches(d), min_cgpa=d.min_cgpa, year_eligibility=d.year_eligibility,
                application_deadline=iso(d.application_deadline), status=d.status, **extra)


def open_drives():
    """Approved drives from companies in good standing, soonest deadline first."""
    return (PlacementDrive.query.join(CompanyProfile)
            .filter(PlacementDrive.status == 'Approved', CompanyProfile.approval_status == 'Approved',
                    PlacementDrive.application_deadline > datetime.utcnow())
            .order_by(PlacementDrive.application_deadline).all())


@api_bp.get('/drives')
def public_drives():
    return jsonify([drive_json(d) for d in open_drives()])


# Placement office

def stats_key():
    return 'admin_dashboard:' + (sandbox.fingerprint() if current_app.config['SANDBOX'] else 'all')


def forget_stats():
    cache.delete(stats_key())


@api_bp.get('/admin/dashboard')
@signed_in('admin')
def admin_dashboard():
    # Cached after the access check, so the numbers never reach anyone else.
    stats = cache.get(stats_key())
    if stats is None:
        def students_with(*statuses):
            return (db.session.query(func.count(func.distinct(Application.student_id)))
                    .filter(Application.status.in_(statuses)).scalar())
        by_branch = db.session.query(StudentProfile.branch, func.count(StudentProfile.id)).group_by(StudentProfile.branch).all()
        placed = dict(db.session.query(StudentProfile.branch, func.count(func.distinct(StudentProfile.id)))
                      .join(Application).filter(Application.status == 'Selected').group_by(StudentProfile.branch)
                      .with_entities(StudentProfile.branch, func.count(func.distinct(StudentProfile.id))).all())
        stats = dict(
            total_students=StudentProfile.query.count(), total_companies=CompanyProfile.query.count(),
            total_drives=PlacementDrive.query.count(), total_applications=Application.query.count(),
            applied_students=students_with(*STAGES), shortlisted_students=students_with('Shortlisted', 'Selected'),
            selected_students=students_with('Selected'),
            branches=[dict(name=b, students=n, placed=placed.get(b, 0)) for b, n in sorted(by_branch, key=lambda x: -x[1])])
        cache.set(stats_key(), stats, timeout=180)
    return jsonify(stats)


def set_status(item, field, allowed):
    status = request.get_json().get('status')
    if not item:
        return jsonify(msg='Not found.'), 404
    if status not in allowed:
        raise BadInput('That is not a status.')
    setattr(item, field, status)
    db.session.commit()
    forget_stats()
    return jsonify(msg='Saved.')


@api_bp.get('/admin/companies')
@signed_in('admin')
def admin_get_companies():
    return jsonify([dict(id=c.id, company_name=c.company_name, hr_contact=c.hr_contact, website=c.website,
                         approval_status=c.approval_status, active=c.user.active, user_id=c.user_id, drives=len(c.drives))
                    for c in CompanyProfile.query.order_by(CompanyProfile.company_name)])


@api_bp.put('/admin/companies/<int:company_id>/status')
@signed_in('admin')
def update_company_status(company_id):
    return set_status(db.session.get(CompanyProfile, company_id), 'approval_status', ('Approved', 'Pending', 'Blacklisted'))


@api_bp.get('/admin/students')
@signed_in('admin')
def admin_get_students():
    return jsonify([dict(id=s.id, name=s.name, branch=s.branch, cgpa=s.cgpa, year_of_graduation=s.year_of_graduation,
                         user_id=s.user_id, active=s.user.active, applications=len(s.applications),
                         placed=next((a.drive.company.company_name for a in s.applications if a.status == 'Selected'), None))
                    for s in StudentProfile.query.order_by(StudentProfile.name)])


@api_bp.put('/admin/users/<int:user_id>/active')
@signed_in('admin')
def update_user_active(user_id):
    user = db.session.get(User, user_id)
    if not user or user.role == 'admin':
        return jsonify(msg='Not found.'), 404
    user.active = bool(request.get_json().get('active', True))
    db.session.commit()
    forget_stats()
    return jsonify(msg='Saved.')


@api_bp.get('/admin/drives')
@signed_in('admin')
def admin_get_drives():
    return jsonify([drive_json(d, applicants=len(d.applications)) for d in PlacementDrive.query.order_by(PlacementDrive.created_at.desc())])


@api_bp.put('/admin/drives/<int:drive_id>/status')
@signed_in('admin')
def update_drive_status(drive_id):
    return set_status(db.session.get(PlacementDrive, drive_id), 'status', ('Approved', 'Pending', 'Closed', 'Rejected'))


# Companies

@api_bp.get('/company/drives')
@signed_in('company')
def company_drives():
    rows = PlacementDrive.query.filter_by(company_id=g.user.company_profile.id).order_by(PlacementDrive.created_at.desc())
    return jsonify([drive_json(d, counts={s: sum(a.status == s for a in d.applications) for s in STAGES}) for d in rows])


def drive_from(data):
    return PlacementDrive(
        job_title=text(data, 'job_title', 'Job title'), job_description=text(data, 'job_description', 'Description', 3000),
        branch_eligibility=text(data, 'branch_eligibility', 'Branches', 200), min_cgpa=number(data, 'min_cgpa', 'Minimum CGPA', 0, 10),
        year_eligibility=number(data, 'year_eligibility', 'Graduation year', 2000, 2100, int))


@api_bp.post('/company/drives')
@signed_in('company')
def create_drive():
    data = request.get_json()
    drive = drive_from(data)
    drive.application_deadline = read_time(data.get('application_deadline'), 'Deadline')
    if drive.application_deadline <= datetime.utcnow():
        raise BadInput('The deadline has already passed.')
    drive.company_id, drive.status = g.user.company_profile.id, 'Pending'
    db.session.add(drive)
    db.session.commit()
    forget_stats()
    return jsonify(msg='Sent to the placement office for approval.'), 201


@api_bp.post('/company/reach')
@signed_in('company')
def drive_reach():
    """How many students could apply, while the company is still writing the notice."""
    draft = drive_from({**request.get_json(), 'job_title': 'x', 'job_description': 'x'})
    students = StudentProfile.query.join(User).filter(User.active).all()
    return jsonify(eligible=sum(not why_not(s, draft) for s in students), total=len(students))


def application_json(a):
    return dict(application_id=a.id, student_name=a.student.name, branch=a.student.branch, cgpa=a.student.cgpa,
                resume_link=a.student.resume_link, application_date=iso(a.application_date), status=a.status,
                interview_date=iso(a.interview_date), interview_link=a.interview_link,
                offer_salary=a.offer_salary, offer_joining=a.offer_joining)


@api_bp.get('/company/drives/<int:drive_id>/applications')
@signed_in('company')
def company_drive_applications(drive_id):
    drive = PlacementDrive.query.filter_by(id=drive_id, company_id=g.user.company_profile.id).first()
    if not drive:
        return jsonify(msg='Drive not found.'), 404
    return jsonify(drive=drive_json(drive), applications=[application_json(a) for a in drive.applications])


def own_application(app_id):
    a = db.session.get(Application, app_id)
    if not a or a.drive.company_id != g.user.company_profile.id:
        raise BadInput('That application is not yours.')
    return a


@api_bp.put('/company/applications/<int:app_id>/status')
@signed_in('company')
def company_update_app_status(app_id):
    a, status = own_application(app_id), request.get_json().get('status')
    if status not in STAGES:
        raise BadInput('That is not a stage.')
    a.status = status
    if status != 'Selected':
        a.offer_salary = a.offer_joining = None
    db.session.commit()
    forget_stats()
    return jsonify(application_json(a))


@api_bp.put('/company/applications/<int:app_id>/interview')
@signed_in('company')
def company_schedule_interview(app_id):
    a, data = own_application(app_id), request.get_json()
    if a.status not in ('Shortlisted', 'Selected'):
        raise BadInput('Shortlist this student first.')
    when, url = read_time(data.get('interview_date'), 'Interview time'), link(data, 'interview_link', 'Meeting link')
    a.interview_date, a.interview_link = when, url
    db.session.commit()
    return jsonify(application_json(a))


@api_bp.post('/company/applications/<int:app_id>/offer')
@signed_in('company')
def make_offer(app_id):
    a, data = own_application(app_id), request.get_json()
    if a.status != 'Selected':
        raise BadInput('Offers are only for students you have selected.')
    salary, joining = text(data, 'salary', 'Salary', 60), text(data, 'joining_date', 'Joining date', 60)
    a.offer_salary, a.offer_joining = salary, joining
    db.session.commit()
    return jsonify(application_json(a))


# Students

@api_bp.get('/student/drives')
@signed_in('student')
def student_drives():
    student = g.user.student_profile
    mine = {a.drive_id for a in student.applications}
    return jsonify([drive_json(d, reasons=why_not(student, d), applied=d.id in mine) for d in open_drives()])


@api_bp.post('/student/drives/<int:drive_id>/apply')
@signed_in('student')
def student_apply(drive_id):
    student, drive = g.user.student_profile, db.session.get(PlacementDrive, drive_id)
    if not drive or drive.status != 'Approved' or drive.company.approval_status != 'Approved':
        raise BadInput('This drive is not open.')
    if Application.query.filter_by(student_id=student.id, drive_id=drive_id).first():
        raise BadInput('You have already applied.')
    if datetime.utcnow() > drive.application_deadline:
        raise BadInput('The deadline has passed.')
    reasons = why_not(student, drive)
    if reasons:
        raise BadInput(' '.join(reasons))
    db.session.add(Application(student_id=student.id, drive_id=drive_id, status='Applied'))
    db.session.commit()
    forget_stats()
    return jsonify(msg='Applied.'), 201


def my_applications():
    return Application.query.filter_by(student_id=g.user.student_profile.id).order_by(Application.application_date.desc()).all()


@api_bp.get('/student/applications')
@signed_in('student')
def student_applications():
    return jsonify([dict(application_json(a), company_name=a.drive.company.company_name, job_title=a.drive.job_title)
                    for a in my_applications()])


@api_bp.get('/student/applications.csv')
@signed_in('student')
def export_csv():
    out = io.StringIO()
    writer = csv.writer(out)
    writer.writerow(['Company', 'Job title', 'Applied on', 'Status', 'Interview (UTC)', 'Salary'])
    for a in my_applications():
        cells = [a.drive.company.company_name, a.drive.job_title, a.application_date.date().isoformat(), a.status,
                 a.interview_date.strftime('%Y-%m-%d %H:%M') if a.interview_date else '', a.offer_salary or '']
        # A leading ' stops spreadsheets from running text that looks like a formula.
        writer.writerow(["'" + c if c[:1] in ('=', '+', '-', '@') else c for c in cells])
    return Response('\ufeff' + out.getvalue(), mimetype='text/csv', headers={'Content-Disposition': 'attachment; filename=applications.csv'})
