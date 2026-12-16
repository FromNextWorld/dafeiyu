"""Read-only local attestation feed. No network, no client-supplied sources."""
import json,re,secrets,unicodedata
from collections import Counter
from advice305 import direction
from vault import need,Fault,ident,fingerprint

PLATFORMS=('bilibili','douyin','xiaohongshu','weixin_channels')
FLAGS=('verified','public','authorized','original','stable')
FIELDS=set(FLAGS)|set('episode platform uid postId nickname commentQuote bowlId verifiedBowl evidenceSHA256 withdrawn'.split())
BLOCK=re.compile(r'b站|bilibili|哔哩|哔站|小破站|小电视|逼站|b23|bv[0-9a-z]{5}|抖音|抖抖|抖号|douyin|tiktok|小红书|小红薯|小红署|红薯号|rednote|xiaohongshu|xhs|视频号|微信|微訊|wechat|weixin|wxid|快手|微博|知乎|youtube|facebook|instagram|twitter|uid|postid|账号|帐号|加我|私信|联系方式|主页|链接|网址|https?|www|二维码|[0-9]{5}')
LINK=re.compile(r'[@#/\\]|[a-z0-9]\s*[.。]\s*[a-z]{2}|(?:^|[^a-z])(?:d[\W_]*y|w[\W_]*x|v[\W_]*x|qq|sph|bili)(?:$|[^a-z])',re.I)
TRANS=str.maketrans('嗶紅書視號頻賬帳鏈接','哔红书视号频账账链接')
def normal(text):
    return unicodedata.normalize('NFKC',text).casefold().translate(TRANS)
def compact(text):
    return ''.join(c for c in normal(text) if c.isalnum())
def safe_text(text,private=()):
    if not isinstance(text,str) or not text.strip() or any(unicodedata.category(c) in ('Cc','Cf','Cs','Co') for c in text):return False
    flat=compact(text)
    if BLOCK.search(flat) or LINK.search(normal(text)):return False
    if private:
        for token in re.findall('[a-z0-9]+',flat):
            if token in private:return False
            if any(key in token for key in private if len(key)>=4):return False
    return True
def outside(text):
    # Reject obvious visitor addresses, contact routes or calls to open/search.
    # Actual confinement does not depend on recognizing natural-language attacks.
    return bool(re.search(r'查票|搜票|投票页|访客入口|\.local\b|(?:\d{1,3}[.。]){3}\d{1,3}|localhost|(?:打开|去看|访问|去查|查票|查询|查一下|搜索|登录|点击|点开|浏览|调用|去找|抓取|联网|使用工具).{0,16}(?:票|页面|网址|网站|网页|工具|接口)|https?|[a-z0-9]+[.。](?:cn|com|net|org|io|top|app|dev|xyz|cc|me|link|tv)\b',normal(text)))
def disruptive(x):
    raw=compact(x)
    return bool(re.search(r'傻逼|傻比|傻叉|去死|废物|滚开|滚蛋|垃圾|脑残|蠢货|煞笔|白痴|捣乱|纯骂人|死肥猪|妈的|你妈|恶意刷屏|nmsl|fuck|idiot|^滚+$|^sb+$|哈{6,}',raw))
def public_identity(x):
    from public_book import account
    return dict(platform=x['platform'],account=account(x['platform'],x['uid']))
def identity(x):return x['platform'],x['uid']
def event(x):return x['platform'],x['postId']
def demo():
    rows=[]
    for ep in range(2,5):
        for i in range(1,33):
            n=i%3+1
            rows.append(dict(episode=ep,platform=PLATFORMS[(i-1)%4],uid=f'demoUser{(i-1)//4:02}',
                postId=f'demoEvent{ep}_{i}',nickname=f'小浪花{i:02}',commentQuote=f'我选{n}号碗！',
                bowlId=n,verifiedBowl=n,evidenceSHA256=fingerprint(['fiction',ep,i]),withdrawn=False,
                **dict.fromkeys(FLAGS,True)))
    return dict(currentEpisode=2,items=rows)

class Inbox:
    def __init__(self,db,fixture,seed):
        need(not seed or fixture,'FIXTURE_ONLY',403)
        self.db=db
        self.path=db.path.parent/'director_mailbox.local.json'
        self.fixture=fixture
        self.virtual=demo() if seed else None
        self.cache={}
        self.active=None
        self.revoked=set()
        self.seeds={identity(x) for x in self.virtual['items'][:5]} if seed else set()
    def source(self):
        if self.fixture:return self.virtual
        if not self.path.exists():return
        need(not self.path.is_symlink() and self.path.resolve()==self.path,'SOURCE_INVALID',409)
        from server import strict_json
        with self.path.open('rb') as f:raw=f.read(2097153)
        need(len(raw)<=2097152,'SOURCE_INVALID',409)
        return strict_json(raw)
    def read(self):
        try:
            data=self.source()
            if data is None:return 1,{},()
            ep,entries=data['currentEpisode'],data['items']
            need(data.keys()=={'currentEpisode','items'} and type(ep)is int and 1<=ep<=999999
                 and type(entries)is list and len(entries)<=2048,'SOURCE_INVALID',409)
            version=fingerprint(data)
            if getattr(self,'version',None)==version:return self.parsed
            private=set()
            counts=Counter()
            for x in entries:
                if type(x)is not dict or not all(ident(x.get(k)) for k in ('platform','uid','postId')):continue
                counts[event(x)]+=1
                private.update(compact(x[k]) for k in ('uid','postId'))
                if x.get('withdrawn') is True:self.revoked.add(event(x))
            good={}
            for x in entries:
                if type(x)is not dict or x.keys() not in (FIELDS,FIELDS|{"direction","verifiedDirection"}) or not all(ident(x[k]) for k in ('platform','uid','postId')):continue
                if (counts[event(x)]!=1 or event(x) in self.revoked or x['platform'] not in PLATFORMS
                    or not all(x[k] is True for k in FLAGS) or x['withdrawn'] is not False
                    or type(x['episode'])is not int or not 2<=x['episode']<=999999
                    or type(x['bowlId'])is not int or x['bowlId'] not in (1,2,3)
                    or type(x['verifiedBowl'])is not int or x['verifiedBowl']!=x['bowlId']
                    or not isinstance(x['evidenceSHA256'],str) or not re.fullmatch('[a-f0-9]{64}',x['evidenceSHA256'])
                    or not all(isinstance(x[k],str) and len(x[k])<=limit and safe_text(x[k],private)
                               and not re.search(r'[|｜<>]',x[k]) for k,limit in [('nickname',32),('commentQuote',180)])):continue
                if any(disruptive(x[k]) or outside(x[k]) for k in ('nickname','commentQuote')):continue
                if not direction(x):continue
                good[event(x)]=x.copy()
            self.parsed=ep,good,private
            self.version=version
            return self.parsed
        except Exception:raise Fault('SOURCE_INVALID',409) from None
    def history(self,ep,good):
        result={k:dict(episode=1,bowlId=2,food='绿芥末') for k in self.seeds} if ep>1 else {}
        for p,u,post,old,b,proof in self.db.ledger(ep):
            x=good.get((p,post))
            if x and x['uid']==u and x['episode']==old and x['bowlId']==b and fingerprint(x)==proof:
                result[p,u]=dict(episode=old,bowlId=b,food='绿芥末')
        return result
    def fresh(self,snap,good,old):
        return all(good.get(event(x))==x and past==old.get(identity(x)) for x,past in snap)
    def show(self,requested=None):
        current,good,_=self.read()
        ep=requested if requested is not None else current
        need(type(ep)is int and 1<=ep<=999999)
        # A missing source is an empty inbox, never an episode selector.
        need(self.virtual or current==ep or not self.path.exists() or self.fixture,'WRONG_EPISODE',409)
        pool=[x for x in good.values() if x['episode']==ep and ep<=current] if not self.virtual else [x for x in good.values() if x['episode']==ep]
        if not pool:
            self.cache[ep]=[]
            self.active=ep
            return dict(episode=ep,empty=True,items=[])
        old=self.history(ep,good)
        snap=self.cache.get(ep)
        if not snap or not self.fresh(snap,good,old):
            groups=[[],[]]
            authors={}
            for x in pool:authors.setdefault(identity(x),[]).append(x)
            for key,entries in authors.items():groups[int(key not in old)].append(secrets.choice(entries))
            snap=[]
            for group in groups:
                secrets.SystemRandom().shuffle(group)
                for x in group:
                    key=identity(x)
                    if len(snap)<20:
                        snap.append((x,old.get(key)))
            self.cache[ep]=snap
        self.active=ep
        return dict(episode=ep,empty=False,items=[dict(index=i,nickname=x['nickname'],
            commentQuote=x['commentQuote'],bowlId=x['bowlId'],direction=direction(x),hasGrudgeHistory=bool(h),**({} if self.fixture else public_identity(x))) for i,(x,h) in enumerate(snap,1)])
    def verify(self,ep,snap):
        current,good,private=self.read()
        need(self.virtual or current==ep or not self.path.exists() or self.fixture,'STALE_MAILBOX',409)
        if not snap:
            need(not any(x['episode']==ep for x in good.values()),'STALE_MAILBOX',409)
        else:
            need(ep>1 and self.fresh(snap,good,self.history(ep,good)),'STALE_MAILBOX',409)
        return private
    def select(self,ep):
        need(type(ep)is int and self.active==ep,'MAILBOX_REQUIRED')
        snap=self.cache.get(ep,[])
        self.verify(ep,snap)
        return snap
