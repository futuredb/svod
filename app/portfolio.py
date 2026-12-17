"""Designer accounts, project ownership and project screen registries."""
import os
import hashlib
import hmac
import secrets
import sqlite3
import time
from http.cookies import SimpleCookie, CookieError


COOKIE='sloy_studio_session' if os.environ.get('SLOY_STUDIO') else 'sloy_session'

def migrate(db, with_demo=True):
    db.executescript("""
        CREATE TABLE IF NOT EXISTS designers(id INTEGER PRIMARY KEY, login TEXT NOT NULL UNIQUE, name TEXT NOT NULL, salt BLOB NOT NULL, digest BLOB NOT NULL);
        CREATE TABLE IF NOT EXISTS sessions(digest TEXT PRIMARY KEY, designer INTEGER NOT NULL REFERENCES designers, expires INTEGER NOT NULL);
        CREATE TABLE IF NOT EXISTS projects(id INTEGER PRIMARY KEY, owner INTEGER REFERENCES designers, name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '');
        CREATE INDEX IF NOT EXISTS projects_owner ON projects(owner);
        CREATE TABLE IF NOT EXISTS project_screens(project INTEGER NOT NULL REFERENCES projects, id INTEGER NOT NULL, code TEXT NOT NULL, title TEXT NOT NULL, description TEXT NOT NULL, mime TEXT, image BLOB, PRIMARY KEY(project,id));
    """)
    if with_demo:db.execute("insert or ignore into projects(id,name,description) values(1,'Маскот','Создание и настройка персонажа Рэкса — от выбора внешности до первого чата.')")
    for table in ('sources','runs'):
        if 'project' not in [r[1] for r in db.execute(f'pragma table_info({table})')]:
            db.execute(f'alter table {table} add column project integer not null default 1')
        db.execute(f'create index if not exists {table}_project on {table}(project,id)')
    if 'project' not in [r[1] for r in db.execute('pragma table_info(meeting_imports)')]:
        db.execute('alter table meeting_imports rename to old_meeting_imports')
        db.execute('create table meeting_imports(project integer not null,meeting text,digest text,source integer,primary key(project,meeting,digest))')
        db.execute('insert into meeting_imports select 1,meeting,digest,source from old_meeting_imports')
        db.execute('drop table old_meeting_imports')


def cookie_key(headers):
    cookie=SimpleCookie()
    try:
        cookie.load(headers.get('Cookie',''))
    except CookieError:
        return ''
    token=cookie.get(COOKIE)
    return hashlib.sha256(token.value.encode()).hexdigest() if token else ''


def current_user(db,headers):
    row=db.execute('select d.id,d.name from designers d join sessions s on d.id=s.designer where s.digest=? and s.expires>?',(cookie_key(headers),int(time.time()))).fetchone()
    return dict(row) if row else None


def authenticate(db,data,register):
    name=data.get('name')
    password=data.get('password')
    if not isinstance(name,str) or not 1<=len(name.strip())<=80 or not isinstance(password,str) or len(password)>256:
        raise ValueError('Проверьте имя и пароль.')
    name=name.strip()
    if register:
        if len(password)<8:raise ValueError('Для нового профиля нужен пароль от 8 символов.')
        salt=secrets.token_bytes(16)
        digest=hashlib.pbkdf2_hmac('sha256',password.encode(),salt,600000)
        db.execute('begin immediate')
        try:
            uid=db.execute('insert into designers(login,name,salt,digest) values(?,?,?,?)',(name.casefold(),name,salt,digest)).lastrowid
        except sqlite3.IntegrityError:
            raise ValueError('Такое имя уже занято.') from None
        db.execute('update projects set owner=? where id=1 and owner is null',(uid,))
    else:
        row=db.execute('select * from designers where login=?',(name.casefold(),)).fetchone()
        digest=hashlib.pbkdf2_hmac('sha256',password.encode(),row['salt'] if row else bytes(16),600000)
        if not row or not hmac.compare_digest(row['digest'],digest):raise ValueError('Проверьте имя и пароль.')
        uid=row['id']
    token=secrets.token_urlsafe(32)
    db.execute('delete from sessions where expires<=?',(int(time.time()),))
    db.execute('insert into sessions values(?,?,?)',(hashlib.sha256(token.encode()).hexdigest(),uid,int(time.time())+2592000))
    return token


def project_list(db,owner):
    return [dict(r) for r in db.execute("""
        select p.id,p.name,p.description,(select count(*) from sources where project=p.id) materials,
        (select count(*) from runs where project=p.id and status in ('ready','demo')) reports
        from projects p where owner=? order by id desc
    """,(owner,))]


def registry(db,pid,mascot):
    extra=[dict(r) for r in db.execute('select id,code,title,description,mime from project_screens where project=? order by id',(pid,))]
    return (mascot if pid==1 else [])+extra
