from advice305 import matches
from speech import Fixture,MOODS,json_text,sha
from vault import Staging,Fault,need,fingerprint,nowms,ident
import threading,time,secrets,hmac,copy,re,math

COMMON={'runId','epoch','takeId','requestId','step'}
EXTRA={'start':{'episode','candidates'},'step':{'dug','bowlId'},'ng':set(),
       'commit':{'commitId','ownerConfirmed','confirmedDigest','draftDigest'},
       'status':{'commitId'},'revoke':set()}
CAND={'platform','uid','nickname','bowlId','commentQuote','postId'}

class Session:
    def __init__(self,token,mode,resume=None,clock=time.time):
        need(mode in ('fixture',),'PHONE_WRITER_ONLY',403)
        self._init_session(token,clock)
        self._local(mode,resume,clock)
    def _init_session(self,token,clock):
        need(type(token) is str and re.fullmatch('[0-9a-f]{64}',token),'BAD_KEY')
        self.auth=sha(token.encode())
        self.lock=threading.RLock()
        self.revoked=False
        self.clock=clock
        self.deadline=time.monotonic()+600
        self.guardian=dict(awake=True,owner=False,authorized=True,sole=True)
        self._drafts()
    def _local(self,mode,resume,clock):
        self.recovery=bool(resume)
        self.provider=Fixture()
        self.replay=mode=='replay'
        self.source=self.provider.source
        if resume:
            need(not self.replay,'READ_ONLY',403)
            self.db,self.expires=Staging.recover(resume,self.auth)
            self.run,self.epoch=self.db.run,self.db.epoch
        else:
            self.run,self.epoch=secrets.token_hex(16),secrets.randbelow(2**30)+1
            self.expires=nowms()+600000
            self.db=None if self.replay else Staging(self.auth,self.run,self.epoch,self.expires,clock)
        self.approval=lambda take,commit,digest: not self.replay and not self.recovery
    def _drafts(self):
        self.started=time.monotonic()
        self.wall=time.time()
        self.take=None
        self.used=set()
        self.received={}
        self.terminal={}
        self.denials={}
        self.audio={}
        self.job=None
    def hello(self):
        return dict(runId=self.run,epoch=self.epoch,expiresAtMs=self.expires,source=self.source,statusOnly=self.recovery)
    def check(self):
        need(not self.revoked and (getattr(self,'inflight',0) or
             (time.monotonic()<self.deadline and nowms()<self.expires)),'NO_AUTH',401)
        need(abs((time.time()-self.wall)-(time.monotonic()-self.started))<30,'CLOCK',423)
    def authenticate(self,header):
        self.check()
        need(type(header)is str and header.startswith('Bearer ') and
            hmac.compare_digest(self.auth,sha(header[7:].encode())),'NO_AUTH',401)
    def protect(self,t=None):
        self.check()
        g=self.guardian
        need(g['authorized'] and g['sole'],'LOST_WRITER',403)
        need(not g['owner'] and g['awake'],'HOST_PAUSE',423)
        if t is not None:
            need(self.take is t and not t['cancel'].is_set(),'CANCELLED',409)
            need(getattr(self,'inflight',0) or time.monotonic()<t['deadline'],'TAKE_TIMEOUT',410)
    def safe(self,t):
        try:
            self.protect(t)
            if self.db:
                self.db.guard(t['version'])
                self.db.check_tips(t['content'])
        except BaseException as e:
            if isinstance(e,Fault):self.denials[t['id']]=(e.code,e.http)
            if self.take is t:self.drop('NG')
            raise
    def drop(self,state):
        t=self.take
        if t:
            t['cancel'].set()
            self.terminal[t['id']]=dict(state=state,currentStep=t['step'])
            self.take=None
        self.audio.clear()
        self.job=None
    def invalidate(self,**flags):
        # Called only by trusted host. Never accept authority fields from HTTP.
        with self.lock:
            self.guardian.update(flags)
            self.drop('NG')
    def expire(self):
        with self.lock:
            if self.take:
                try:self.safe(self.take)
                except Exception:pass
    def lookup(self,audioId):
        with self.lock:
            self.check()
            need(self.take and audioId in self.audio,'NO_AUDIO',404)
            self.safe(self.take)
            return self.audio[audioId]
    def fields(self,op,p):
        need(op in EXTRA,'BAD_ROUTE',404)
        need(type(p)is dict and COMMON<=p.keys() and p.keys()<=COMMON|EXTRA[op])
        need(ident(p['requestId']) and ident(p['takeId']) and type(p['step']) is int and 0<=p['step']<=5)
        need(type(p['epoch']) is int and p['epoch']==self.epoch and p['runId']==self.run,'WRONG_RUN',403)
        if 'commitId' in p:
            need(ident(p['commitId']) and p['commitId'] not in (p['requestId'],p['takeId'],self.run) and p['step']==5)
        need(p['takeId']!=p['requestId'])
    def base(self,p):
        return dict(ok=True,source=self.source,**{k:p[k] for k in COMMON})
    def start(self,p):
        self.protect()
        tid=p['takeId']
        need(p['step']==0 and not self.take and tid not in self.used,'TAKE_CONFLICT',409)
        ep=p.get('episode',1)
        tips=p.get('candidates',[])
        need(type(ep)is int and 1<=ep<1000000 and type(tips)is list and len(tips)<=32)
        need(not tips or ep>1,'FIRST_NO_TIPS')
        need(not self.replay or ep==1,'REPLAY_ONLY',403)
        verified=self.verified_tips(ep,tips)
        v=self.db.guard() if self.db else None
        self.used.add(tid)
        self.take=dict(id=tid,step=0,cancel=threading.Event(),deadline=time.monotonic()+getattr(self,'take_seconds',120),
            version=v,tips=verified,spicy=None if self.replay or getattr(self,'director',False) else secrets.randbelow(3)+1,
            content=dict(runId=self.run,epoch=self.epoch,takeId=tid,source=self.source,episode=ep,turns=[],results=[]))
        return dict(state='DRAFT',bowls=[dict(bowlId=i) for i in (1,2,3)])
    def verified_tips(self,ep,tips):
        verified=[]
        for x in tips:
            need(type(x)is dict and set(x)==CAND and all(isinstance(x[k],str) and 0<len(x[k])<=180 for k in CAND-{'bowlId'}))
            need(type(x['bowlId'])is int and x['bowlId'] in (1,2,3))
            v=self.db.proofs.match(x,ep)
            if v:verified.append(v)
        verified=[x for x in verified if sum(y['nickname']==x['nickname'] or y['uid']==x['uid'] for y in verified)==1]
        return sorted(verified,key=fingerprint)
    def context(self,t):
        prev=t['content']['results']
        seen=[(item['bowlId'],item['filling']) for item in prev]
        available=[n for n in (1,2,3) if all(n!=v[0] for v in seen)] if len(prev)<2 else []
        if hasattr(self,'director_hints'):
            return dict(seen=seen,available=available,hints=self.director_hints(t,available))
        hints=[]
        for i,x in enumerate(t['tips'],1):
            if x['bowlId'] in available and self.db.proofs.valid(x):
                hints.append(dict(index=i,bowlId=x['bowlId'],nickname=x['nickname'],past=self.db.old(x)))
        return dict(seen=seen,available=available,hints=hints)
    def reveal(self,p,t):
        k=p.get('bowlId')
        need(p.get('dug') is True and type(k)is int and k==t['content']['turns'][-1]['bowlId'],'NEED_DIG_CONFIRM',409)
        results=t['content']['results']
        need(k not in [r['bowlId'] for r in results],'DUPLICATE_BOWL',409)
        if self.replay:
            expected,f=self.provider.picks[len(results)]
            need(expected==k,'REPLAY_CONFLICT',409)
        elif getattr(self,'director',False):
            f=self.rule.reveal(t['content']['episode'],results,k)
        else:f='wasabi' if t['spicy']==k else 'chicken_leg'
        results.append(dict(bowlId=k,filling=f))
        t['step']=p['step']
        ret=dict(state='DRAFT',action='REVEAL',bowlId=k,filling=f)
        if len(results)==2:
            if getattr(self,'director',False):
                ret['remaining']=dict(bowlId=6-sum(x['bowlId'] for x in results),
                    filling='chicken_leg' if any(x['filling']=='wasabi' for x in results) else 'wasabi')
            ret['outcome']=t['content']['outcome']='lose_wasabi' if any(x['filling']=='wasabi' for x in results) else 'win_double_chicken'
        return ret
    def generate(self,p,t,ctx,job):
        # No writer lock around provider latency. The previous object cannot be resumed after NG.
        try:
            decision=copy.deepcopy(ctx)
            if 'pick' in p:
                preferred=[h for h in decision['hints'] if h['index']==p['pick']]
                if preferred and preferred[0].get('direction')=='avoid':
                    # A trusted warning remains optional. Never turn it into the only allowed bowl.
                    decision['preferred']=p['pick']
                else:
                    decision['hints']=preferred
                    if p['pick']:
                        decision['available']=[preferred[0]['bowlId']]
                        decision['selected']=p['pick']
            a=self._invoke(decision,t)
            with self.lock:
                need(self.job is job and self.take is t and not t['cancel'].is_set(),'CANCELLED',409)
                self.safe(t)
                need(ctx==self.context(t),'STALE_HISTORY',409)
                n=a['bowlId']
                need((n is None and not ctx['available']) or (type(n)is int and n in ctx['available']),'CHOICE',409)
                need(a['mood'] in MOODS and type(a['line'])is str and bool(a['line'].strip()),'BAD_TURN',409)
                j=a['advice']
                if 'pick' in p and 'preferred' not in decision:need(j==p['pick'],'UNTRUSTED_TIP',403)
                selected=next((h for h in ctx['hints'] if h['index']==j and matches(h,n)),None)
                need(j==0 or selected,'UNTRUSTED_TIP',403)
                heard=t['tips'][j-1] if selected else None
                audioId=secrets.token_hex(24)
                turn=dict(bowlId=n,mood=a['mood'],line=a['line'],heard=heard,past=selected and selected['past'],
                          audioSHA256=sha(a['wav']),at=self.clock())
                if 'provenance' in a:
                    turn.update(provenance=a['provenance'],timingsMs=a['timingsMs'])
                    if getattr(self,'director',False):
                        turn.update(audioId=audioId,durationMs=a['durationMs'],fps=a['fps'],advice=j)
                t['content']['turns'].append(turn)
                t['step']=p['step']
                self.audio[audioId]=a['wav']
                ret=dict(state='DRAFT',action='CHOOSE' if n else 'FINISH',audioId=audioId,
                    **{k:a[k] for k in ('bowlId','line','mood','durationMs','mouthEnvelope','fps')})
                if 'provenance' in a:
                    ret.update(provenance=a['provenance'],timingsMs=a['timingsMs'])
                if n and j and getattr(self,'director',False):ret['advice']=j
                if not n:
                    t['digest']=fingerprint(t['content'])
                    ret.update(state='READY',draftDigest=t['digest'])
                return ret
        except Exception as err:
            with self.lock:
                if getattr(self.provider,'one_shot',False) and self.take is t:self.drop('NG')
            if isinstance(err,Fault):raise
            raise Fault('GENERATION_FAILED',503) from None
        finally:
            with self.lock:
                if self.job is job:self.job=None
    def _invoke(self,ctx,t):
        return self.provider.generate(ctx,t['cancel'])
    def commit(self,p):
        need(not self.replay and not self.recovery,'PHONE_WRITER_ONLY',403)
        need(p.keys()==COMMON|EXTRA['commit'] and p['step']==5)
        digest=p['draftDigest']
        need(isinstance(digest,str) and re.fullmatch('[a-f0-9]{64}',digest) and p['ownerConfirmed'] is True and
             p['confirmedDigest']==digest,'NEED_CONFIRMATION',403)
        tid,commit=p['takeId'],p['commitId']
        if tid in self.denials:raise Fault(*self.denials[tid])
        done=self.db.receipt(tid)
        if done:
            need(done['commitId']==commit and done['draftDigest']==digest,'COMMIT_CONFLICT',409)
            return done
        t=self.take
        need(t and t['id']==tid and t['step']==5 and t['digest']==digest,'DRAFT_CONFLICT',409)
        self.safe(t)
        def guard():
            self.protect(t)
            need(self.approval(tid,commit,digest),'NEED_CONFIRMATION',403)
        guard()
        self.db.commit(tid,commit,digest,t['content'],t['version'],guard)
        self.drop('COMMITTED')
        return self.db.receipt(tid,commit)
    def status(self,p):
        tid=p['takeId']
        receipt=self.db and self.db.receipt(tid,p.get('commitId'))
        if receipt:return receipt
        need('commitId' not in p,'NO_RECEIPT',404)
        if tid in self.terminal:return self.terminal[tid]
        need(self.take and self.take['id']==tid,'NO_TAKE',404)
        self.safe(self.take)
        step=self.take['step']
        return dict(state='READY' if step==5 else 'DRAFT',currentStep=step)
    def request(self,op,p):
        with self.lock:
            self.check()
            self.fields(op,p)
            b=self.base(p)
            if self.recovery:need(op in ('status','revoke'),'STATUS_ONLY',403)
            need(len(self.received)<4096 or op in ('status','revoke','ng'),'REQUEST_LIMIT',429)
            key=p['requestId']
            tag=fingerprint([op,p])
            need(key not in self.received or (op=='commit' and self.received[key]==tag),'DUPLICATE_REQUEST',409)
            self.received[key]=tag
            if op=='status':return b|self.status(p)
            if op=='revoke':
                if self.take:need(self.take['id']==p['takeId'] and p['step']<=self.take['step'],'WRONG_TAKE',409)
                elif self.used:need(p['takeId'] in self.used,'WRONG_TAKE',409)
                elif self.recovery:need(self.db.receipt(p['takeId']),'WRONG_TAKE',409)
                self.revoked=True
                self.drop('REVOKED')
                if self.db:self.db.revoke()
                return b|dict(state='REVOKED')
            if op=='start':return b|self.start(p)
            if op=='commit':return b|self.commit(p)
            t=self.take
            need(t and t['id']==p['takeId'],'NO_TAKE',409)
            if op=='ng':
                need(p['step']<=t['step'],'STALE_STEP',409)
                self.drop('NG')
                return b|dict(state='NG')
            self.safe(t)
            if getattr(self,'director',False):
                ctx=self.prepare305(p,t)
                if ctx is None:return b|self.reveal(p,t)
            else:
                need(not self.job and p['step']==t['step']+1,'OUT_OF_ORDER',409)
                if p['step'] in (2,4):return b|self.reveal(p,t)
                need(set(p)==COMMON or (getattr(self,'director',False) and set(p)==COMMON|{'pick'}))
                ctx=self.context(t)
                if p.get('pick'):
                    need(any(h['index']==p['pick'] for h in ctx['hints']),'UNTRUSTED_TIP',403)
            self.job=job=object()
        return b|self.generate(p,t,ctx,job)
