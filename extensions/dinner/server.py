"""Loopback only. Never logs request details, request bodies or arbitrary exceptions."""
import argparse,sys,time,json,threading,re,os,signal
from http.server import ThreadingHTTPServer,BaseHTTPRequestHandler
from takes import Session,EXTRA
from vault import Fault,need,nowms

def strict_json(buf):
    def pairs(items):
        obj=dict(items)
        need(len(obj)==len(items),'DUPLICATE_FIELD')
        return obj
    return json.loads(buf.decode('utf8'),object_pairs_hook=pairs,parse_constant=lambda _:(_ for _ in ()).throw(Fault('INVALID',400)))

class HTTP(ThreadingHTTPServer):
    allow_reuse_address=False
    daemon_threads=True
    def __init__(self,session):
        self.session=session
        super().__init__(('127.0.0.1',0),Handler)
    def handle_error(self,*args):pass
    def get_request(self):
        c,addr=super().get_request()
        c.settimeout(4)
        return c,addr
    def service_actions(self):self.session.expire()
    def server_close(self):
        try:
            if hasattr(self.session,'close'):self.session.close()
        finally:super().server_close()

class Handler(BaseHTTPRequestHandler):
    server_version='315'
    sys_version=''
    def log_message(self,*args):pass
    def send_error(self,code,*args):self.send(code,dict(ok=False,code='BAD_HTTP'))
    def send(self,status,payload):
        self.close_connection=True
        iswav=isinstance(payload,bytes)
        data=payload if iswav else json.dumps(payload,ensure_ascii=False,allow_nan=False).encode('utf8')
        self.send_response(status)
        self.send_header('Content-Type','audio/wav' if iswav else 'application/json; charset=utf-8')
        self.send_header('Cache-Control','no-store')
        self.send_header('Connection','close')
        self.send_header('X-Content-Type-Options','nosniff')
        self.send_header('Content-Length',str(len(data)))
        if status==200 and hasattr(self.server.session,'effective_expiry'):
            self.send_header('X-Expires-At-Ms',str(self.server.session.effective_expiry()))
        self.end_headers()
        if iswav:
            audio_id=self.path.split('/')[-1]
            for i in range(0,len(data),65536):
                try:
                    s=self.server.session
                    with s.lock:
                        s.check()
                        if s.audio.get(audio_id) is not data or not s.take:return
                        s.safe(s.take)
                except Fault:return
                self.wfile.write(data[i:i+65536])
            if hasattr(s,'wav_sent'):s.wav_sent(audio_id,data)
        else:self.wfile.write(data)
    def begin_io(self,s):
        if hasattr(s,'begin_io'):
            s.begin_io()
            self.paused=s
    def dispatch(self):
        s=self.server.session
        need(self.client_address[0]=='127.0.0.1' and self.headers.get_all('Host')==['127.0.0.1:'+str(self.server.server_port)]
            and not any(k in self.headers for k in ('Origin','Transfer-Encoding','Proxy-Authorization','X-Forwarded-For','Forwarded')),'LOCAL_ONLY',403)
        need(len(self.headers.get_all('Authorization',[]))==1,'NO_AUTH',401)
        s.authenticate(self.headers.get('Authorization'))
        if self.path.split('?')[0] in ('/api/rice-challenge/public/status','/api/rice-challenge/public/vote','/rice-vote','/take/votes','/take/public/status'):
            raise Fault('FORBIDDEN_XIXI_PEEK',403)
        if self.command=='GET':
            match=re.fullmatch(r'/take/mailbox(?:\?episode=([1-9][0-9]{0,5}))?',self.path)
            if match and hasattr(s,'mailbox'):
                self.begin_io(s)
                return s.mailbox(int(match[1]) if match[1] else None)
            need(re.fullmatch(r'/take/audio/[0-9a-f]{48}',self.path),'UNKNOWN_ROUTE',404)
            self.begin_io(s)
            return s.lookup(self.path.split('/')[-1])
        need(self.path in ['/take/'+op for op in EXTRA],'UNKNOWN_ROUTE',404)
        need(self.headers.get_content_type()=='application/json' and len(self.headers.get_all('Content-Length',[]))==1,'JSON_ONLY',415)
        n=int(self.headers['Content-Length'])
        need(0<n<=65536,'TOO_LARGE',413)
        raw=self.rfile.read(n)
        need(len(raw)==n)
        p=strict_json(raw)
        s.fields(self.path[6:],p)
        self.begin_io(s)
        return s.request(self.path[6:],p)
    def handle_api(self):
        try:
            obj=self.dispatch()
            if isinstance(obj,dict) and 'provenance' in obj:
                need(self.server.session.publishable(obj),'CANCELLED',409)
            self.accepted=True
            self.send(200,obj)
        except Fault as e:
            res=dict(ok=False,code=e.code)
            if hasattr(e,'phase'):res.update(phase=e.phase,reason=getattr(e,'reason',e.code),elapsedMs=e.elapsed)
            self.send(e.http,res)
        except (ValueError,TypeError,UnicodeError,RecursionError):self.send(400,dict(ok=False,code='INVALID'))
        except (ConnectionError,TimeoutError):pass
        except Exception:self.send(503,dict(ok=False,code='UNAVAILABLE'))
        finally:
            if hasattr(self,'paused'):self.paused.end_io(getattr(self,'accepted',False))
    do_POST=do_GET=handle_api

def mount_trusted(host,token):
    """In-process 317 service only. There is no live CLI or HTTP selector."""
    from hosted import Hosted
    return HTTP(Hosted(host,token))

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--mode',choices=['fixture'],required=True)
    parser.add_argument('--resume')
    args=parser.parse_args()
    token=sys.stdin.buffer.readline(68).rstrip(b'\r\n').decode('ascii')
    session=Session(token,args.mode,args.resume)
    del token
    with HTTP(session) as http:
        def close_on_eof():
            while sys.stdin.buffer.read(1):pass
            with session.lock:session.drop('NG')
            http.shutdown()
        def timeout():
            while nowms()<session.expires and time.monotonic()<session.deadline:time.sleep(.25)
            http.shutdown()
        print(json.dumps(dict(port=http.server_port,**session.hello())),flush=True)
        for target in (close_on_eof,timeout):threading.Thread(target=target,daemon=True).start()
        http.serve_forever(.2)
if __name__=='__main__':
    try:main()
    except Exception:
        print('315_START_REFUSED',file=sys.stderr)
        sys.exit(2)
