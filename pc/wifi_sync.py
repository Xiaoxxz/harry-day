"""Private-network relay. Only the local browser can enable pairing or supply a reply."""
import datetime, hashlib, hmac, ipaddress, json, os, queue, secrets, socket, ssl, subprocess, threading, time
from pathlib import Path
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

PORT = 18779 if os.getenv('IELTS_TEST') else 18778
LIMIT = 16_000_000
lock = threading.RLock()
pending = queue.Queue(1)
server = current = None
peer = invitation = ''
expires = 0
folder = None
def local(ip):
    a=ipaddress.ip_address(ip)
    return a.is_private and not (a.is_loopback or a.is_link_local or a.is_reserved or a.is_unspecified)

def addresses():
    if os.getenv('IELTS_TEST'): return {'127.0.0.1':'Test'}
    import psutil
    stats=psutil.net_if_stats()
    items=sorted(psutil.net_if_addrs().items(),key=lambda x: not x[0].lower().startswith(('wi-fi','wlan','无线')))
    return {v.address:name for name,values in items if stats.get(name) and stats[name].isup
            for v in values if v.family==socket.AF_INET and local(v.address)}

def persist(name,data):
    temp = folder / (name+'.tmp')
    temp.write_bytes(data)
    temp.replace(folder/name)

def context():
    from cryptography import x509
    from cryptography.hazmat.primitives import hashes, serialization as ser
    from cryptography.hazmat.primitives.asymmetric import ec
    pem = folder/'tls.pem'
    if not pem.exists():
        key = ec.generate_private_key(ec.SECP256R1())
        name = x509.Name([x509.NameAttribute(x509.NameOID.COMMON_NAME,'harry day')])
        now = datetime.datetime.now(datetime.timezone.utc)
        cert = (x509.CertificateBuilder().subject_name(name).issuer_name(name).public_key(key.public_key())
                .serial_number(x509.random_serial_number()).not_valid_before(now-datetime.timedelta(days=1))
                .not_valid_after(now+datetime.timedelta(days=3650)).sign(key,hashes.SHA256()))
        persist('tls.pem',cert.public_bytes(ser.Encoding.PEM)+key.private_bytes(ser.Encoding.PEM,ser.PrivateFormat.PKCS8,ser.NoEncryption()))
    ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    ctx.minimum_version = ssl.TLSVersion.TLSv1_2
    ctx.load_cert_chain(str(pem))
    return ctx, x509.load_pem_x509_certificate(pem.read_bytes()).fingerprint(hashes.SHA256()).hex()

class LAN(ThreadingHTTPServer):
    request_queue_size = 8
    def verify_request(self,request,addr):
        return local(addr[0]) or (os.getenv('IELTS_TEST') and addr[0]=='127.0.0.1')
    def process_request_thread(self,request,addr):
        request.settimeout(12)
        try:
            with self.ctx.wrap_socket(request,server_side=True) as conn:
                self.finish_request(conn,addr)
        except (OSError,ValueError):
            request.close()

class Phone(BaseHTTPRequestHandler):
    def log_message(self,*args): pass
    def send(self,status,data=b'{}'):
        self.send_response(status)
        self.send_header('Content-Length',str(len(data)))
        self.send_header('Content-Type','application/json')
        self.end_headers()
        self.wfile.write(data)
    def do_POST(self):
        global invitation,peer,current
        auth=self.headers.get('Authorization','')
        if not auth.isascii(): return self.send(403)
        with lock:
            if self.path=='/pair' and current: return self.send(409)
            if self.path=='/pair' and invitation and time.monotonic()<expires and hmac.compare_digest(auth,'Bearer '+invitation):
                value=secrets.token_hex(32)
                persist('phone',value.encode())
                invitation=''
                peer=value
                return self.send(200,json.dumps({'key':value}).encode())
            if self.path!='/exchange' or not peer or not hmac.compare_digest(auth,'Bearer '+peer):
                return self.send(403)
            owner=peer
        n=int(self.headers.get('Content-Length','0'))
        if not 0<n<=LIMIT: return self.send(413)
        body=self.rfile.read(n)
        if len(body)!=n: return self.send(400)
        item=(secrets.token_hex(12),body,queue.Queue(1))
        with lock:
            if owner!=peer or current or not pending.empty(): return self.send(409)
            current=item
            pending.put_nowait(item)
        try:
            data=item[2].get(timeout=15)
            return self.send(200,data) if data and owner==peer else self.send(503)
        except queue.Empty:
            self.send(503)
        finally:
            with lock:
                if current is item:
                    current=None
                    if not pending.empty(): pending.get_nowait()

def start():
    global server
    if server: return
    folder.mkdir(parents=True,exist_ok=True)
    ctx,pin=context()
    srv=LAN(('127.0.0.1' if os.getenv('IELTS_TEST') else '0.0.0.0',PORT),Phone)
    srv.ctx,srv.pin=ctx,pin
    server=srv
    threading.Thread(target=srv.serve_forever,daemon=True).start()

def init(data):
    global folder,peer
    folder=Path(data)/'wifi-private'
    if (folder/'phone').exists() and (folder/'phone').stat().st_size:
        peer=(folder/'phone').read_text('ascii')
        try: start()
        except Exception: pass

def stop():
    global server,peer,invitation
    peer=invitation=''
    if current and current[2].empty(): current[2].put_nowait(None)
    if folder.exists(): persist('phone',b'')
    if server:
        server.shutdown()
        server.server_close()
        server=None

def api(action,body):
    global expires,invitation
    if action=='poll':
        if not server: return {}
        try: item=pending.get(timeout=18)
        except queue.Empty: return {}
        with lock:
            if current is item and peer: return {'id':item[0],'data':json.loads(item[1])}
        return {}
    with lock:
        if action=='finish':
            if peer and current and current[0]==body['id'] and current[2].empty():
                current[2].put_nowait(json.dumps(body['data'],ensure_ascii=False).encode())
                return {'ok':True}
            return {'ok':False}
        if action=='off': stop()
        if action=='pair':
            labels=addresses()
            ips=list(labels)
            if not ips: raise ValueError('没有可用的局域网地址')
            start()
            ip=body.get('ip') or ips[0]
            if ip not in ips: raise ValueError('请重新选择地址')
            invitation=secrets.token_hex(16)
            expires=time.monotonic()+300
            code='harrydaycommunity://pair/'+ip+'/'+server.pin+'/'+invitation
            try:
                qr=subprocess.run(['node',str(Path(__file__).with_name('qr.js'))],input=code,
                     text=True,capture_output=True,timeout=5,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
                matrix=json.loads(qr.stdout)
            except Exception: matrix=[]
            return {'ips':ips,'labels':labels,'code':code,'qr':matrix,'on':True}
        if peer and not server: start()
        return {'on':bool(server),'paired':bool(peer)}

