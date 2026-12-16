"""One private run-scoped provider channel. Only 317 can supply the production capabilities."""
import json,secrets,time,threading,queue,subprocess
from contextlib import contextmanager
from speech import ApprovedSpeech,json_text
from takes import Session
from vault import Fault,need,nowms,Staging,fingerprint
import mind

class Channel:
    def __init__(self,source,scope,opener):
        self.source,self.scope,self.open=source,scope,opener
        self.pipe=None
        self.serial=threading.Lock()
        self.audit=[]
        self.stage=None

    def _start(self,guard):
        guard()
        if self.pipe:return
        child=self.open(self.scope)
        self.pipe=child
        self.responses=responses=queue.Queue()
        def receive():
            try:
                while True:
                    raw=child.stdout.readline(12*1024*1024)
                    if not raw or not raw.endswith(b'\n'):break
                    responses.put(json.loads(raw.decode('utf8')))
            except Exception:pass
            finally:responses.put(None)
        threading.Thread(target=receive,daemon=True).start()
        hello=self._read(guard,15)
        need(hello==dict(ready=1,scope=self.scope,source=self.source),'BAD_BRIDGE',403)

    def _read(self,guard,seconds):
        end=time.monotonic()+seconds
        while True:
            guard()
            if time.monotonic()>=end:raise Fault('PROVIDER_TIMEOUT',504)
            try:r=self.responses.get(timeout=.07)
            except queue.Empty:continue
            guard()
            need(type(r) is dict,'BRIDGE_CLOSED',503)
            return r

    def _send(self,op,rid,value):
        self.pipe.stdin.write((json_text(dict(op=op,id=rid,value=value,scope=self.scope))+'\n').encode())
        self.pipe.stdin.flush()

    def _dispose(self):
        child,self.pipe=self.pipe,None
        if child:
            try:child.stdin.close()
            except OSError:pass
            try:child.wait(timeout=1.2)
            except subprocess.TimeoutExpired:child.kill();child.wait(timeout=2)
            child.stdout.close()

    def close(self):
        with self.serial:self._dispose()

    def warm(self,guard):
        with self.serial:
            try:self._start(guard)
            except Exception:self._dispose();raise

    @contextmanager
    def turn(self,cancel,check):
        def guard():
            need(not cancel.is_set(),'CANCELLED',409)
            check()
        def call(op,value):
            guard()
            rid=secrets.token_hex(16)
            self.stage=op
            try:
                self._send(op,rid,value)
                r=self._read(guard,32 if op=='model' else 88)
            except Exception:
                try:self._send('abort',rid,None)
                except OSError:pass
                raise
            finally:self.stage=None
            need(r.get('id')==rid,'WRONG_RESPONSE',503)
            if self.source=='FIXTURE_ONLY':self.audit.append({**r['audit'],'phase':op,'error':r.get('error')})
            else:need('audit' not in r,'BAD_BRIDGE',403)
            if 'error' in r:
                code=r['error']
                if code in ('MODEL_TIMEOUT','VOICE_TIMEOUT'):raise Fault(code,504)
                if code in ('MODEL_TOOL','MODEL_UNAVAILABLE','VOICE_LOCK','VOICE_UNAVAILABLE','PCM_FAILED','MOUTH_INVALID'):
                    raise Fault(code,503)
                raise Fault('GENERATION_FAILED',503)
            return r['result']
        with self.serial:
            try:
                self._start(guard)
                yield call
            except Exception:
                self._dispose()
                raise

class Composed(Session):
    def connect(self,opener,source):
        self.source=source
        self.scope=fingerprint([self.run,self.epoch,self.auth,secrets.token_hex(16)])
        self.bridge=Channel(source,self.scope,opener)
        self.provider=ApprovedSpeech(self.bridge)
        self.approval=self.confirm

    def _invoke(self,ctx,t):
        def check():
            with self.lock:self.safe(t)
        return self.provider.generate(ctx,t['cancel'],check)

    def publishable(self,obj):
        with self.lock:
            t=self.take
            if not t or t['id']!=obj['takeId'] or obj['audioId'] not in self.audio:return False
            try:self.safe(t)
            except Exception:return False
            return True

    def warm(self):
        def check():
            with self.lock:
                self.protect()
                self.db.guard()
        self.bridge.warm(check)

    def confirm(self,tid,commit,digest):
        turns=self.take['content']['turns']
        return (len(turns)==3 and all(self.presented(tid,i*2+1,x['provenance']['textSHA256'],x['audioSHA256']) is True
                for i,x in enumerate(turns)) and self.owner_accepts(tid,commit,digest) is True)

    def close(self):
        with self.lock:
            self.revoked=True
            self.drop('NG')
        self.bridge.close()

class Hosted(Composed):
    """The trusted parent owns the live clock, writer, presentation and consent. No local database."""
    def __init__(self,host,token):
        self._init_session(token,time.time)
        need(host is not None and all(callable(getattr(host,k,None)) for k in
             ('claim317','authorized','open_pipe','presented','owner_accepts','subscribe')),
             'TRUSTED_HOST_REQUIRED',403)
        self.host=host
        self.run=secrets.token_hex(16)
        self.recovery=self.replay=False
        self.epoch=getattr(host,'epoch',None)
        need(type(self.epoch)is int and self.epoch>0,'PHONE_WRITER_ONLY',403)
        self.binding=(self.run,self.epoch,self.auth)
        need(host.authorized(self.binding,'315_DSH_COSYVOICE') is True,'INDEPENDENT_GRANT_REQUIRED',403)
        self.db=host.claim317(self.run,self.auth)
        need(self.db is not None and not isinstance(self.db,Staging) and
             getattr(self.db,'kind',None)=='317_PHONE_ONLY' and self.db.subject==self.auth and
             self.db.run==self.run and self.db.epoch==self.epoch and
             all(callable(getattr(self.db,k,None)) for k in ('guard','check_tips','commit','receipt','old','revoke')),
             'PHONE_WRITER_ONLY',403)
        self.expires=min(nowms()+600000,self.db.expires)
        self.protect()
        self.db.guard()
        self.connect(lambda scope:host.open_pipe(self.binding,scope),'DSH_COSYVOICE')
        self.presented=lambda *args:host.presented(self.binding,*args)
        self.owner_accepts=lambda *args:host.owner_accepts(self.binding,*args)
        need(host.subscribe(self.binding,self.invalidate) is True,'NO_WATCH',403)
        self.protect()

    def check(self):
        super().check()
        need(self.host.authorized(self.binding,'315_DSH_COSYVOICE') is True and
             self.db.epoch==self.epoch and self.db.run==self.run and self.db.subject==self.auth,
             'INDEPENDENT_GRANT_REQUIRED',403)

    def protect(self,t=None):
        super().protect(t)
        need(mind.window(time.time()),'REST',423)
