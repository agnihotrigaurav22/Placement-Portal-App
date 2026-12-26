#!/bin/bash
# Runs the web app with the scheduled email worker. For the web app alone, use: python run.py
trap 'kill $(jobs -p) 2>/dev/null; exit' EXIT INT TERM

source venv/bin/activate
redis-cli ping > /dev/null 2>&1 || redis-server --daemonize yes
celery -A tasks.celery_app worker --beat --loglevel=info &
python run.py
