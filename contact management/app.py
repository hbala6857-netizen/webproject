from flask import Flask, render_template, jsonify, request, redirect, url_for, session
import json
import os
from datetime import datetime
from functools import wraps

app = Flask(__name__)
app.secret_key = 'contactvault-secret-key-2024'

BASE_DIR      = os.path.dirname(__file__)
DATA_DIR      = os.path.join(BASE_DIR, 'data')
CONTACTS_FILE = os.path.join(DATA_DIR, 'contacts.json')
USERS_FILE    = os.path.join(DATA_DIR, 'users.json')

os.makedirs(DATA_DIR, exist_ok=True)

DEFAULT_USERS = {"admin": "admin123", "user": "user123"}


def load_users():
    if not os.path.exists(USERS_FILE):
        with open(USERS_FILE, 'w') as f:
            json.dump(DEFAULT_USERS, f, indent=2)
        return DEFAULT_USERS
    with open(USERS_FILE, 'r') as f:
        return json.load(f)


def load_contacts():
    if not os.path.exists(CONTACTS_FILE):
        with open(CONTACTS_FILE, 'w') as f:
            json.dump([], f)
        return []
    try:
        with open(CONTACTS_FILE, 'r') as f:
            content = f.read().strip()
            if not content:
                return []
            return json.loads(content)
    except Exception:
        return []


def save_contacts(contacts):
    with open(CONTACTS_FILE, 'w') as f:
        json.dump(contacts, f, indent=2)


def login_required(f):
    @wraps(f)
    def decorated(*args, **kwargs):
        if 'username' not in session:
            return redirect(url_for('login'))
        return f(*args, **kwargs)
    return decorated


# ══════════════════════════════════════════════
#  AUTH
# ══════════════════════════════════════════════
@app.route('/login', methods=['GET', 'POST'])
def login():
    if 'username' in session:
        return redirect(url_for('index'))
    error = None
    if request.method == 'POST':
        username = request.form.get('username', '').strip()
        password = request.form.get('password', '').strip()
        users = load_users()
        if username in users and users[username] == password:
            session['username'] = username
            return redirect(url_for('index'))
        error = 'Invalid username or password.'
    return render_template('login.html', error=error)


@app.route('/logout')
def logout():
    session.clear()
    return redirect(url_for('login'))


# ══════════════════════════════════════════════
#  MAIN PAGE
# ══════════════════════════════════════════════
@app.route('/')
@login_required
def index():
    return render_template('index.html', username=session['username'])


# ══════════════════════════════════════════════
#  API
# ══════════════════════════════════════════════
@app.route('/api/contacts', methods=['GET'])
@login_required
def api_get_contacts():
    contacts = load_contacts()
    search = request.args.get('search', '').strip().lower()
    group  = request.args.get('group', '').strip()
    if search:
        contacts = [c for c in contacts if
            search in c.get('name',    '').lower() or
            search in c.get('phone',   '').lower() or
            search in c.get('email',   '').lower() or
            search in c.get('address', '').lower()]
    if group and group != 'All':
        contacts = [c for c in contacts if c.get('group') == group]
    return jsonify(contacts)


@app.route('/api/contacts', methods=['POST'])
@login_required
def api_add_contact():
    try:
        data = request.get_json(force=True, silent=True) or {}
        name = data.get('name', '').strip()
        if not name:
            return jsonify({'error': 'Name is required'}), 400
        contacts = load_contacts()
        new_contact = {
            'id':         int(datetime.now().timestamp() * 1000),
            'name':       name,
            'phone':      data.get('phone',   '').strip(),
            'email':      data.get('email',   '').strip(),
            'address':    data.get('address', '').strip(),
            'notes':      data.get('notes',   '').strip(),
            'group':      data.get('group',   'General'),
            'created_at': datetime.now().strftime('%d %b %Y'),
        }
        contacts.append(new_contact)
        save_contacts(contacts)
        return jsonify(new_contact), 201
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/contacts/<int:contact_id>', methods=['PUT'])
@login_required
def api_update_contact(contact_id):
    try:
        data = request.get_json(force=True, silent=True) or {}
        contacts = load_contacts()
        for c in contacts:
            if c['id'] == contact_id:
                c['name']    = data.get('name',    c.get('name',    '')).strip()
                c['phone']   = data.get('phone',   c.get('phone',   '')).strip()
                c['email']   = data.get('email',   c.get('email',   '')).strip()
                c['address'] = data.get('address', c.get('address', '')).strip()
                c['notes']   = data.get('notes',   c.get('notes',   '')).strip()
                c['group']   = data.get('group',   c.get('group',   'General'))
                save_contacts(contacts)
                return jsonify(c)
        return jsonify({'error': 'Contact not found'}), 404
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/contacts/<int:contact_id>', methods=['DELETE'])
@login_required
def api_delete_contact(contact_id):
    try:
        contacts = load_contacts()
        new_list = [c for c in contacts if c['id'] != contact_id]
        if len(new_list) == len(contacts):
            return jsonify({'error': 'Contact not found'}), 404
        save_contacts(new_list)
        return jsonify({'deleted': contact_id})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/contacts/bulk-delete', methods=['POST'])
@login_required
def api_bulk_delete():
    try:
        data     = request.get_json(force=True, silent=True) or {}
        ids      = set(data.get('ids', []))
        contacts = load_contacts()
        new_list = [c for c in contacts if c['id'] not in ids]
        save_contacts(new_list)
        return jsonify({'deleted': len(contacts) - len(new_list)})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/me')
@login_required
def api_me():
    return jsonify({'username': session['username']})


if __name__ == '__main__':
    app.run(debug=True)