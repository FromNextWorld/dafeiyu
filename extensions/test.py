"""Run standalone JVM and Node fixtures. No phone, account, model, or installed plugin."""
from pathlib import Path
from tempfile import TemporaryDirectory
import os
import subprocess
import sys

root=Path(__file__).resolve().parent
jdk=Path(os.environ['JAVA_HOME'])/'bin'
for which in ['dsh-go','phone-mind']:
    with TemporaryDirectory() as scratch:
        where=root/which
        if which=='phone-mind':
            files=[f for f in sorted((where/'src').glob('*.java')) if f.name!='Sync318.java']
            files+=sorted((where/'test').glob('*.java'))+[root.parent/'android/app/src/PlayClock.java']
            args=['org.fromnextworld.dafeiyu.offline.TestMind']
        else:
            files=[where/'app/Fish.java',where/'test/LinkTest.java']
            args=['lab.fish326a.LinkTest',where/'testlink.mjs']
        subprocess.run([jdk/'javac','-J-XX:ActiveProcessorCount=2','-J-Duser.language=en','--release','8',
                        '-encoding','UTF-8','-d',scratch,*files],check=True)
        subprocess.run([jdk/'java','-XX:ActiveProcessorCount=2','-cp',scratch,*args],cwd=scratch,check=True,timeout=25)
subprocess.run([sys.executable,'-B',root/'dinner/demo.py'],check=True)
