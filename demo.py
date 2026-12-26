"""Joins the demo sandbox to SQLAlchemy."""
from flask import current_app, g, has_request_context
from flask_sqlalchemy.session import Session
from sqlalchemy import create_engine
from sqlalchemy.orm import Session as PlainSession
from sqlalchemy.pool import NullPool

import sandbox


class SandboxSession(Session):
    """On the public demo, talks to the visitor's own data instead of the shared database."""

    def get_bind(self, *args, **kwargs):
        if not (has_request_context() and current_app.config['SANDBOX']):
            return super().get_bind(*args, **kwargs)
        if 'engine' not in g:
            g.engine = create_engine('sqlite://', creator=sandbox.connect, poolclass=NullPool)
        return g.engine


def build_sample(path, when):
    from models import db
    from seed import seed
    engine = create_engine(f'sqlite:///{path}', poolclass=NullPool)
    db.metadata.create_all(engine)
    with PlainSession(engine) as session:
        seed(session, when=when)
