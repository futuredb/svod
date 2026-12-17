"""Local exchange between a single project in Sloy and its Codex folder."""
import json
import os
import re
import secrets
import shutil
import tempfile
import threading
from functools import lru_cache, partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlsplit

lock = threading.RLock()
previews = {}


def inside(root, relative):
    path = root / relative
    if path.resolve() != path or not path.resolve().is_relative_to(root):
        raise ValueError('Файл должен находиться внутри папки проекта.')
    return path


def write(path, content):
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as f:
        try:
            f.write(content)
            f.close()
            os.replace(f.name, path)
        finally:
            Path(f.name).unlink(missing_ok=True)


def write_json(path, data):
    write(path, json.dumps(data, indent=2, ensure_ascii=False).encode('utf-8'))


def folder(root, pid):
    return inside(root, f'projects/{pid}')


def starter_html(assets):
    template = assets/'skills/mobile-prototype-stage-v2/assets/starter/index.html'
    return template.read_text(encoding='utf-8').replace('../system-bars/', 'assets/system-bars/').replace('../controls/', 'assets/controls/')


def snapshot(root, db, state, origin, assets):
    pid = state['project']['id']
    dest = folder(root, pid)
    if not dest.exists():
        dest.parent.mkdir(parents=True,exist_ok=True)
        with tempfile.TemporaryDirectory(dir=dest.parent) as temp:
            seed = Path(temp)/'project'
            shutil.copytree(assets/'template', seed)
            shutil.copytree(assets/'skills', seed/'.agents/skills')
            # Start from the same design shell the local skill uses.
            stage = assets/'skills/mobile-prototype-stage-v2/assets'
            shutil.copytree(stage/'starter', seed/'prototype')
            for part in ('system-bars','controls'):
                shutil.copytree(stage/part, seed/'prototype/assets'/part)
            page=seed/'prototype/index.html'
            page.write_text(starter_html(assets), encoding='utf-8')
            seed.rename(dest)
    base = f'{origin}/p/{pid}/'
    for src in state['sources']:
        src['url'] = base+'?source='+str(src['id'])
        if src['mime']:
            blob=db.execute('select image from sources where project=? and id=?',(pid,src['id'])).fetchone()[0]
            name=f"source-{src['id']}."+('png' if src['mime']=='image/png' else 'jpg')
            write(inside(dest,'context/'+name),blob)
            src['file']=name
    for note in state['notes']:
        note['url']=base+'?note='+str(note['id'])
    for screen in state['screens']:
        screen['url']=base+'map/map.html?screen='+str(screen['id'])
    write_json(inside(dest,'context/project.json'),state)
    if db.execute("select 1 from sqlite_master where name='studio_screens'").fetchone():
        links={str(key):base+'map/map.html?screen='+str(sid) for key,sid in db.execute(
            'select external,screen from studio_screens where project=?',(pid,))}
        write_json(inside(dest,'prototype/sloy-links.json'),links)
    return dest


def map_nodes(prototype):
    # An agent may serialize the registry separately if map-data.js computes it.
    manifest=inside(prototype,'screens.json')
    if manifest.is_file():
        return json.loads(manifest.read_text(encoding='utf-8'))
    data=inside(prototype,'map-data.js')
    if not data.is_file():raise ValueError('Сначала соберите карту в Codex. Нужен prototype/map-data.js или prototype/screens.json.')
    script=data.read_text(encoding='utf-8')
    match=re.search(r'window\.MASCOT_MAP\s*=\s*',script)
    if match:
        try:return json.JSONDecoder().raw_decode(script[match.end():])[0]
        except ValueError:pass
    raise ValueError('Сохраните массив узлов карты в prototype/screens.json в формате JSON.')


def sync(root, db, pid, prototype=None):
    if prototype is None:prototype=inside(folder(root,pid),'prototype')
    nodes=map_nodes(prototype)
    if not isinstance(nodes,list) or not 0<len(nodes)<=2000:raise ValueError('Нужен массив от 1 до 2000 экранов.')
    db.execute('begin immediate')
    db.execute('create table if not exists studio_screens(project integer,external integer,screen integer,primary key(project,external),unique(project,screen))')
    seen=set()
    for n in nodes:
        key=n['id']
        if type(key) is not int or not 1<=key<=2147483647 or key in seen:raise ValueError('У каждого экрана должен быть уникальный положительный ID.')
        seen.add(key)
        code,title,description=(n[k] for k in ('code','title','description'))
        if not all(isinstance(v,str) for v in (code,title,description)) or not code.strip() or not title.strip():
            raise ValueError('Укажите код и название каждого экрана.')
        existing=db.execute('select screen from studio_screens where project=? and external=?',(pid,key)).fetchone()
        shot=inside(prototype,f'map-shots/{key:02}.png')
        image=None
        if shot.is_file():
            if shot.stat().st_size>8*1024**2:raise ValueError(f'Снимок {code} больше 8 МБ.')
            image=shot.read_bytes()
            if not image.startswith(bytes.fromhex('89504e470d0a1a0a')):raise ValueError(f'Снимок {code} должен быть PNG.')
        if existing:
            db.execute('update project_screens set code=?,title=?,description=?,mime=?,image=? where project=? and id=?',
                       (code,title,description,'image/png' if image else None,image,pid,existing[0]))
        else:
            sid=db.execute('select coalesce(max(id),0)+1 from project_screens where project=?',(pid,)).fetchone()[0]
            db.execute('insert into project_screens values(?,?,?,?,?,?,?)',(pid,sid,code,title,description,'image/png' if image else None,image))
            db.execute('insert into studio_screens values(?,?,?)',(pid,key,sid))
    return len(seen)


def has_embedded_stage(page):
    if not page.is_file():
        return False
    version = page.stat()
    return _embedded_stage(page, version.st_mtime_ns, version.st_size)


@lru_cache(maxsize=128)
def _embedded_stage(page, modified, size):
    # Legacy stage templates have both an entry control and a settings panel.
    ids = set()
    with page.open('rb') as src:
        for line in src:
            ids.update(re.findall(rb"""\bid\s*=\s*["'](enter|presentationPanel|presentation)["']""",line))
            if b'enter' in ids and len(ids)>1:
                return True
    return False


class Preview(SimpleHTTPRequestHandler):
    extensions_map = dict(SimpleHTTPRequestHandler.extensions_map, **{'.html':'text/html; charset=utf-8'})

    def do_GET(self):
        path = Path(self.translate_path(self.path))
        if path == self.server.root/'index.html' and has_embedded_stage(path):
            # Older stage scripts still use these controls internally to enter settings.
            bridge = b"<style>#enter,#compactEnter{display:none!important}</style>"
            if urlsplit(self.path).query == 'svod-presentation=1':
                bridge += b"<script>window.addEventListener('load',()=>document.getElementById('enter')?.click())</script>"
        elif path==self.server.root/'map.html' and path.is_file():
            # The preview runs on its own origin. Only a numeric selection crosses back to Svod.
            bridge = b"""<script>
            window.addEventListener('load',()=>{
              const match=location.hash.match(/^#screen-([0-9]+)$/);
              if(match && typeof focusNode==='function')focusNode(Number(match[1]));
              function notify(e){
                const node=e.target.closest?.('.map-node');
                if(parent!==window && node)parent.postMessage({type:'svod-map-selection',id:Number(node.dataset.id)},'*');
              }
              document.addEventListener('focusin',notify);
              document.addEventListener('click',notify);
            });
            </script>"""
        else:
            return super().do_GET()
        page = path.read_bytes() + bridge
        self.send_response(200)
        self.send_header('Content-Type','text/html; charset=utf-8')
        self.send_header('Content-Length',str(len(page)))
        self.end_headers()
        self.wfile.write(page)

    def translate_path(self, path):
        prefix='/'+self.server.key+'/'
        path=unquote(urlsplit(path).path)
        if self.headers.get('Host')!=f'localhost:{self.server.server_port}' or not path.startswith(prefix):
            return str(self.server.missing)
        parts=path[len(prefix):].split('/')
        if any(p.startswith('.') or '\\' in p or chr(0) in p for p in parts):return str(self.server.missing)
        try:return str(inside(self.server.root,'/'.join(parts) or 'index.html'))
        except ValueError:return str(self.server.missing)

    def list_directory(self,path):
        self.send_error(404)

    def end_headers(self):
        self.send_header('Referrer-Policy','no-referrer')
        self.send_header('Cache-Control','no-store')
        super().end_headers()

    def log_message(self,*args):
        pass


def preview(root,pid,map_view,entry=None):
    proto=inside(folder(root,pid),'prototype')
    entry=entry or ('map.html' if map_view else 'index.html')
    if not inside(proto,urlsplit(entry).path).is_file():
        raise ValueError('Карта ещё не собрана в Codex.' if map_view else 'Сначала подготовьте папку Codex.')
    with lock:
        if proto not in previews:
            server=ThreadingHTTPServer(('127.0.0.1',0),partial(Preview,directory=str(proto)))
            server.root=proto
            server.key=secrets.token_urlsafe(24)
            server.missing=proto/('.missing-'+server.key)
            previews[proto]=server
            threading.Thread(target=server.serve_forever,daemon=True).start()
        server=previews[proto]
        return f'http://localhost:{server.server_port}/{server.key}/{entry}'
