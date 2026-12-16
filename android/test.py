"""Exercise a synthetic conversation, storage recovery and consent in an ephemeral JVM."""
from pathlib import Path
import tempfile
import os
import shutil
import json
import subprocess

where=Path(__file__).resolve().parent
src=where/'app/src'
jdk=Path(os.environ['JAVA_HOME'])/'bin'
with tempfile.TemporaryDirectory() as scratch:
    work=Path(scratch)
    (work/'tmp').mkdir()
    (work/'contract').mkdir()
    shutil.copyfile(where/'app/res/drawable-nodpi/pet_icon.png',work/'contract/test.png')
    sources=[src/(x+'.java') for x in ['BowlJson','Notebook','DmStore','DmCore','DmWire','UsbFrames']]
    subprocess.run([jdk/'javac','-J-XX:ActiveProcessorCount=2','--release','8','-encoding','UTF-8',
                    '-d',work,*sources,*sorted((where/'test').glob('*.java'))],check=True)
    for suite in ('CoreTest','ContinuousTest'):
        result=subprocess.check_output([jdk/'java','-XX:ActiveProcessorCount=2','-Djava.awt.headless=true',
            '-Dfile.encoding=UTF-8','-cp',work,'org.fromnextworld.dafeiyu.offline.'+suite],cwd=work)
        stats=json.loads(result.decode('utf8'))
        assert stats['fixtureOnly'] and not stats['device'] and not stats['model'] and stats['count']>0
        print(suite,stats['count'],'passed')
