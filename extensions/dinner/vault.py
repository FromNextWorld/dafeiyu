"""315 staging store. Only isolated fixtures. No parameter accepts a production path."""
from contextlib import contextmanager,closing
from pathlib import Path
import sqlite3,time,os,json,hmac,secrets,re,threading
import mind
import public_book as pb
from speech import ROOT,sha,json_text

class Fault(Exception):
    def __init__(self,code,http=409):self.code,self.http=code,http
def need(ok,code='INVALID',http=400):
    if not ok:raise Fault(code,http)
def fingerprint(o):return sha(json_text(o).encode())
def ident(x):return type(x) is str and re.fullmatch(r'[A-Za-z0-9_-]{1,96}',x)
def nowms():return int(time.time()*1000)
def sqlite(path):
    return sqlite3.connect(path.as_uri()+'?mode=rw',uri=True,timeout=2,isolation_level=None)
LAB=ROOT/'.local'
class Proofs:
    """Trusted host verifier. Never constructed from submitted candidates."""
    def __init__(self):self.current={}
    def match(self,p,ep):
        a=self.current.get((p['platform'],p['postId']))
        if not a or not all(a.get(x) is True for x in ('public','authorized','verified','original','stable','unique_name')):return
        if not (a['episode']==ep and a['scene']=='bowl' and a['work']=='rice' and a['rev']>0):return
        if any(a[k]!=v for k,v in p.items()):return
        if not (ident(a['uid']) and ident(a['postId']) and ident(a['evidence']) and a['uid']!=a['nickname']
                and re.fullmatch(r'[\u4e00-\u9fff]{2,8}',a['nickname']) and pb.safe_summary(a['nickname'])):return
        if a['platform']=='bilibili':
            if not (re.fullmatch('[1-9][0-9]*',a['uid']) and a['postId'].isdigit() and
                    re.fullmatch(r'https://www\.bilibili\.com/video/BV[A-Za-z0-9]+/?#reply'+a['postId'],a['url'])):return
        elif a['platform']!='sim':return
        if a.get('verifiedBowl')!=p['bowlId']:return
        return dict(**p,episode=ep,rev=a['rev'],evidence=a['evidence'],sourceHash=fingerprint(a))
    def valid(self,x):
        p={k:x[k] for k in ('platform','uid','postId','nickname','commentQuote','bowlId')}
        return self.match(p,x['episode'])==x

class BoundTx:
    """Give original PublicBook.sync the already-open writer transaction."""
    def __init__(self,tx):self.txdata=tx
    @contextmanager
    def tx(self):yield self.txdata

def dbpath(run):
    need(bool(re.fullmatch('[a-f0-9]{32}',run)),'BAD_RUN')
    lab=LAB/run
    path=lab/'mind.sqlite'
    need(path.resolve()==path and not any(os.path.islink(d) or getattr(os.path,'isjunction',lambda _:False)(d)
        for d in (LAB,lab,path)),'UNSAFE_PATH',403)
    return path

class Staging:
    def __init__(self,subject,run,epoch,expires,clock=time.time):
        path=dbpath(run)
        path.parent.mkdir(mode=0o700,parents=True,exist_ok=False)
        need(not path.exists())
        self.path,self.subject,self.run,self.epoch=path,subject,run,epoch
        self.m=mind.Mind(str(path),clock=clock,isolated=True)
        self.proofs=Proofs()
        self.before_commit=lambda:None
        self.lease=secrets.token_hex(24)
        with self.m.tx() as (c,s,t):
            c.execute('CREATE TABLE staging315(run TEXT PRIMARY KEY, epoch INTEGER, subject TEXT, expires INTEGER, revoked INTEGER, lease TEXT)')
            c.execute('INSERT INTO staging315 VALUES(?,?,?,?,0,?)',(run,epoch,subject,expires,self.lease))
            c.execute('CREATE TABLE receipts315(id TEXT PRIMARY KEY, run TEXT, epoch INTEGER, subject TEXT, take TEXT UNIQUE, digest TEXT, content TEXT, committed REAL)')
            c.execute('CREATE TABLE tips315(ref TEXT PRIMARY KEY, link TEXT, fact TEXT)')
    @classmethod
    def recover(cls,run,subject):
        path=dbpath(run)
        need(path.is_file() and path.stat().st_nlink==1,'UNKNOWN_RUN',403)
        with closing(sqlite(path)) as c:
            row=c.execute('SELECT epoch,subject,expires,revoked FROM staging315 WHERE run=?',(run,)).fetchone()
        need(row and hmac.compare_digest(subject,row[1]) and not row[3] and nowms()<row[2],'NO_AUTH',403)
        o=cls.__new__(cls)
        o.path,o.subject,o.run,o.epoch=path,subject,run,row[0]
        o.lease=None
        return o,row[2]
    def receipt(self,take,commit=None):
        with closing(sqlite(self.path)) as c:
            row=c.execute('''SELECT id,digest FROM receipts315 WHERE run=? AND epoch=? AND subject=? AND take=?
              AND EXISTS (SELECT 1 FROM staging315 WHERE run=? AND revoked=0 AND expires>?)''',
              (self.run,self.epoch,self.subject,take,self.run,nowms())).fetchone()
        if row and (commit is None or row[0]==commit):
            return dict(state='COMMITTED',currentStep=5,commitId=row[0],draftDigest=row[1])
    def revoke(self):
        with closing(sqlite(self.path)) as c:
            c.execute("UPDATE staging315 SET revoked=1,lease='' WHERE run=? AND subject=?",(self.run,self.subject))
    def check(self,c,s,t,version=None):
        row=c.execute('SELECT lease FROM staging315 WHERE run=? AND epoch=? AND subject=? AND revoked=0 AND expires>?',
            (self.run,self.epoch,self.subject,nowms())).fetchone()
        need(row and row[0]==self.lease and s['epoch']==self.m.epoch and (version is None or s['version']==version),'LOST_WRITER',403)
        need(not s['pause'] and not s['holder'],'TAKEN_OVER',423)
        need(mind.window(t),'REST',423)
        need(not s['depleted'] and s['energy']>=3*s['cost'],'ENERGY',423)
    def guard(self,version=None):
        with closing(sqlite(self.path)) as c:
            c.row_factory=sqlite3.Row
            s=dict(c.execute('SELECT * FROM state').fetchone())
            t=self.m.clock()
            need(t>=s['high'],'CLOCK',423)
            self.check(c,s,t,version)
            return s['version']
    def old(self,x):
        if not self.proofs.valid(x):return
        with closing(sqlite(self.path)) as c:
            c.row_factory=sqlite3.Row
            stage=(x['platform'],'rice',x['episode'],'bowl')
            def resolve(plat,post):
                row=c.execute('SELECT link,fact FROM tips315 WHERE ref=?',(pb.reference(plat,post),)).fetchone()
                if row and self.proofs.valid(json.loads(row[0])):return json.loads(row[1])
            book=pb.PublicBook(self.m,resolve,lambda:stage,None)
            for ref, in c.execute("SELECT ref FROM public_events WHERE account=? AND status='open' ORDER BY ref",(pb.account(x['platform'],x['uid']),)):
                fact=book.fresh(c,ref,stage)
                if fact and fact['uid']==x['uid'] and fact['nickname']==x['nickname'] and fact['post']!=x['postId']:
                    return fact['reason']
    def public_fact(self,tx,x,event_id):
        c,s,t=tx
        need(self.proofs.valid(x),'WITHDRAWN',409)
        code='一二三'[x['bowlId']-1]+'号'
        fact=dict(platform=x['platform'],post=x['postId'],uid=x['uid'],nickname=x['nickname'],
            work='rice',scene='bowl',episode=x['episode'],rev=x['rev'],progress=0,
            evidence=fingerprint([x,event_id]),event=event_id,kind='challenge',status='open',
            verified=True,public=True,authorized=True,unique_name=True,reason='我听了指路吃'+code+'碗咬到芥末',anchors=[code,'芥末'])
        ref=pb.reference(x['platform'],x['postId'])
        need(not c.execute('SELECT 1 FROM public_events WHERE ref=?',(ref,)).fetchone(),'DUPLICATE_PUBLIC',409)
        b=pb.PublicBook(BoundTx(tx),lambda *_:fact if self.proofs.valid(x) else None,lambda:None,None)
        need(b.sync(x['platform'],x['postId'])=='added','BAD_PUBLIC',409)
        c.execute('INSERT INTO tips315 VALUES(?,?,?)',(ref,json_text(x),json_text(fact)))
    def commit(self,take,commit,digest,content,version,guard):
        need(self.lease and fingerprint(content)==digest,'DIGEST',409)
        with self.m.tx() as (c,s,t):
            self.check(c,s,t,version)
            need(not c.execute('SELECT 1 FROM receipts315 WHERE id=? OR take=?',(commit,take)).fetchone(),'COMMIT_CONFLICT',409)
            self.check_tips(content)
            for n,turn in enumerate(content['turns']):
                event_id='rice_'+fingerprint([self.run,take,n])
                summary=turn['line']
                if n<2:summary+='\n'+json_text(content['results'][n])
                c.execute('''INSERT INTO events(source,origin,fingerprint,person,observed,received,kind,summary,turn_version)
                VALUES(?,?,?,?,?,?,?,?,?)''',('windows',event_id,fingerprint([event_id,turn]),'desktop:riceStage',turn['at'],t,'seen',summary,s['version']))
                if n<2 and turn['heard'] and content['results'][n]['filling']=='wasabi':
                    self.public_fact((c,s,t),turn['heard'],event_id)
                s['version']+=1
                c.execute('INSERT INTO consumption VALUES(?,?,?,?)',(s['version'],t,'reply',s['cost']))
                s['energy']-=s['cost']
            s['depleted']=int(s['energy']<s['cost'])
            s['revision']+=1
            c.execute('INSERT INTO receipts315 VALUES(?,?,?,?,?,?,?,?)',
                (commit,self.run,self.epoch,self.subject,take,digest,json_text(content),t))
            self.before_commit()
            guard()
            self.check_tips(content)
            # Recheck within the transaction, without charging a second budget.
            need(mind.window(self.m.clock()) and c.execute('SELECT 1 FROM staging315 WHERE run=? AND lease=? AND revoked=0 AND expires>?',
                 (self.run,self.lease,nowms())).fetchone(),'LOST_WRITER',403)
    def check_tips(self,content):
        for i,turn in enumerate(content['turns']):
            x=turn['heard']
            if x:
                need(i<2 and x['bowlId']==turn['bowlId'] and self.proofs.valid(x),'WITHDRAWN',409)
                if i<len(content['results']):
                    need(x['bowlId']==content['results'][i]['bowlId'],'INVALID_DIG',409)
                need(turn['past']==self.old(x),'STALE_HISTORY',409)
