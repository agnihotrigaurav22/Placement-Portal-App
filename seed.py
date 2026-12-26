"""Made-up people, companies and jobs, dated relative to now."""
import random
from datetime import datetime, timedelta

from werkzeug.security import generate_password_hash

from models import Application, CompanyProfile, PlacementDrive, StudentProfile, User

DEMO_EMAILS = {'student': 'riya@example.com', 'company': 'hiring@kestrel.example.com', 'admin': 'admin@institute.edu'}

COMPANIES = [('Kestrel Labs', 'kestrel', 'Approved'), ('Banyan Systems', 'banyan', 'Approved'), ('Tidewater Analytics', 'tidewater', 'Approved'),
             ('Copperline Motors', 'copperline', 'Approved'), ('Fernhill Bank', 'fernhill', 'Approved'), ('Lantern Health', 'lantern', 'Approved'),
             ('Quarry Cloud', 'quarry', 'Pending'), ('Northgate Foods', 'northgate', 'Pending')]

# company, title, description, branches, minimum CGPA, days until the deadline, status
DRIVES = [
    (0, 'Machine learning engineer', 'Train and ship the models behind our crop-disease app. You will own one model from data to phone, with a mentor for the first six months.', 'CSE, Data Science, ECE', 8.0, 9, 'Approved'),
    (1, 'Backend developer', 'Build the booking service used by 300 clinics. Python, Postgres and a lot of careful testing.', 'CSE, IT, Data Science', 7.0, 4, 'Approved'),
    (2, 'Data analyst', 'Turn port and shipping records into answers our clients can act on. SQL every day, Python most days.', 'Any', 6.5, 12, 'Approved'),
    (3, 'Battery systems engineer', 'Test battery packs on the bench and in the vehicle, then write the software that watches over them.', 'EEE, Mechanical, ECE', 7.5, 7, 'Approved'),
    (4, 'Risk analyst', 'Work out which loans are likely to go wrong, and explain why to people who are not analysts.', 'Any', 8.5, 15, 'Approved'),
    (5, 'Medical imaging intern', 'Six months with our X-ray team, labelling, training and checking models beside radiologists.', 'CSE, Data Science', 8.0, 18, 'Approved'),
    (0, 'Frontend developer', 'Make the app our farmers use quick and clear on a cheap phone with a weak signal.', 'CSE, IT', 7.0, 20, 'Approved'),
    (3, 'Production planner', 'Keep two assembly lines supplied. Suits someone who likes spreadsheets and factory floors.', 'Mechanical, Civil', 6.0, 11, 'Approved'),
    (2, 'Data platform engineer', 'Look after the pipelines that feed every report we publish.', 'CSE, IT, Data Science', 7.5, 24, 'Pending'),
    (5, 'Clinical data associate', 'Check trial data before it reaches the statisticians.', 'Any', 6.0, 21, 'Pending'),
    (0, 'Summer research intern', "Last summer's intake, now closed.", 'CSE, Data Science', 8.0, -40, 'Closed'),
]
NAMES = ['Riya Sharma', 'Aarav Menon', 'Isha Kulkarni', 'Dev Bhatia', 'Meher Gill', 'Kabir Anand', 'Sana Qureshi', 'Rohan Das', 'Tara Pillai', 'Nikhil Rao',
         'Ananya Bose', 'Farhan Ali', 'Leela Nair', 'Yash Thakur', 'Pooja Shetty', 'Arnav Joshi', 'Zoya Khan', 'Manav Sethi', 'Diya Reddy', 'Om Prakash',
         'Kavya Iyer', 'Varun Malik', 'Neha Yadav', 'Joel Mathew', 'Aditi Ghosh', 'Harsh Vora', 'Simran Kaur', 'Imran Shaikh', 'Mira Chawla', 'Parth Desai',
         'Ritu Saini', 'Samir Kapoor', 'Uma Hegde', 'Gopal Verma', 'Ekta Jain', 'Karan Bedi']
BRANCHES = ['CSE', 'Data Science', 'ECE', 'IT', 'Mechanical', 'EEE', 'Civil']


def can_apply(student, drive):
    allowed = [b.strip() for b in drive.branch_eligibility.split(',')]
    return student.cgpa >= drive.min_cgpa and ('Any' in allowed or student.branch in allowed)


def seed(session, admin_password='admin123', when=None):
    """You can sign in as the three accounts in DEMO_EMAILS. '!' is not a valid hash, so the others can't be used."""
    rng, now = random.Random(5), when or datetime.utcnow()
    year = now.year + 1 if now.month > 6 else now.year
    session.add(User(email=DEMO_EMAILS['admin'], password=generate_password_hash(admin_password), role='admin', created_at=now))

    students = []
    for i, name in enumerate(NAMES):
        branch = rng.choices(BRANCHES, [9, 7, 5, 4, 4, 3, 2])[0]
        cgpa = round(min(9.8, max(5.6, rng.gauss(7.8, .9))), 1)
        if i == 0:
            branch, cgpa = 'Data Science', 8.2
        profile = StudentProfile(name=name, branch=branch, cgpa=cgpa, year_of_graduation=year, resume_link='https://example.com/resume')
        email = DEMO_EMAILS['student'] if i == 0 else name.lower().replace(' ', '.') + '@example.com'
        session.add(User(email=email, password=generate_password_hash('student123') if i == 0 else '!', role='student', student_profile=profile, created_at=now - timedelta(days=70 - i)))
        students.append(profile)

    companies = []
    for name, slug, status in COMPANIES:
        address = f'hiring@{slug}.example.com'
        profile = CompanyProfile(company_name=name, hr_contact=address, website=f'https://{slug}.example.com', approval_status=status)
        session.add(User(email=address, password=generate_password_hash('company123') if address == DEMO_EMAILS['company'] else '!', role='company', company_profile=profile, created_at=now))
        companies.append(profile)

    placed = set()
    for i, (company, title, about, branches, cgpa, days, status) in enumerate(DRIVES):
        drive = PlacementDrive(company=companies[company], job_title=title, job_description=about, branch_eligibility=branches, min_cgpa=cgpa,
                               year_eligibility=year, application_deadline=now + timedelta(days=days, hours=3), status=status,
                               created_at=now - timedelta(days=30 - i))
        session.add(drive)
        if status == 'Pending':
            continue
        for s in students[1:]:
            if can_apply(s, drive) and rng.random() < .62:
                stage = rng.choices(['Applied', 'Shortlisted', 'Selected', 'Rejected'], [6, 3, 1.3, 1.5])[0]
                if stage == 'Selected' and s.name in placed:
                    stage = 'Applied'
                if stage == 'Selected':
                    placed.add(s.name)
                add(session, s, drive, stage, now, rng)
        # The demo student has one application at each interesting point.
        stage = {1: 'Shortlisted', 2: 'Applied', 10: 'Rejected'}.get(i)
        if stage:
            add(session, students[0], drive, stage, now, rng)
    session.commit()


def add(session, student, drive, stage, now, rng):
    interview = (now + timedelta(days=rng.randint(1, 6))).replace(hour=rng.choice([5, 6, 8, 9, 10]), minute=30, second=0, microsecond=0)
    booked = stage in ('Shortlisted', 'Selected')
    if stage == 'Selected':
        interview -= timedelta(days=9)
    elif stage == 'Shortlisted' and student.name != NAMES[0] and rng.random() < .4:
        booked = False
    session.add(Application(student=student, drive=drive, status=stage,
                            application_date=now - timedelta(days=rng.randint(10, 14), hours=rng.randint(0, 20)),
                            interview_date=interview if booked else None,
                            interview_link='https://meet.example.com/interview' if booked else None))
