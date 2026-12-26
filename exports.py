import csv
import io


def applications_csv(student):
    """The student's applications as the text of a CSV file."""
    out = io.StringIO()
    writer = csv.writer(out)
    writer.writerow(['Student ID', 'Company Name', 'Drive Title', 'Application Status', 'Application Date'])
    for application in student.applications:
        writer.writerow([student.id, application.drive.company.company_name, application.drive.job_title,
                         application.status, application.application_date.isoformat()])
    return out.getvalue()
