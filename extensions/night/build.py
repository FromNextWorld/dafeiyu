"""Package the untouched Android runtime primitives with the experiment, offline."""
from pathlib import Path
from base64 import b64encode
import re,json
base=Path(__file__).resolve().parent
def read(n): return (base/n).read_text('utf8')
def uri(p):
    data=b64encode(p.read_bytes()).decode()
    return f'data:image/{p.suffix[1:].replace("jpg","jpeg")};base64,{data}'
parts=base/'../../shared/live2d/assets/parts'
manifest=json.loads((parts/'rig_manifest.json').read_text('utf8'))
imgs={p.name:uri(p) for p in [*parts.glob('*.png'),*(base/'textures').glob('*.*')]}
script='const MASKS='+json.dumps(imgs)+', MANIFEST='+json.dumps(manifest)+';\n'
for name in ['physics','engine','rig-kernel']:
    s=read('../../shared/live2d/core/'+name+'.js')
    s=re.sub(r'^import .*?;$','',s,flags=re.M).replace('export ','')
    if name=='rig-kernel':
        from follow import patch
        s=patch(s)
    script+=s+'\n'
script+='const shader='+json.dumps(read('scene.frag'))+';\n'+read('night.js')
html=read('shell.html').replace('/*SCRIPT*/',script)
out=base/'night.html'
out.write_text(html,encoding='utf8')
print(out,out.stat().st_size)
