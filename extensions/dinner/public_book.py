"""Trusted host-only integration. No HTTP routes, mobile control, ranking or posting."""
import json
import re
from mind import awake, bump, check, digest, ident, key, release, Refused, window
from observer import safe_summary

ALLOWED={"feat","challenge","help","pledge"}
TERMINAL={"fulfilled","void","withdrawn"}
def canonical(x):
    return json.dumps(x,ensure_ascii=False,sort_keys=True,separators=(",",":"))

def reference(platform,post):
    return digest(ident(platform)+":"+ident(post))

def account(platform,uid):
    return digest(ident(platform)+":"+ident(uid))

def snapshot(raw,platform,post):
    # Only the pre-bound verifier may supply this evidence. Ignore all audience metadata.
    check(raw and raw["platform"]==platform and raw["post"]==post)
    check(all(raw[k] is True for k in ("verified","public","authorized","unique_name")))
    data={k:ident(raw[k]) for k in ("platform","post","uid","work","scene","evidence","event")}
    for k in ("episode","rev","progress"):
        check(type(raw[k]) is int and 0<=raw[k]<1000000)
        data[k]=raw[k]
    check(data["episode"]>=1 and data["rev"]>=1 and data["progress"]<100)
    for k in ("nickname","reason"):
        check(type(raw[k]) is str and safe_summary(raw[k]))
        data[k]=raw[k]
    check(re.fullmatch(r"[\u4e00-\u9fff]{2,8}",data["nickname"]))
    check(5<=len(data["reason"])<=45)
    anchors=raw["anchors"]
    check(type(anchors) is list and 2<=len(set(anchors))==len(anchors)<=4)
    check(all(type(x) is str and re.fullmatch(r"[\u4e00-\u9fff]{2,5}",x)
              and x in data["reason"] for x in anchors))
    data.update(anchors=anchors,kind=raw["kind"])
    check(data["kind"] in ALLOWED and raw["status"]=="open")
    if data["kind"]=="pledge":
        check(raw.get("author_accepted") is True and raw.get("xixi_accepted") is True)
        data["agreement"]=ident(raw["agreement"])
    else:
        check(data["progress"]==0 and not re.search("约好|答应|承诺|欠账",data["reason"]))
    return data

def reject(c,t,lane,exc):
    category=str(exc) if isinstance(exc,Refused) else "provider-error"
    if category not in ("unsafe-or-format","nickname","missing-anchor","unsafe-claim","false-pledge",
                        "time-conflict","episode-conflict","unsupported-current","source-invalid",
                        "provider-error","replay-integrity","source-changed","unverified-claim","provenance"):
        category="source-invalid"
    c.execute("INSERT INTO refusals(at,lane,reason) VALUES(?,?,?)",(t,lane,category))
    return category

RECENT=re.compile(r"刚刚|刚才|刚(?!好|巧|强|硬|直)|方才|才(?:帮|把|给|替|做|递|扶|救)|"
                  r"不久前|前一秒|上一秒|眼下|刚不久|这一?[集期]|本[集期]|现在|此刻|今天|当下|这会儿|这次|这回")
PAST=re.compile(r"(上上|前两|上|前)一?[集期]|第([一二三四五六七八九十两]+)[集期]")
def temporal(line,fact,stage,corroborated):
    platform,work,episode,topic=stage
    check((platform,work,topic)==(fact["platform"],fact["work"],fact["scene"]) and
          type(episode) is int and episode>fact["episode"],"source-invalid")
    gap=episode-fact["episode"]
    # Remove the one verified display name before interpreting tense (e.g. 小刚).
    clauses=re.split(r"[，。！？、…]",line.replace(fact["nickname"],""))
    for clause in clauses:
        for prior in PAST.finditer(clause):
            if prior[1]:
                check(gap==(2 if prior[1] in ("上上","前两") else 1),"episode-conflict")
            else:
                check(prior[2] in "一二三四五六七八九十" and len(prior[2])==1 and
                      "一二三四五六七八九十".index(prior[2])+1==fact["episode"],"episode-conflict")
        if not RECENT.search(clause):
            continue
        # A question about the next step does not report a completed present action.
        if re.fullmatch(r"(?:这回|这次|现在|今天)(?:想试试吗|准备好了吗|想试一下吗|要试试吗)",clause):
            continue
        # A second action needs an independently verified current source. Accept
        # only a complete literal action clause, never a partial word match.
        matches=[]
        for recent in corroborated:
            if not all(recent[k]==fact[k] for k in ("uid","nickname","platform","work","scene")):
                continue
            if recent["episode"]!=episode or any(recent[k]==fact[k] for k in ("post","evidence","event")):
                continue
            if re.fullmatch(r"(?:还|又|也)?(?:刚刚|刚才|刚|现在|本集|这集|今天|这次)(?:又|还|也)?"+
                            re.escape(recent["reason"])+r"了?",clause):
                matches.append(recent)
        check(bool(matches),"time-conflict" if any(a in clause for a in fact["anchors"]) or
              re.search(r"帮|把|替|挑战|约定",clause) else "unsupported-current")

def validate_line(line,fact,stage,corroborated=()):
    check(type(line) is str and 5<=len(line)<=45 and safe_summary(line),"unsafe-or-format")
    check(line.count(fact["nickname"])==1,"nickname")
    check(all(x in line for x in fact["anchors"]),"missing-anchor")
    check(not re.search("围攻|骂|举报|冲他|欠|打赏|粉丝|付费|榜|老观众|新观众|首位|第一个|在线|到场|来了|已经完成|已完成|履约",line),"unsafe-claim")
    check(not re.search("你肯定|你一定|一定是|肯定想|肯定是|故意|你心里|明明想|其实想|一定想",line),"unverified-claim")
    if fact["kind"]!="pledge":
        check(not re.search("承诺|答应|约定|约好|说好|还债|必须|食言",line),"false-pledge")
    temporal(line,fact,stage,corroborated)

class PublicBook:
    """resolve reads the host's current verified public snapshot, never browser JSON.
    stage returns (platform, work, current episode, active topic) or None when offline.
    Both are local side-effect-free reads, usable during the SQLite writer transaction."""
    def __init__(self,m,resolve,stage,model):
        self.m,self.resolve,self.stage,self.model=m,resolve,stage,model

    def sync(self,platform,post):
        ref=reference(platform,post)
        with self.m.tx() as (c,s,t):
            old=c.execute("SELECT * FROM public_events WHERE ref=?",(ref,)).fetchone()
            if old and old["status"]!="open":
                return old["status"]
            raw=self.resolve(platform,post)
            try:
                fact=snapshot(raw,platform,post)
                subject=account(platform,fact["uid"])
                check(not c.execute("SELECT 1 FROM public_forget WHERE account=?",(subject,)).fetchone())
                payload=canonical(fact)
                if old:
                    if old["payload"]==payload:
                        return "duplicate"
                    previous=json.loads(old["payload"])
                    for k in ("uid","work","episode","event","scene","kind"):
                        check(fact[k]==previous[k])
                    check(fact.get("agreement")==previous.get("agreement"))
                    if fact["rev"]<=old["rev"] or fact["progress"]<previous["progress"]:
                        return "stale"
                c.execute("INSERT OR REPLACE INTO public_events VALUES(?,?,?,'open',?,?)",
                          (ref,subject,fact["rev"],payload,digest(payload)))
                result="updated" if old else "added"
            except (Refused,KeyError,TypeError,ValueError):
                if not old:
                    return "rejected"
                result=raw.get("status") if type(raw) is dict else None
                if result not in TERMINAL:
                    result="withdrawn"
                c.execute("UPDATE public_events SET status=?,payload='',source_hash='' WHERE ref=?",(result,ref))
            if old and s["holder"].startswith("book-"):
                release(c,s)
            return result

    def forget(self,platform,uid):
        who=account(platform,uid)
        with self.m.tx() as (c,s,t):
            return self.m.forget_public(c,s,who)

    def fresh(self,c,ref,stage):
        if not stage or stage!=self.stage():
            return
        r=c.execute("SELECT * FROM public_events WHERE ref=? AND status='open'",(ref,)).fetchone()
        if not r:
            return
        f=json.loads(r["payload"])
        platform,work,episode,scene=stage
        if (platform,work,scene)!=(f["platform"],f["work"],f["scene"]):
            return
        if type(episode) is not int or not (episode>f["episode"] and
                (episode==f["episode"]+1 or f["kind"]=="pledge")):
            return
        try:
            raw=self.resolve(platform,f["post"])
            if canonical(snapshot(raw,platform,f["post"]))!=r["payload"]:
                return
        except Exception:
            return
        return f

    def disconnect(self):
        # Host must report context loss immediately, even for a short disconnect.
        with self.m.tx() as (c,s,t):
            if s["holder"].startswith("book-"):
                release(c,s)

    def candidate(self,c,stage):
        # Stable evidence-key tie breaker, independent of arrival time and account attributes.
        for ref, in c.execute("SELECT ref FROM public_events WHERE status='open' ORDER BY ref"):
            f=self.fresh(c,ref,stage)
            if f:
                return ref,f

    def validate(self,c,line,f,stage):
        now=[]
        for row in c.execute("SELECT payload FROM public_events WHERE status='open'"):
            current=json.loads(row[0])
            if current["episode"]!=stage[2] or current["uid"]!=f["uid"]:
                continue
            try:
                raw=self.resolve(current["platform"],current["post"])
                if snapshot(raw,current["platform"],current["post"])==current:
                    now.append(current)
            except Exception:
                continue
        validate_line(line,f,stage,now)

    def generate(self):
        # Only the server's trusted local presentation host may initiate this operation.
        if not self.m.isolated or not self.model:
            return
        with self.m.tx() as (c,s,t):
            if not awake(s,t) or s["holder"]:
                return
            stage=self.stage()
            chosen=self.candidate(c,stage)
            if not chosen:
                return
            ref,f=chosen
            job=digest(canonical(stage))
            if not c.execute("INSERT OR IGNORE INTO public_attempts VALUES(?,?,'selected')",(job,ref)).rowcount:
                return
            holder="book-"+key()
            bump(c,s)
            s.update(holder=holder,lease=key(),person="public",scene="guestbook",expiry=min(window(t),t+35))
            version=s["version"]
            c.execute("UPDATE public_attempts SET status='generating' WHERE job=?",(job,))
            request={k:f[k] for k in ("nickname","reason","kind","progress")}
        def valid(c,s,t):
            return (awake(s,t) and t<s["expiry"] and s["holder"]==holder and s["version"]==version
                    and self.fresh(c,ref,stage)==f)
        error=None
        try:
            with self.m.tx() as (c,s,t):
                check(valid(c,s,t))
            line=self.model.public(request)
        except Exception as exc:
            error=exc
            line=None
        with self.m.tx() as (c,s,t):
            try:
                if error:
                    raise error
                check(valid(c,s,t),"source-changed")
                self.validate(c,line,f,stage)
            except Exception as exc:
                self.rejection=reject(c,t,"model",exc)
                if s["holder"]==holder:
                    release(c,s)
                return
            ticket=self.m.arm(c,s,t,line,self.model.name,public_key=job)
            c.execute("UPDATE public_attempts SET status='armed' WHERE job=?",(job,))
            return ticket

    def present(self,ticket):
        if not ticket or not self.m.isolated:
            return
        with self.m.tx() as (c,s,t):
            stage=self.stage()
            job=digest(canonical(stage))
            r=c.execute("SELECT ref FROM public_attempts WHERE job=? AND status='armed'",(job,)).fetchone()
            if not s["holder"].startswith("book-") or ticket.get("version")!=s["version"]:
                return
            try:
                fact=r and self.fresh(c,r[0],stage)
                check(fact and awake(s,t),"source-changed")
                permit=c.execute("SELECT line FROM permits WHERE public_key=? AND token=?",(job,digest(ticket["permit"]))).fetchone()
                check(permit,"source-invalid")
                self.validate(c,permit["line"],fact,stage)
            except Exception as exc:
                self.rejection=reject(c,t,"before-present",exc)
                release(c,s)
                return
            result=self.m.present(c,s,t,s["holder"],dict(**ticket,visible=True,authorized=True,calm=True),
                                  public_key=job)
            c.execute("UPDATE public_attempts SET status='used' WHERE job=?",(job,))
            return result
