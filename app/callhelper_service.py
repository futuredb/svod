"""Transport for the configured CallHelper deployment and immutable meeting sources."""
import hashlib
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen
from uuid import UUID

ORIGIN = 'https://callhelper-iota.vercel.app'
POST_PATHS = frozenset({
    '/api/realtime/session', '/api/insights', '/api/audio/upload',
    '/api/final/transcribe', '/api/final/summarize',
    '/api/context/session', '/api/context/upload', '/api/context/extract',
})


def forward(path, body=None):
    if (body is None and path != '/api/status') or (body is not None and path not in POST_PATHS):
        raise ValueError('Неизвестный маршрут CallHelper.')
    request = Request(ORIGIN + path, data=body, headers={'Content-Type': 'application/json', 'Accept': 'application/json'})
    try:
        with urlopen(request, timeout=300) as response:
            return response.status, response.read()
    except HTTPError as exc:
        if exc.headers.get_content_type() == 'application/json':
            return exc.code, exc.read()
        raise ValueError(f'Сервис CallHelper вернул ошибку {exc.code}. Повторите запрос.') from exc
    except (URLError, TimeoutError, OSError) as exc:
        raise ValueError('Нет соединения с CallHelper. Проверьте сеть и повторите запрос.') from exc


def import_meeting(db, pid, data):
    try:
        meeting = str(UUID(data['meeting']))
    except (ValueError, AttributeError, KeyError, TypeError):
        raise ValueError('У встречи отсутствует идентификатор CallHelper.') from None
    text, title = data.get('text'), data.get('name')
    if not isinstance(text, str) or not text.strip() or len(text) > 1000000:
        raise ValueError('Нужна расшифровка объёмом до миллиона символов.')
    if not isinstance(title, str) or not title.strip() or len(title) > 200:
        raise ValueError('Проверьте название встречи.')
    demo = data.get('demo') is True
    draft = data.get('draft') is True
    name = 'CallHelper · ' + title.strip() + (' · черновик' if draft else '')
    fingerprint = hashlib.sha256((str(demo) + name + '\n' + text).encode()).hexdigest()
    db.execute('begin immediate')
    saved = db.execute('select source from meeting_imports where project=? and meeting=? and digest=?', (pid,meeting, fingerprint)).fetchone()
    if saved:
        return saved[0]
    source = db.execute("insert into sources(project,name,type,text,demo) values(?,?,'Созвон',?,?)",
                        (pid,name, text, int(demo))).lastrowid
    db.execute('insert into meeting_imports values(?,?,?,?)', (pid,meeting, fingerprint, source))
    return source

def quote_time(transcript, quote):
    import re
    normalized = ' '.join(quote.split())
    hits = set()
    for entry in transcript.split('\n\n'):
        match = re.match(r'^\[(\d+:\d{2})\] (?!\[Карта\])', entry)
        if match and normalized in ' '.join(entry.split()):
            hits.add(match[1])
    return hits.pop() if len(hits) == 1 else None
