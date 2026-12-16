"""Direction is a property of an attested comment, never a function of a vote or a reveal."""
import re,unicodedata
def direction(x):
    q=unicodedata.normalize('NFKC',x['commentQuote']).translate(str.maketrans('一二三','123'))
    q=''.join(c for c in q if c.isalnum())
    q=q.replace('要不要','要')
    n=str(x['bowlId'])
    nums=set(re.findall('[123]',q))
    # Do not guess the meaning of a mixed instruction or a contradictory attestation.
    if nums and nums!={n}:return None
    neg=r'别|不要|不吃|不选|不碰|勿|远离|避开|绕开|躲开|跳过|千万不|不要碰|别选|不能|莫吃|莫选|别碰|不推荐|不建议'
    avoid=bool(re.search(r'(?:别|不要|勿|不能|莫|不建议|不推荐)(?:再|去|先|碰|吃|试|尝|选|拿|动|挑|选中|推荐|靠近|这|第|那|号碗|碗){0,6}'+n,q) or
               re.search(r'(?:远离|避开|绕开|躲开|跳过|不吃|不选|不碰)(?:第)?'+n,q) or
               re.search(n+r'(?:号|那|这|一|碗){0,3}(?:别|不要|勿|不能|莫|不推荐|不建议)(?:碰|吃|试|选|拿|动|挑)',q) or
               re.search(n+r'(?:号|碗|那|是|里|有|藏|的|在){0,7}芥末|芥末(?:藏在|是|在|就藏在|就在|在第)'+n,q))
    explicit=x.get('direction')
    if explicit is not None and (explicit not in ('avoid','choose') or x.get('verifiedDirection')!=explicit):return None
    if re.search(r'别听|不是|别信|别不|不要不|别避|别绕|别躲|别跳|不一定|未必|没有芥末|别说',q):return None
    if avoid:return 'avoid' if explicit!='choose' else None
    if re.search(neg,q) or '芥末' in q:return None
    if explicit=='avoid' and re.search(r'推荐|选|吃|试|挑|尝',q):return None
    return explicit or 'choose'

def matches(h,n):
    if n not in (1,2,3):return False
    return h['bowlId']!=n if h.get('direction')=='avoid' else h['bowlId']==n

def usable(x,available):
    # An already eaten bowl cannot still be skipped.
    return x['bowlId'] in available and (direction(x)!='avoid' or len(available)>1)