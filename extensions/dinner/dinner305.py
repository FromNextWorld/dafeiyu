"""Three original speech slots, two independent choices. Only the director uses this extension."""
import copy,secrets,time
from takes import COMMON
from advice305 import matches
from speech import sha,MOODS
from vault import Fault,need,fingerprint

ACK={'step','audioId','textSHA256','wavSHA256','playedMs','completed'}

def require_played(t,n,ack):
    row=t.get('pendingVoice')
    need(row and type(ack)is dict and set(ack)==ACK and type(ack['step'])is int and ack['step']==n and
         ack['completed'] is True and type(ack['playedMs'])is int and row['durationMs']<=ack['playedMs']<=120000 and
         ack['audioId']==row['audioId'] and row['audioId'] in t['delivered'] and
         ack['textSHA256']==row['provenance']['textSHA256'] and ack['wavSHA256']==row['audioSHA256'],
         'PLAYBACK_REQUIRED',403)
    need(time.monotonic()>=t['delivered'][row['audioId']]+row['durationMs']/1000,'PLAYBACK_PENDING',409)

def prepare305(self,p,t):
    n=p['step']
    need(not self.job and n in (1,2,3,4,5),'OUT_OF_ORDER',409)
    if 'phase' in p:
        need(p['phase']=='choose' and n in (1,3) and n==t['step'] and t.get('pendingVoice') and
             set(p) in (COMMON|{'phase','played'},COMMON|{'phase','played','pick'}),'OUT_OF_ORDER',409)
        require_played(t,n,p['played'])
        ctx=self.context(t)
        need(len(ctx['seen'])==n//2 and ctx['available'],'OUT_OF_ORDER',409)
        if p.get('pick'):need(any(h['index']==p['pick'] for h in ctx['hints']),'UNTRUSTED_TIP',403)
        return ctx
    need(not t.get('pendingVoice') and n==t['step']+1,'OUT_OF_ORDER',409)
    if n in (2,4):
        need(set(p)==COMMON|{'bowlId','dug'} and len(t['content']['turns'])==n//2,'NEED_DIG_CONFIRM',409)
        return None
    need(set(p)==COMMON and len(t['content']['turns'])==len(t['content']['results'])==n//2,'OUT_OF_ORDER',409)
    return self.context(t)

def generate(self,p,t,ctx,job):
    choosing=p.get('phase')=='choose'
    try:
        if choosing:
            decision=copy.deepcopy(ctx)
            if 'pick' in p:
                preferred=[h for h in decision['hints'] if h['index']==p['pick']]
                if preferred and preferred[0].get('direction')=='avoid':
                    decision['preferred']=p['pick']
                else:
                    decision['hints']=preferred
                    if p['pick']:
                        decision['available']=[preferred[0]['bowlId']]
                        decision['selected']=p['pick']
            decision['_phase305']='choose'
        else:
            # Deliberately omit all voting metadata, advice, outcome and untried bowls.
            decision=dict(seen=copy.deepcopy(ctx['seen']),available=[],hints=[],_phase305='say')
        a=self._invoke(decision,t)
        with self.lock:
            need(self.job is job and self.take is t and not t['cancel'].is_set(),'CANCELLED',409)
            self.safe(t)
            need(ctx==self.context(t),'STALE_HISTORY',409)
            c=t['content']
            if choosing:
                require_played(t,p['step'],p['played'])
                n,j=a['bowlId'],a['advice']
                need(type(n)is int and n in decision['available'] and type(j)is int and 0<=j<=20,'CHOICE',409)
                if 'pick' in p and 'preferred' not in decision:need(j==p['pick'],'UNTRUSTED_TIP',403)
                selected=next((h for h in ctx['hints'] if h['index']==j and matches(h,n)),None)
                need(not j or selected,'UNTRUSTED_TIP',403)
                row=t.pop('pendingVoice')
                row.update(bowlId=n,selection=a['selection'],selectedAt=self.clock(),playedBeforeChoice=copy.deepcopy(p['played']),
                    advice=j,heard=t['tips'][j-1] if selected else None,past=selected and selected['past'])
                c['turns'].append(row)
                reply=dict(state='DRAFT',action='CHOOSE',bowlId=n)
                if j:reply['advice']=j
                return reply
            need(a['mood'] in MOODS|{'CALM','SLEEPY'} and type(a['line'])is str and a['line'].strip(),'BAD_TURN',409)
            aid=secrets.token_hex(24)
            count=len(ctx['seen'])
            row=dict(bowlId=None,advice=0,heard=None,past=None,mood=a['mood'],line=a['line'],at=self.clock(),
                afterBowl=ctx['seen'][-1][0] if count else None,role='reaction' if count else 'opening',
                audioId=aid,audioSHA256=sha(a['wav']),provenance=a['provenance'],timingsMs=a['timingsMs'],
                durationMs=a['durationMs'],fps=a['fps'])
            t['step']=p['step']
            self.audio[aid]=a['wav']
            reply=dict(state='DRAFT',action='RESPOND' if count else 'OPENING',audioId=aid,afterBowl=row['afterBowl'],
                 **{k:a[k] for k in ('line','mood','durationMs','mouthEnvelope','fps','provenance','timingsMs')})
            if count<2:
                t['pendingVoice']=row
            else:
                c['turns'].append(row)
                t['digest']=fingerprint(c)
                reply.update(state='READY',draftDigest=t['digest'])
            return reply
    except Exception as err:
        with self.lock:
            if self.take is t:self.drop('NG')
        if isinstance(err,Fault):raise
        raise Fault('GENERATION_FAILED',503) from None
    finally:
        with self.lock:
            if self.job is job:self.job=None
