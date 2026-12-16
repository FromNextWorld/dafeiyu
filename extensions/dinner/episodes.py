"""Standalone append-only staging journal, never opens a mind database."""
from advice305 import direction,matches
import sqlite3,re,json,time
from contextlib import closing
from vault import need,Fault,nowms,fingerprint
from speech import ROOT,json_text,sha

LAB='FIXTURE_ONLY'
LIVE='DSH_COSYVOICE'

def mobile_note(content):
    from mailbox13 import public_identity,disruptive
    need(content['source']==LIVE and len(content['turns'])==3 and len(content['results'])==2)
    need(all(t['provenance']['simulation'] is False for t in content['turns']))
    return dict(confirmed=True,simulation=False,episode=content['episode'],turns=note_turns(content),outcome=content['outcome'])

def compatible(x,n):
    d=direction(x)
    return d and matches(dict(bowlId=x['bowlId'],direction=d),n)

def note_turns(content):
    from mailbox13 import public_identity,disruptive
    rows=[]
    eaten={f['bowlId'] for f in content['results']}
    need(len(eaten)==2)
    for index,(t,f) in enumerate(zip(content['turns'],content['results'])):
        x=t['heard']
        need(f['bowlId']==t['bowlId'] and bool(t['advice'])==(x is not None))
        heard=None
        if x:
            need(compatible(x,t['bowlId']) and x['withdrawn'] is False and
                 all(x[k] is True for k in ('verified','public','authorized','original','stable')))
            need(not disruptive(x['nickname']) and not disruptive(x['commentQuote']))
            # A changed mind is not successful avoidance or a recommendation to eat it.
            if direction(x)=='choose' or x['bowlId'] not in eaten:
                heard=dict(**public_identity(x),nickname=x['nickname'],bowlId=x['bowlId'],
                           direction=direction(x),commentQuote=x['commentQuote'])
        # Keep the heard author with the selection, and the thought with the bite
        # that actually produced it. Archived receipts keep their original shape.
        reaction=t
        if content.get('flow')=='spoken-before-choice.v3':
            reaction=content['turns'][index+1]
            need(reaction['afterBowl']==f['bowlId'] and reaction['role']=='reaction','BAD_RESULT',409)
        rows.append(dict(**f,thought=reaction['line'],heard=heard,advice=t['advice'] if heard else 0))
    return rows

class Episodes:
    def __init__(self,s):
        self.s=s
        (ROOT/'.local').mkdir(parents=True,exist_ok=True)
        self.path=ROOT/'.local'/('fixture_committed_episodes.sqlite' if s.source==LAB else 'committed_episodes.sqlite')
        self.before_commit=lambda:None
        need(not self.path.is_symlink(),'BAD_STORE',403)

    def subject(self):
        return fingerprint([self.s.source,self.s.run,self.s.auth])
    def connect(self,write=False):
        need(not self.path.is_symlink() and self.path.resolve().parent==ROOT,'BAD_STORE',403)
        c=sqlite3.connect(self.path.as_uri()+('?mode=rwc' if write else '?mode=ro'),uri=True,timeout=4)
        c.execute('pragma trusted_schema=OFF')
        return c

    def recover(self):
        s=self.s
        need(re.fullmatch('[0-9a-f]{32}',s.run) and self.path.exists(),'NO_RECEIPT',404)
        with closing(self.connect()) as c:
            row=c.execute('SELECT epoch,expires FROM episodes WHERE run=? AND subject=? AND source=? AND revoked=0 AND expires>? ORDER BY expires DESC LIMIT 1',
                          (s.run,self.subject(),s.source,nowms())).fetchone()
        need(row,'NO_RECEIPT',404)
        s.epoch,s.expires=row
        s.deadline=time.monotonic()+max(0,min(1800,(s.expires-nowms())/1000))
    def guard(self,version=None):
        self.s.check()
        need(version in (None,self.s.epoch),'WRONG_RUN',403)
        if self.path.exists():
            with closing(self.connect()) as c:
                need(not c.execute('SELECT 1 FROM episodes WHERE run=? AND revoked=1',(self.s.run,)).fetchone(),'NO_AUTH',401)
        return self.s.epoch
    def ledger(self,episode):
        if not self.path.exists():return []
        with closing(self.connect()) as c:
            if not c.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='PublicBook'").fetchone():return []
            return c.execute('''SELECT platform,uid,post,episode,bowl,proof FROM PublicBook
                JOIN episodes ON episodes.id=PublicBook.commit_id WHERE episode<? AND source=?
                ORDER BY episode,committed_ms''',(episode,self.s.source)).fetchall()
    def check_tips(self,content):
        t=self.s.take
        need(t and t['content'] is content,'STALE_MAILBOX',409)
        snap=t['snapshot']
        self.s.inbox.verify(content['episode'],snap)
        for i,row in enumerate(content['turns']):
            j=row['advice']
            if not j:
                need(row['heard'] is None and row['past'] is None,'NO_TIPS',403)
            else:
                need(i<2 and 1<=j<=len(snap) and (row['heard'],row['past'])==snap[j-1] and
                     compatible(row['heard'],row['bowlId']),'UNTRUSTED_TIP',403)
    def receipt(self,tid,commit=None,review=None):
        s=self.s
        s.check()
        if not self.path.exists():return
        with closing(self.connect()) as c:
            row=c.execute('''SELECT id,digest,review_hash,content FROM episodes WHERE run=? AND epoch=? AND subject=?
                AND source=? AND take=? AND revoked=0 AND expires>?''',
                (s.run,s.epoch,self.subject(),s.source,tid,
                 nowms()-max(0,s.effective_expiry()-s.receipt_anchor))).fetchone()
        if not row or (commit is not None and row[0]!=commit):return
        if review is not None:need(row[2]==sha(review.encode()),'REVIEW_CONFLICT',409)
        reply=dict(state='COMMITTED',currentStep=5,commitId=row[0],draftDigest=row[1])
        if s.source==LIVE:
            text=json.loads(row[3])
            need(fingerprint(text)==row[1] and text['takeId']==tid and text['runId']==s.run
                 and text['epoch']==s.epoch and text['source']==LIVE,'DIGEST',409)
            reply['memory']=mobile_note(text)
        return reply
    def revoke(self):
        if not self.path.exists():return
        with closing(self.connect(True)) as c, c:
            c.execute('UPDATE episodes SET revoked=1 WHERE run=? AND epoch=? AND subject=?',
                      (self.s.run,self.s.epoch,self.subject()))
    def commit(self,tid,cid,digest,content,version,guard):
        s=self.s
        self.guard(version)
        guard()
        self.check_tips(content)
        need(s.take and not s.recovery and fingerprint(content)==digest and content['source']==s.source
             and content['runId']==s.run and content['epoch']==s.epoch and content['takeId']==tid,'DIGEST',409)
        rows=content['turns']
        results=content['results']
        need(len(rows)==3 and len(results)==2 and rows[2]['bowlId'] is None and
             len({x['bowlId'] for x in results})==2,'INCOMPLETE',409)
        for i,x in enumerate(rows):
            p=x['provenance']
            need(p['simulation'] is (s.source==LAB) and p['wavSHA256']==x['audioSHA256'] and
                 sha(x['line'].encode())==p['textSHA256'],'SOURCE_MISMATCH',409)
            if i<2:
                expected=s.rule.reveal(content['episode'],results[:i],x['bowlId'])
                need(results[i]==dict(bowlId=x['bowlId'],filling=expected),'BAD_RESULT',409)
        if content.get('flow')=='spoken-before-choice.v3':
            need(rows[0]['role']=='opening' and rows[0]['afterBowl'] is None and
                 all(rows[i+1]['role']=='reaction' and rows[i+1]['afterBowl']==results[i]['bowlId'] and
                     rows[i]['selection']['simulation'] is (s.source==LAB) and 
                     rows[i]['selection']['engine']==rows[i]['provenance']['engine'] and
                     s.take['review']['playback'][i]==rows[i]['playedBeforeChoice'] for i in range(2)),'BAD_RESULT',409)
        review=s.take['review']
        with closing(self.connect(True)) as c,c:
            c.execute('PRAGMA synchronous=FULL')
            c.execute('''CREATE TABLE IF NOT EXISTS episodes(
                 id TEXT PRIMARY KEY,run TEXT NOT NULL,epoch INTEGER NOT NULL,subject TEXT NOT NULL,
                 take TEXT NOT NULL,source TEXT NOT NULL,expires INTEGER NOT NULL,digest TEXT NOT NULL,
                 content TEXT NOT NULL,review_hash TEXT NOT NULL,playback TEXT NOT NULL,
                 committed_ms INTEGER NOT NULL,revoked INTEGER DEFAULT 0,merge_state TEXT DEFAULT 'pending',
                 UNIQUE(run,epoch,take))''')
            c.execute('''CREATE TABLE IF NOT EXISTS PublicBook(
                 commit_id TEXT PRIMARY KEY REFERENCES episodes(id),platform TEXT NOT NULL,
                 uid TEXT NOT NULL,post TEXT NOT NULL,episode INTEGER NOT NULL,bowl INTEGER NOT NULL,
                 proof TEXT NOT NULL)''')
            c.execute('BEGIN IMMEDIATE')
            need(not c.execute('SELECT 1 FROM episodes WHERE id=? OR (run=? AND (take=? OR revoked=1))',
                               (cid,s.run,tid)).fetchone(),'COMMIT_CONFLICT',409)
            c.execute('''INSERT INTO episodes(id,run,epoch,subject,take,source,expires,digest,content,
                review_hash,playback,committed_ms) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)''',
                (cid,s.run,s.epoch,self.subject(),tid,s.source,s.effective_expiry(),digest,json_text(content),
                 sha(review['id'].encode()),json_text(review['playback']),nowms()))
            for row,result in zip(rows,results):
                x=row['heard']
                if x and direction(x)=='choose' and result['filling']=='wasabi':
                    c.execute('INSERT INTO PublicBook VALUES(?,?,?,?,?,?,?)',
                              (cid,x['platform'],x['uid'],x['postId'],content['episode'],x['bowlId'],fingerprint(x)))
            self.before_commit()
            guard()
            self.check_tips(content)
            need(fingerprint(content)==digest,'DIGEST',409)
            expiry=s.effective_expiry()
            c.execute('UPDATE episodes SET expires=? WHERE run=? AND epoch=? AND subject=? AND revoked=0',
                      (expiry,s.run,s.epoch,self.subject()))
        s.receipt_anchor=expiry
