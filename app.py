from flask import Flask, Response, abort, render_template
from itsdangerous import BadData
from config import Config
from models import db, User
from extensions import cache, jwt
from demo import build_sample
import sandbox

def create_app():
    app = Flask(__name__)
    app.config.from_object(Config)

    db.init_app(app)
    jwt.init_app(app)
    cache.init_app(app)
    if app.config['SANDBOX']:
        sandbox.init_sandbox(app, build_sample, settle=db.session.remove)

    # Note: Import routes later to avoid circular dependencies
    from auth import auth_bp
    from routes import api_bp
    
    app.register_blueprint(auth_bp, url_prefix='/api/auth')
    app.register_blueprint(api_bp, url_prefix='/api')

    @app.route('/')
    def index():
        return render_template('index.html')

    @app.route('/<path:path>')
    def catch_all(path):
        return render_template('index.html')

    @app.route('/static/applications_export_<token>.csv')
    def export_file(token):
        # The live demo has no Celery worker, so the file is written when it is downloaded
        from exports import applications_csv
        from models import StudentProfile
        from routes import export_signer
        if not app.config['SANDBOX']:
            return app.send_static_file(f'applications_export_{token}.csv')
        try:
            student = db.session.get(StudentProfile, export_signer().loads(token, max_age=600))
        except BadData:
            abort(404)
        return Response(applications_csv(student), mimetype='text/csv',
                        headers={'Content-Disposition': 'attachment; filename=applications.csv'})

    return app

def setup_db(app):
    """Create the local database and fill it with sample data the first time."""
    from seed import seed
    with app.app_context():
        db.create_all()
        if not User.query.first():
            seed(db.session, app.config['ADMIN_PASSWORD'])
