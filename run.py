from app import create_app, setup_db

app = create_app()

if __name__ == '__main__':
    setup_db(app)
    app.run(debug=True, port=5001)
