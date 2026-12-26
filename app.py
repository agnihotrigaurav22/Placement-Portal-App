from flask import Flask, jsonify, render_template
from werkzeug.security import generate_password_hash

import sandbox
from config import Config
from demo import build_sample
from extensions import cache, jwt
from models import User, db


def create_app():
    app = Flask(__name__)
    app.config.from_object(Config)

    db.init_app(app)
    jwt.init_app(app)
    cache.init_app(app)
    if app.config['SANDBOX']:
        sandbox.init_sandbox(app, build_sample, settle=db.session.remove)

    from auth import auth_bp
    from routes import api_bp
    app.register_blueprint(auth_bp, url_prefix='/api/auth')
    app.register_blueprint(api_bp, url_prefix='/api')

    @app.route('/')
    @app.route('/<path:path>')
    def index(path=''):
        if path.startswith('api/'):
            return jsonify(msg='Not found'), 404
        return render_template('index.html')

    return app


def setup_db(app):
    """Create the local database and fill it with sample data the first time."""
    from seed import seed
    with app.app_context():
        db.create_all()
        if not User.query.first():
            password = app.config['ADMIN_PASSWORD']
            seed(db.session, generate_password_hash(password) if password else '!')
