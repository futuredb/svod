"""Start this copy of the local design studio."""
import argparse
import os
import sys
import webbrowser
from pathlib import Path
from threading import Thread

ROOT=Path(__file__).resolve().parent

def main():
    parser=argparse.ArgumentParser(description='Локальная среда дизайнера')
    parser.add_argument('--port',type=int,default=8791)
    parser.add_argument('--no-browser',action='store_true')
    args=parser.parse_args()
    if sys.version_info<(3,9):parser.exit(1,'Установите Python 3.9 или новее.\n')
    os.environ['SLOY_STUDIO']=str(ROOT)
    os.environ['BRIEF_DATA']=str(ROOT/'data')
    sys.path.insert(0,str(ROOT/'app'))
    import server
    try:http=server.ThreadingHTTPServer(('127.0.0.1',args.port),server.Handler)
    except OSError as exc:parser.exit(1,f'Не удалось открыть порт {args.port}: {exc}. Выберите другой через --port.\n')
    with http:
        server.init()
        Thread(target=server.process_reports,daemon=True).start()
        address=f'http://127.0.0.1:{http.server_port}/'
        print('Свод запущен: '+address+'\nДля остановки нажмите Ctrl+C.',flush=True)
        if not args.no_browser:webbrowser.open(address)
        try:http.serve_forever()
        except KeyboardInterrupt:pass

if __name__=='__main__':main()
