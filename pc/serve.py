"""电脑版：只监听本机的小服务。提供网页、“单词书”文件夹、图片文字识别、进度备份。"""
import ctypes, io, json, mimetypes, os, shutil, subprocess, sys, threading, urllib.parse, urllib.request, webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.append(os.path.join(HERE, 'lib'))
ROOT = os.path.dirname(HERE)
WWW, BOOKS, DATA = os.path.join(ROOT,'www'), os.path.join(ROOT,'books'), os.path.join(ROOT,'data')
if os.environ.get('IELTS_TEST'):                         # 自动测试用独立目录，不碰真实进度
    BOOKS, DATA = (os.path.join(os.environ['IELTS_TEST'], d) for d in ('book', 'data'))
PORT = int(os.environ.get('IELTS_PORT', 8778))          # 端口固定：浏览器按地址存进度
URL = 'http://127.0.0.1:%d/' % PORT
_ocr, _lock = None, threading.Lock()


def english_audio(text, accent='', include_language=False):
    """Render plain text in memory using Windows SAPI."""
    import pythoncom
    pythoncom.CoInitialize()
    try:
        audio, actual = _render_wave(text, accent)
        return (audio, actual) if include_language else audio
    finally:
        pythoncom.CoUninitialize()


def _render_wave(text, accent):
    import wave
    from win32com.client import Dispatch
    voice = Dispatch('SAPI.SpVoice')
    preferred = 0x409 if accent == 'en-US' else 0x809
    voices = []
    for item in voice.GetVoices():
        try:
            lang = int(item.GetAttribute('Language').split(';')[0], 16)
        except (ValueError, TypeError):
            continue
        if lang & 1023 == 9:
            voices.append((lang, item))
    if not voices:
        raise RuntimeError('No English SAPI voice')
    lang, voice.Voice = min(voices, key=lambda x: (x[0] != preferred, x[0] not in (0x809, 0x409)))
    actual = {0x809: 'en-GB', 0x409: 'en-US'}.get(lang, 'en')
    stream = Dispatch('SAPI.SpMemoryStream')
    stream.Format.Type = 22  # SAFT22kHz16BitMono
    voice.AllowAudioOutputFormatChangesOnNextSet = False
    voice.AudioOutputStream = stream
    voice.Speak(text, 16)  # SVSFIsNotXML
    pcm = bytes(stream.GetData())
    if not pcm:
        raise RuntimeError('Empty speech')
    out = io.BytesIO()
    with wave.open(out, 'wb') as wav:
        wav.setparams((1, 2, 22050, 0, 'NONE', ''))
        wav.writeframes(pcm)
    return out.getvalue(), actual


def ocr(data):
    """JPEG → [[x0, y0, x1, y1, 文字]]"""
    global _ocr
    import numpy as np
    from PIL import Image
    img = np.array(Image.open(io.BytesIO(data)).convert('RGB'))[:, :, ::-1]
    with _lock:
        if _ocr is None:
            from rapidocr_onnxruntime import RapidOCR
            _ocr = RapidOCR(intra_op_num_threads=4)
        res, _ = _ocr(img)
    return [[float(min(p[0] for p in b)), float(min(p[1] for p in b)), float(max(p[0] for p in b)),
             float(max(p[1] for p in b)), t] for b, t, c in res or [] if float(c) > 0.5]


import wifi_sync

# Track open windows independently of Edge process reuse and page reloads.
import time
class WindowLifetime:
    def __init__(self):
        self.lock = threading.Lock()
        self.windows = 0
        self.until = time.monotonic() + 90

    def connection(self, handler):
        with self.lock:
            self.windows += 1
        try:
            handler.send_response(200)
            handler.send_header('Content-Type','text/event-stream')
            handler.send_header('Cache-Control','no-store')
            handler.end_headers()
            while True:
                handler.wfile.write(b': open\n\n')
                handler.wfile.flush()
                time.sleep(2)
        except OSError:
            pass
        finally:
            with self.lock:
                self.windows -= 1
                self.until = time.monotonic() + 7

    def watch(self, server):
        while True:
            time.sleep(1)
            with self.lock:
                if not self.windows and time.monotonic() >= self.until:
                    break
        server.shutdown()

lifetime = WindowLifetime()

class H(BaseHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'

    def log_message(self, *a):
        pass

    def reply(self, body, kind='application/json; charset=utf-8', code=200, language=None):
        if not isinstance(body, bytes):
            body = body.encode('utf8')
        self.send_response(code)
        if language:
            self.send_header('X-Voice-Language', language)
        for k, v in (('Content-Type', kind), ('Content-Length', str(len(body))), ('Cache-Control', 'no-cache'),
                     ('X-Content-Type-Options', 'nosniff')):
            self.send_header(k, v)
        self.end_headers()
        self.wfile.write(body)

    def mine(self):                                     # 只应答本机自己的页面
        return self.headers.get('Host') == '127.0.0.1:%d' % PORT

    def do_GET(self):
        if not self.mine():
            return self.reply('no', code=403)
        u = urllib.parse.urlparse(self.path)
        q = urllib.parse.parse_qs(u.query)
        if u.path == '/window-events':
            return lifetime.connection(self)
        if u.path == '/ping':
            return self.reply('ielts')
        if u.path == '/list':
            out = []
            for n in sorted(os.listdir(BOOKS)):
                p = os.path.join(BOOKS, n)
                if os.path.isfile(p) and n[0] not in '~.' and n.lower() != 'desktop.ini':
                    s = os.stat(p)
                    out.append(dict(name=n, size=s.st_size, time=int(s.st_mtime)))
            return self.reply(json.dumps(out, ensure_ascii=False))
        if u.path == '/file':
            p = os.path.join(BOOKS, os.path.basename(q.get('n', [''])[0]))
        elif u.path == '/backup':
            p = os.path.join(DATA, '进度备份.json')
            if not os.path.exists(p):
                return self.reply(b'')
        else:
            p = os.path.normpath(os.path.join(WWW, urllib.parse.unquote(u.path).lstrip('/') or 'index.html'))
            if not p.startswith(WWW + os.sep):
                return self.reply('no', code=403)
        if not os.path.isfile(p):
            return self.reply('没有这个文件', code=404)
        kind = 'text/javascript' if p.endswith('.js') else mimetypes.guess_type(p)[0] or 'application/octet-stream'
        with open(p, 'rb') as f:
            self.reply(f.read(), kind + ('; charset=utf-8' if kind.startswith('text/') else ''))

    def do_POST(self):
        n = int(self.headers.get('Content-Length') or 0)
        if not self.mine() or self.headers.get('X-App') != '1' or n > 60_000_000:
            self.close_connection = True
            return self.reply('no', code=403)
        body = self.rfile.read(n)
        try:
            if self.path.startswith('/wifi/'):
                result = wifi_sync.api(self.path[6:],json.loads(body))
                return self.reply(json.dumps(result,ensure_ascii=False))
            if self.path == '/dictation-audio':
                text = body.decode('utf8').strip()
                if not 0 < len(text) <= 1000:
                    return self.reply('Invalid sentence', code=400)
                audio, actual = english_audio(text, self.headers.get('X-Accent'), True)
                return self.reply(audio, 'audio/wav', language=actual)
            if self.path == '/ocr':
                return self.reply(json.dumps(ocr(body), ensure_ascii=False))
            if self.path == '/backup':
                json.loads(body)
                p = os.path.join(DATA, '进度备份.json')
                with _lock:
                    with open(p + '.tmp', 'wb') as f:
                        f.write(body)
                    if os.path.exists(p):
                        shutil.copyfile(p, os.path.join(DATA, '进度备份_上一份.json'))
                    os.replace(p + '.tmp', p)
                return self.reply('{}')
            self.reply('没有这个功能', code=404)
        except Exception as e:
            self.reply(str(e), 'text/plain; charset=utf-8', 500)


def show():
    for base in (os.environ.get('ProgramFiles(x86)', ''), os.environ.get('ProgramFiles', '')):
        exe = os.path.join(base, 'Microsoft', 'Edge', 'Application', 'msedge.exe')
        if os.path.exists(exe):
            return subprocess.Popen([exe, '--app=' + URL])
    webbrowser.open(URL)


if __name__ == '__main__':
    quiet = '--no-window' in sys.argv
    for d in (BOOKS, DATA):
        os.makedirs(d, exist_ok=True)
    try:
        if urllib.request.urlopen(URL + 'ping', timeout=1).read() == b'ielts':
            show()
            sys.exit()
    except OSError:
        pass
    ctypes.windll.kernel32.SetPriorityClass(ctypes.c_void_p(-1), 0x4000)     # 识别图片时不抢其他程序
    ThreadingHTTPServer.allow_reuse_address = False
    ThreadingHTTPServer.request_queue_size = 128
    try:
        s = ThreadingHTTPServer(('127.0.0.1', PORT), H)
    except OSError:
        sys.exit('端口 %d 被别的程序占用，请关掉它再启动。' % PORT)
    print('harry day 已打开。关闭最后一个页面后自动退出。', flush=True)
    wifi_sync.init(DATA)
    if not quiet:
        show()
    if not quiet or '--auto-exit' in sys.argv:
        threading.Thread(target=lifetime.watch, args=(s,), daemon=True).start()
    s.serve_forever()
    s.server_close()
