"""Private immutable adjudicator. No HTTP input, no serialization to the phone."""
from dataclasses import dataclass,field
from datetime import datetime
import hashlib,hmac,json,re
from vault import Fault,need

def require(ok):
    need(ok,'LOCK_INVALID',403)

def read_json(raw):
    def unique(items):
        data=dict(items)
        require(len(data)==len(items))
        return data
    def reject(_):raise ValueError()
    require(type(raw)is bytes and 0<len(raw)<=65536)
    try:
        return json.loads(raw.decode('utf8'),object_pairs_hook=unique,
                          parse_float=reject,parse_constant=reject)
    except Exception:raise Fault('LOCK_INVALID',403) from None

def valid_round(value):
    return type(value)is str and bool(value.strip()) and value.isprintable()

@dataclass(frozen=True,slots=True)
class Rule:
    episode:int
    _bowl:int=field(repr=False)
    _digest:str=field(repr=False)

    def __post_init__(self):
        require(type(self.episode)is int and 1<=self.episode<=999999 and type(self._bowl)is int)
        require(self._bowl==0 if self.episode==1 else self._bowl in (1,2,3))

    def reveal(self,ep,previous,bowl):
        require(type(ep)is int and ep==self.episode and type(bowl)is int and bowl in (1,2,3))
        require(len(previous) in (0,1) and all(x['bowlId']!=bowl for x in previous))
        spicy=(len(previous)==1) if self.episode==1 else (bowl==self._bowl)
        return 'wasabi' if spicy else 'chicken_leg'

def verify(raw,expected):
    require(type(expected)is dict)
    if expected.keys()=={'episode','mode'}:
        require(expected['mode']=='first_bite_order' and type(expected['episode'])is int
                and expected['episode']==1 and raw is None)
        return Rule(1,0,'')
    require(expected.keys()=={'episode','roundId','sha256'} and type(expected['episode'])is int
            and 2<=expected['episode']<=999999 and valid_round(expected['roundId']))
    sha=expected['sha256']
    require(type(sha)is str and re.fullmatch('[0-9a-fA-F]{64}',sha) and type(raw)is bytes
            and 0<len(raw)<=65536 and hmac.compare_digest(hashlib.sha256(raw).hexdigest(),sha.lower()))
    row=read_json(raw)
    require(type(row)is dict and row.keys()=={'schema','episode','roundId','status','lockedAt','counts','wasabiBowlId','tieRule'})
    require(row['schema']=='rice-vote.lock.v1' and row['status']=='locked' and type(row['episode'])is int
            and row['episode']==expected['episode'] and row['roundId']==expected['roundId'])
    when=row['lockedAt']
    require(type(when)is str and re.fullmatch(r'[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(?:[.][0-9]+)?(?:Z|\+00:00)',when))
    try:datetime.fromisoformat(when)
    except ValueError:raise Fault('LOCK_INVALID',403) from None
    counts=row['counts'];n=row['wasabiBowlId']
    require(type(counts)is list and len(counts)==3 and all(type(v)is int and v>=0 for v in counts))
    require(type(n)is int and n in (1,2,3) and counts[n-1]==max(counts))
    expected_rule='random_zero' if max(counts)==0 else 'unique_max' if counts.count(max(counts))==1 else 'random_top_tie'
    require(row['tieRule']==expected_rule)
    return Rule(row['episode'],n,sha.lower())

def load(folder):
    # Fixed locations only. The independent expected tuple is supplied by the trusted
    # operator, never inferred from the vote, mailbox, phone, model or request.
    def raw(name):
        f=folder/name
        require(not f.is_symlink() and f.resolve().parent==folder.resolve())
        with f.open('rb') as src:return src.read(65537)
    try:
        expectation=read_json(raw('director_expect.local.json'))
        vote='director_vote.lock.json'
        return verify(raw(vote) if (folder/vote).exists() else None,expectation)
    except Exception:raise Fault('LOCK_INVALID',403) from None
