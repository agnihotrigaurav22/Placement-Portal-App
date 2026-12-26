# Placement Portal

A college placement noticeboard. Students see the jobs they can apply for, companies hire from one board, and the placement office approves both.

**Try it: https://placement-portal-gaurav.vercel.app** (one click signs you in as a student, a company or the placement office)

![The home page, where notices you can't apply for fall off the board](docs/home.jpg)

Move the CGPA slider or change the branch, and the jobs you can't apply for fall off the board.

## What you can do

**As a student**, see which jobs you qualify for, and the exact reason when you don't. Apply once, then follow each application to its result. You can download them all as a CSV.

![Jobs on the student's board, with those already applied for stamped](docs/student.jpg)

**As a company**, post a job and see how many students could apply while you're still writing it. Then drag students from applied to shortlisted to selected, book interviews and write offer letters.

![A company's hiring board with four columns](docs/board.jpg)

**As the placement office**, approve companies and jobs, and see how far students have got.

![The placement office's page, with four approvals waiting](docs/office.jpg)

<img src="docs/phone.jpg" alt="The student's board on a phone" width="280">

## How it is built

- **Server:** Python, Flask, SQLAlchemy and SQLite, with JSON Web Tokens for sign-in
- **Browser:** Vue 3 and Vue Router, with no build step
- **Scheduled emails:** Celery and Redis send deadline reminders and a monthly report. These are off on the live demo

Worth reading in the code:

- [`routes.py`](routes.py) has one function, `why_not`, that decides who can apply. The student's board, the apply button and the company's live count all use it, so they always agree.
- [`sandbox.py`](sandbox.py) gives every visitor to the live demo their own sample data with no database server. Their changes travel in a signed cookie, so any server can rebuild exactly what they saw. It resets after a day.

## Run it yourself

```bash
git clone https://github.com/agnihotrigaurav22/Placement-Portal-App.git
cd Placement-Portal-App
python3 -m venv venv && source venv/bin/activate
pip install -r requirements.txt
python run.py
```

Open http://127.0.0.1:5001. The first run creates a database full of made-up data.

For the scheduled emails, install `requirements-worker.txt`, set the mail settings below and run `./start.sh`.

| Setting | What it does |
| --- | --- |
| `SECRET_KEY` | Keeps people signed in after a restart |
| `ADMIN_PASSWORD` | Lets `admin@example.com` sign in with a password. Set it before the first run |
| `MAIL_USERNAME`, `MAIL_PASSWORD` | The account the emails are sent from |
| `REPORT_RECIPIENT` | Who gets the monthly report |
| `SANDBOX=1` | Gives every visitor their own data, as on the live demo |

The typefaces are Bitter and Libre Franklin, under the SIL Open Font License. Vue is under the MIT License.
