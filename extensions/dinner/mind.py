"""Single writer semantics even with simultaneous HTTP clients and a slow observer."""
import hashlib
import json
import re
import secrets
import sqlite3
import time
from dataclasses import dataclass
from contextlib import contextmanager

DAY = 86400
OFFSET = 8 * 3600
SOURCES = {"android": ("phone", "看屏中"), "windows": ("desktop", "看屏中"),
           "anonymous": ("temporary", "鱼塘见客中"),
           "guestbook": ("pond", "鱼塘见客中"), "suggestions": ("pond", "鱼塘见客中")}
KINDS = {"seen": 0, "exchange": 1, "help": 2, "friction": -2}
ID = re.compile(r"[A-Za-z0-9_-]{1,96}")
SCHEMA = """
CREATE TABLE IF NOT EXISTS state(
 id INTEGER PRIMARY KEY CHECK(id=1), version INTEGER, epoch TEXT, high REAL,
 pause TEXT, holder TEXT, lease TEXT, expiry REAL, person TEXT, scene TEXT,
 quota_day INTEGER, spent REAL, block REAL, paid_until REAL, revision INTEGER,
 energy INTEGER, depleted INTEGER, credit REAL, capacity INTEGER, cost INTEGER, recovery INTEGER, threshold INTEGER,
 eligible_after REAL);
CREATE TABLE IF NOT EXISTS permits(
 token TEXT PRIMARY KEY, holder TEXT, version INTEGER, line TEXT, engine TEXT, idea INTEGER, public_key TEXT);
CREATE TABLE IF NOT EXISTS consumption(
 version INTEGER PRIMARY KEY, at REAL, kind TEXT, units INTEGER);
CREATE TABLE IF NOT EXISTS public_events(
 ref TEXT PRIMARY KEY, account TEXT, rev INTEGER, status TEXT, payload TEXT, source_hash TEXT);
CREATE TABLE IF NOT EXISTS public_forget(account TEXT PRIMARY KEY);
CREATE TABLE IF NOT EXISTS public_attempts(
 job TEXT PRIMARY KEY, ref TEXT, status TEXT);
CREATE TABLE IF NOT EXISTS refusals(
 id INTEGER PRIMARY KEY, at REAL, lane TEXT, reason TEXT);
CREATE TABLE IF NOT EXISTS grants(
 hash TEXT PRIMARY KEY, source TEXT, person TEXT, active INTEGER);
CREATE TABLE IF NOT EXISTS events(
 id INTEGER PRIMARY KEY, source TEXT, origin TEXT, fingerprint TEXT UNIQUE, person TEXT, observed REAL,
 received REAL, kind TEXT, summary TEXT, status TEXT DEFAULT 'active', rev INTEGER DEFAULT 1,
 reflected INTEGER DEFAULT 0, turn_version INTEGER, UNIQUE(source,origin));
CREATE TABLE IF NOT EXISTS turns(
 event INTEGER PRIMARY KEY, ticket TEXT UNIQUE, version INTEGER, status TEXT);
CREATE TABLE IF NOT EXISTS days(
 day INTEGER PRIMARY KEY, status TEXT, attempt TEXT, retry REAL, provider TEXT);
CREATE TABLE IF NOT EXISTS ideas(
 id INTEGER PRIMARY KEY, day INTEGER, person TEXT, source TEXT, evidence TEXT,
 thought TEXT, mood TEXT, motive TEXT, status TEXT, anchor TEXT, fact_rev INTEGER,
 provider TEXT, intent TEXT, classification TEXT DEFAULT 'hypothesis');
CREATE TABLE IF NOT EXISTS focus(
 id INTEGER PRIMARY KEY CHECK(id=1), holder TEXT, sid TEXT, since REAL, deadline REAL,
 version INTEGER, idea INTEGER);
CREATE TABLE IF NOT EXISTS arrivals(fingerprint TEXT PRIMARY KEY);
CREATE UNIQUE INDEX IF NOT EXISTS one_opening ON ideas(day) WHERE status='used';
CREATE INDEX IF NOT EXISTS by_person ON events(person,status,observed);
"""

class Refused(Exception):
    pass

class Discarded(Refused):
    """Client denial after trusted cleanup of an invalid pending delivery."""

def check(ok, reason="denied"):
    if not ok:
        raise Refused(reason)

def digest(x):
    return hashlib.sha256(x.encode()).hexdigest()

def key():
    return secrets.token_hex(24)

def day(now):
    return int((now + OFFSET) // DAY)

def window(now):
    start = day(now)*DAY - OFFSET
    for a,b in [(7*3600,13*3600),(13*3600+900,23*3600)]:
        if start+a <= now < start+b:
            return start+b
    return 0

def text(x):
    check(type(x) is str and 1 <= len(x.strip()) <= 180 and x.isprintable()
          and not re.search(r"data:|https?://|[A-Za-z0-9+/=]{45,}|1[3-9]\d{9}|@|密码|密钥|身份证",x,re.I)
          and not any(0xd800<=ord(c)<=0xdfff for c in x))
    return x.strip()

def ident(x):
    check(type(x) is str and ID.fullmatch(x))
    return x

def fields(p,*names):
    check(type(p) is dict and set(p)==set(names))

@dataclass(frozen=True)
class Energy:
    capacity:int=12
    cost:int=1
    recovery:int=180
    threshold:int=3
    def __post_init__(self):
        check(all(type(x) is int for x in vars(self).values()) and
              1<=self.cost<=self.threshold<=self.capacity<=10000 and 1<=self.recovery<=86400)

def natural_rest(t):
    # Cumulative scheduled seconds through t in Beijing time, including missed intervals.
    hours=(t+OFFSET)%DAY
    return (day(t)*29700+min(hours,25200)+max(0,min(hours-46800,900))
            +max(0,hours-82800))

def awake(s,t):
    return bool(window(t) and not s["pause"] and not s["depleted"] and s["energy"]>=s["cost"])

def mode(s,now):
    if not window(now) or s["pause"] == "rest" or s["depleted"]:
        return "睡觉休息"
    return SOURCES[s["scene"]][1] if s["holder"] else "闲置走神"

def bump(c,s,keep_idea=False):
    s["version"] += 1
    if not keep_idea:
        c.execute("""UPDATE ideas SET status='expired' WHERE status='ready' AND day IN
                     (SELECT day FROM ideas WHERE id IN (SELECT idea FROM focus WHERE idea IS NOT NULL))""")
    c.execute("DELETE FROM focus")
    c.execute("DELETE FROM permits")
    c.execute("UPDATE public_attempts SET status='void' WHERE status='generating' OR status='armed'")
    c.execute("UPDATE turns SET status='void',ticket=NULL WHERE status='pending'")

def release(c,s):
    bump(c,s)
    s.update(holder="",lease="",expiry=0,person="",scene="")

def relation(c,person,omit=0):
    r = c.execute("""SELECT coalesce(sum(CASE kind WHEN 'friction' THEN -2
       WHEN 'help' THEN 2 WHEN 'exchange' THEN 1 ELSE 0 END),0) points,
       count(*) n FROM events WHERE person=? AND status='active' AND id<>?""",(person,omit)).fetchone()
    x=r["points"]
    return dict(points=x,count=r["n"],tone="留点距离" if x<0 else "熟络" if x>=2 else "认识" if r["n"] else "初见")

class Mind:
    def __init__(self,path,clock=time.time,model=None,*,isolated=False,energy=None):
        self.energy=energy or Energy()
        self.isolated=isolated
        self.path,self.clock,self.model,self.epoch=path,clock,model,key()
        with self.tx(boot=True) as (c,s,now):
            release(c,s)
            s["epoch"]=self.epoch
            c.execute("UPDATE days SET status='interrupted',retry=0 WHERE status='running'")

    @contextmanager
    def tx(self,boot=False):
        c=sqlite3.connect(self.path,timeout=6,isolation_level=None)
        c.row_factory=sqlite3.Row
        try:
            c.execute("PRAGMA secure_delete=ON")
            if boot:
                c.executescript(SCHEMA)
            c.execute("BEGIN IMMEDIATE")
            if boot:
                e=self.energy
                c.execute("""INSERT OR IGNORE INTO state VALUES
                    (1,0,'',0,'','','',0,'','',0,0,0,0,0,?,0,0,?,?,?,?,0)""",
                    (e.capacity,e.capacity,e.cost,e.recovery,e.threshold))
            now=self.clock()
            s=dict(c.execute("SELECT * FROM state").fetchone())
            check(boot or s["epoch"]==self.epoch)
            check(now>=s["high"],"clock")
            old=s["high"]
            before=awake(s,old)
            elapsed=now-old if s["depleted"] or s["pause"]=="rest" else natural_rest(now)-natural_rest(old)
            if s["energy"]<s["capacity"] and elapsed>0:
                units,s["credit"]=divmod(s["credit"]+elapsed,s["recovery"])
                s["energy"]=min(s["capacity"],s["energy"]+int(units))
                if s["energy"]==s["capacity"]:
                    s["credit"]=0
                if s["energy"]>=s["threshold"]:
                    s["depleted"]=0
            s["high"]=now
            if boot or (not before and awake(s,now)):
                s["eligible_after"]=now
            if s["holder"] and (now>=s["expiry"] or not awake(s,now)):
                release(c,s)
            elif before!=awake(s,now) or bool(window(old))!=bool(window(now)) or day(old)!=day(now):
                bump(c,s)
            c.execute("DELETE FROM focus WHERE deadline<=?",(now,))
            if day(now)>s["quota_day"]:
                s.update(quota_day=day(now),spent=0,block=0)
            # Even refused requests must persist clock/expiry transitions.
            prior=s.copy()
            c.execute("SAVEPOINT request")
            error=None
            try:
                yield c,s,now
            except Discarded as exc:
                error=exc
            except Refused as exc:
                c.execute("ROLLBACK TO request")
                s,error=prior,exc
            c.execute("UPDATE state SET "+",".join(k+"=:"+k for k in s)+" WHERE id=1",s)
            c.commit()
            if error:
                raise error
        finally:
            c.close()

    def call(self,token,action,p,admin=False):
        with self.tx() as (c,s,t):
            if admin:
                return self.manage(c,s,t,action,p)
            h=digest(token)
            g=c.execute("SELECT * FROM grants WHERE hash=? AND active=1",(h,)).fetchone()
            check(g)
            src,who=g["source"],g["person"]
            def snapshot():
                return dict(version=s["version"],state=mode(s,t),mine=s["holder"]==h,
                            available=bool(awake(s,t) and not s["holder"]))
            if action=="state":
                fields(p)
                return snapshot()
            check(awake(s,t))
            if action=="present":
                return {**self.present(c,s,t,h,p),**snapshot()}
            if action not in ("leave","release"):
                check(not c.execute("SELECT 1 FROM permits").fetchone())
            if action in ("presence","poll","leave"):
                check(self.isolated and src!="anonymous")
                return self.attention(c,s,t,h,who,src,action,p)
            if action=="acquire":
                fields(p,"version")
                check(type(p["version"]) is int and p["version"]==s["version"]
                      and not s["holder"] and window(t) and not s["pause"],"unavailable")
                s.update(holder=h,lease=key(),person=who,scene=src)
                bump(c,s)
            else:
                check(s["holder"]==h and p.get("lease")==s["lease"]
                      and type(p.get("version")) is int and p["version"]==s["version"],"unavailable")
                p={k:v for k,v in p.items() if k not in ("lease","version")}
                if action=="release":
                    fields(p)
                    release(c,s)
                    return snapshot()
                if action=="hello":
                    fields(p)
                    check(src=="anonymous")
                    return self.arm(c,s,t,"嗨，我是希希，想聊什么呀？","local-policy")
                if action=="observe":
                    check(src!="anonymous")
                    fields(p,"origin","observed","kind","summary","visible","authorized")
                    check(p["visible"] is True and p["authorized"] is True)
                    origin=ident(p["origin"])
                    prefix={"guestbook":"gb_","suggestions":"sg_"}.get(src,"")
                    check(origin.startswith(prefix))
                    check(type(p["observed"]) in (int,float) and max(s["eligible_after"],t-90)<=p["observed"]<=t)
                    check(type(p["kind"]) is str and p["kind"] in KINDS)
                    summary=text(p["summary"])
                    row=c.execute("""INSERT OR IGNORE INTO events
                      (source,origin,fingerprint,person,observed,received,kind,summary,turn_version)
                      VALUES(?,?,?,?,?,?,?,?,?)""",
                      (src,origin,digest(src+":"+origin),who,p["observed"],t,p["kind"],summary,s["version"]+1))
                    check(row.rowcount==1,"unavailable")
                    s["revision"]+=1
                    bump(c,s)
                    return {**snapshot(),"event":row.lastrowid}
                if action=="begin":
                    fields(p,"event")
                    check(type(p["event"]) is int and c.execute("""SELECT 1 FROM events
                       WHERE id=? AND person=? AND source=? AND status='active' AND received>=?
                       AND turn_version=?""", (p["event"],who,src,t-90,s["version"])).fetchone(),"unavailable")
                    check(not c.execute("SELECT 1 FROM turns WHERE status='pending'").fetchone(),"unavailable")
                    ticket=key()
                    check(c.execute("INSERT OR IGNORE INTO turns VALUES(?,?,?,'pending')",
                                    (p["event"],ticket,s["version"])).rowcount,"unavailable")
                    return {"ticket":ticket}
                if action=="commit":
                    fields(p,"ticket")
                    ticket=ident(p["ticket"])
                    row=c.execute("""SELECT e.* FROM turns r JOIN events e ON e.id=r.event
                       WHERE ticket=? AND version=? AND r.status='pending' AND e.status='active'
                       AND person=? AND source=?""",(ticket,s["version"],who,src)).fetchone()
                    check(row,"unavailable")
                    c.execute("UPDATE turns SET status='used',ticket=NULL WHERE ticket=?",(ticket,))
                    result=self.speak(c,row,t)
                    return self.arm(c,s,t,**result)
                check(action=="renew")
                fields(p)
                s["lease"]=key()
            self.reserve(s,t,src,action)
            return {**snapshot(),"lease":s["lease"],"until":s["expiry"]}

    @staticmethod
    def reserve(s,t,src,action):
        end=min(window(t),t+25)
        if src=="android":
            # Reserve before use. Any abandoned part remains charged.
            if action=="renew" and s["expiry"]-t>3:
                return
            start=max(s["paid_until"],t)
            check(action=="renew" or start==t,"unavailable")
            if t-s["paid_until"]>=180:
                s["block"]=0
            grant=min(10,7200-s["spent"],600-s["block"],window(t)-start)
            check(grant>0,"unavailable")
            end=start+grant
            s.update(spent=s["spent"]+grant,block=s["block"]+grant,paid_until=end)
        s["expiry"]=end

    @staticmethod
    def arm(c,s,t,line,engine,idea=None,public_key=None):
        check(awake(s,t) and s["holder"] and t<s["expiry"])
        bump(c,s,keep_idea=idea is not None)
        token=key()
        s["expiry"]=min(s["expiry"],t+4)
        c.execute("INSERT INTO permits VALUES(?,?,?,?,?,?,?)",
                  (digest(token),s["holder"],s["version"],line,engine,idea,public_key))
        return {"permit":token,"version":s["version"]}

    def present(self,c,s,t,h,p,*,public_key=None):
        fields(p,"permit","version","visible","authorized","calm")
        check(p["visible"] is True and p["authorized"] is True and p["calm"] is True)
        check(awake(s,t) and s["holder"]==h and t<s["expiry"] and type(p["version"]) is int
              and s["version"]==p["version"])
        ticket=c.execute("SELECT * FROM permits WHERE token=? AND holder=? AND version=?",
                         (digest(ident(p["permit"])),h,p["version"])).fetchone()
        check(ticket and ticket["public_key"]==public_key)
        if ticket["idea"]:
            idea=self.eligible(c,t,s["scene"],s["person"])
            check(idea and idea["id"]==ticket["idea"])
            check(c.execute("UPDATE ideas SET status='used' WHERE id=? AND status='ready'",
                            (idea["id"],)).rowcount)
            c.execute("UPDATE ideas SET status='expired' WHERE day=? AND status='ready'",(day(t)-1,))
        kind="mention" if public_key else "initiative" if ticket["idea"] else "reply"
        c.execute("INSERT INTO consumption VALUES(?,?,?,?)",(s["version"],t,kind,s["cost"]))
        s["energy"]-=s["cost"]
        s["depleted"]=int(s["energy"]<s["cost"])
        release(c,s)
        return {"line":ticket["line"],"engine":ticket["engine"],"version":s["version"]}

    def attention(self,c,s,t,h,who,src,action,p):
        # Trusted, isolated presence acknowledgements contain no user utterance.
        if action=="presence":
            fields(p,"arrival","version","visible","authorized","calm")
            check(p["visible"] is True and p["authorized"] is True and p["calm"] is True)
            check(type(p["version"]) is int and p["version"]==s["version"] and
                  not s["holder"] and window(t) and not s["pause"])
            check(not c.execute("SELECT 1 FROM focus").fetchone())
            fingerprint=digest(h+":"+ident(p["arrival"]))
            check(c.execute("INSERT OR IGNORE INTO arrivals VALUES(?)",(fingerprint,)).rowcount)
            sid=key()
            c.execute("INSERT INTO focus VALUES(1,?,?,?,?,?,NULL)",
                      (h,sid,t,min(window(t),t+12),s["version"]))
            return {"session":sid}
        fields(p,"session")
        f=c.execute("SELECT * FROM focus WHERE holder=? AND sid=? AND version=?",
                    (h,ident(p["session"]),s["version"])).fetchone()
        silent={"line":None}
        if not f:
            return silent
        if action=="leave":
            if f["idea"]:
                release(c,s)
            else:
                c.execute("DELETE FROM focus")
            return silent
        if not f["idea"]:
            return silent
        check(s["holder"]==h and s["scene"]==src and s["person"]==who
              and not s["pause"] and t<s["expiry"] and window(t))
        idea=self.eligible(c,t,src,who)
        check(idea and idea["id"]==f["idea"])
        permit=self.arm(c,s,t,idea["motive"],idea["provider"],idea["id"])
        c.execute("INSERT INTO focus VALUES(1,?,?,?,?,?,?)",
                  (h,f["sid"],f["since"],s["expiry"],s["version"],idea["id"]))
        return permit

    @staticmethod
    def eligible(c,t,src,person):
        candidates=c.execute("""SELECT * FROM ideas WHERE day=? AND person=? AND source=?
                               AND status='ready' ORDER BY id""",(day(t)-1,person,src))
        for idea in candidates:
            evidence=json.loads(idea["evidence"])
            if len(evidence)!=1:
                continue
            row=c.execute("""SELECT * FROM events WHERE id=? AND person=? AND source=?
                              AND status='active' AND rev=?""",
                          (evidence[0],person,src,idea["fact_rev"])).fetchone()
            if not row or idea["anchor"] not in row["summary"]:
                continue
            friction=c.execute("""SELECT 1 FROM events WHERE person=? AND status='active'
                                    AND id>? AND kind='friction'""",(person,row["id"])).fetchone()
            if friction or (relation(c,person)["points"]<0 and idea["intent"]!="unease"):
                continue
            return idea

    def initiate(self):
        """Run only in the service scheduler. Polling cannot produce a new turn."""
        if not self.isolated:
            return False
        with self.tx() as (c,s,t):
            if not awake(s,t) or s["holder"]:
                return False
            f=c.execute("""SELECT f.*,g.person,g.source FROM focus f JOIN grants g ON g.hash=f.holder
                           WHERE g.active=1 AND f.version=? AND f.since<=? AND f.idea IS NULL""",
                        (s["version"],t-2)).fetchone()
            if not f:
                return False
            idea=self.eligible(c,t,f["source"],f["person"])
            if not idea:
                return False
            try:
                self.reserve(s,t,f["source"],"acquire")
            except Refused:
                return False
            s.update(holder=f["holder"],lease=key(),person=f["person"],scene=f["source"],
                     expiry=min(s["expiry"],f["deadline"],t+6))
            bump(c,s)
            c.execute("INSERT INTO focus VALUES(1,?,?,?,?,?,?)",
                      (f["holder"],f["sid"],f["since"],s["expiry"],s["version"],idea["id"]))
            return True

    @staticmethod
    def speak(c,row,t):
        # No event text, model free text, or private data in guest-facing output.
        who=row["person"]
        tone=relation(c,who,row["id"])["tone"]
        line={"初见":"嗨，我是希希，想聊什么呀？","认识":"又见面啦，今天想聊点什么？",
              "熟络":"你来啦！今天还想接着聊吗？","留点距离":"嗯，我在。咱们慢慢说吧。"}[tone]
        if row["kind"]=="friction":
            line="我想先缓一缓，咱们慢点说。"
        # Proactive questions are never consumed by the reactive policy.
        return dict(line=line,engine="local-policy")

    def manage(self,c,s,t,action,p):
        if action=="inspect":
            fields(p)
            return dict(state=mode(s,t),version=s["version"],pause=s["pause"],phone_seconds=s["spent"],
                        energy={k:s[k] for k in ("energy","capacity","depleted","credit","threshold","recovery","cost")},
                        outputs=c.execute("SELECT count(*) FROM consumption").fetchone()[0],
                        refusals=[dict(x) for x in c.execute("SELECT at,lane,reason FROM refusals ORDER BY id DESC LIMIT 12")],
                        grants=[dict(r) for r in c.execute("SELECT source,person,active FROM grants")],
                        reviews=[dict(r) for r in c.execute("SELECT day,status,provider FROM days ORDER BY day DESC LIMIT 14")])
        if action=="grant":
            fields(p,"source","subject")
            src=ident(p["source"])
            check(src in SOURCES)
            who=SOURCES[src][0]+":"+ident(p["subject"])
            token=key()
            c.execute("INSERT INTO grants VALUES(?,?,?,1)",(digest(token),src,who))
            return dict(token=token,person=who)
        if action=="revoke":
            fields(p,"person")
            check(type(p["person"]) is str)
            check(c.execute("UPDATE grants SET active=0 WHERE person=? AND active=1",(p["person"],)).rowcount)
            s["revision"]+=1
            c.execute("DELETE FROM focus WHERE holder IN (SELECT hash FROM grants WHERE person=?)",(p["person"],))
            c.execute("UPDATE ideas SET status='expired' WHERE person=? AND status='ready'",(p["person"],))
            if p["person"]==s["person"]:
                release(c,s)
            return {"revoked":True}
        if action in ("takeover","rest","resume"):
            fields(p,"version")
            check(type(p["version"]) is int and s["version"]==p["version"],"stale")
            release(c,s)
            s["pause"]="" if action=="resume" else action
            s["eligible_after"]=t
            return {"version":s["version"],"state":mode(s,t)}
        if action=="publiclist":
            fields(p)
            return {"verified_facts":[json.loads(x[0]) for x in c.execute(
                "SELECT payload FROM public_events WHERE status='open'")]}
        if action=="forgetpublic":
            fields(p,"platform","uid")
            who=digest(ident(p["platform"])+":"+ident(p["uid"]))
            return self.forget_public(c,s,who)
        if action=="recall":
            fields(p,"person")
            who=p["person"]
            check(type(who) is str)
            return dict(person=who,relation=relation(c,who),
                        facts=[dict(r) for r in c.execute("SELECT * FROM events WHERE person=? ORDER BY id DESC",(who,))],
                        hypotheses=[dict(r) for r in c.execute("SELECT * FROM ideas WHERE person=?",(who,))])
        check(action in ("preview","edit","quarantine","delete"))
        fields(p,*{"preview":["event"],"edit":["event","rev","summary","kind"],
                   "quarantine":["event","rev"],"delete":["event","rev"]}[action])
        eid=p["event"]
        check(type(eid) is int)
        r=c.execute("SELECT * FROM events WHERE id=?",(eid,)).fetchone()
        check(r and r["status"]!="deleted")
        who=r["person"]
        links=[dict(i) for i in c.execute("SELECT * FROM ideas WHERE person=? AND status<>'void'",(who,))]
        if action=="preview":
            return dict(fact=dict(r),relation=relation(c,who),without=relation(c,who,eid),
                        invalidates=links,pending=bool(c.execute("SELECT 1 FROM turns WHERE status='pending' UNION ALL SELECT 1 FROM focus WHERE idea IS NOT NULL").fetchone()))
        check(type(p["rev"]) is int and r["rev"]==p["rev"],"stale")
        if action=="edit":
            check(type(p["kind"]) is str and p["kind"] in KINDS)
            c.execute("""UPDATE events SET kind=?,summary=?,status='active',rev=rev+1,
                         reflected=0 WHERE id=?""",(p["kind"],text(p["summary"]),eid))
        elif action=="quarantine":
            c.execute("UPDATE events SET status='isolated',rev=rev+1 WHERE id=?",(eid,))
        else:
            # Irreversible content deletion. Hash tombstones cover all future retries.
            c.execute("""UPDATE events SET status='deleted',person='',origin=NULL,summary='',kind='',
                         observed=0,received=0,rev=rev+1 WHERE id=?""",(eid,))
        c.execute("""UPDATE ideas SET thought='',evidence='[]',mood='',motive='',anchor='',intent='',status='void'
                     WHERE person=?""",(who,))
        c.execute("UPDATE turns SET status='void',ticket=NULL WHERE event=?",(eid,))
        s["revision"]+=1
        release(c,s)
        return dict(relation=relation(c,who),invalidated=len(links),version=s["version"])

    @staticmethod
    def forget_public(c,s,who):
        c.execute("INSERT OR IGNORE INTO public_forget VALUES(?)",(who,))
        count=c.execute("UPDATE public_events SET payload='',source_hash='',status='forgotten' WHERE account=? AND status='open'",(who,)).rowcount
        if s["holder"].startswith("book-"):
            release(c,s)
        return {"removed":count}
