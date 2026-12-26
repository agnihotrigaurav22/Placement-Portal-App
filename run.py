from app import create_app, setup_db

app = create_app()
if not app.config['SANDBOX']:
    setup_db(app)

if __name__ == '__main__':
    app.run(debug=True, port=5001)
