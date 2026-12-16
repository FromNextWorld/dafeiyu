"""Build an unsigned, aligned APK. No Gradle, device commands or signing keys."""
import os
import shutil
import subprocess
import tempfile
import zipfile
from pathlib import Path

root = Path(__file__).resolve().parent
app = root / 'app'
sdk = Path(os.environ['ANDROID_HOME'])
platform = Path(os.getenv('ANDROID_PLATFORM_JAR', sdk / 'platforms/android-34/android.jar'))
tools = Path(os.getenv('ANDROID_BUILD_TOOLS', sdk / 'build-tools/34.0.0'))
java = Path(os.environ['JAVA_HOME']) / 'bin'
out = root / 'build'
exe = '.exe' if os.name == 'nt' else ''
out.mkdir(exist_ok=True)

def run(executable, *args):
    def arg(a):
        return os.path.relpath(a,root) if isinstance(a,Path) and a.is_relative_to(root) else str(a)
    subprocess.run([str(executable)+exe, *map(arg, args)], cwd=root, check=True)

with tempfile.TemporaryDirectory(dir=out) as stage:
    temp = Path(stage)
    assets = temp / 'assets'
    shutil.copytree(app / 'assets', assets)
    shutil.copytree(root.parent / 'shared/live2d', assets / 'live2d')
    classes = temp / 'classes'
    classes.mkdir()
    run(tools/'aapt2','compile','--dir',app/'res','-o',temp/'res.zip')
    run(tools/'aapt2','link','-o',temp/'resources.apk','-I',platform,
        '--manifest',app/'AndroidManifest.xml','-A',assets,'--java',temp/'gen',temp/'res.zip')
    run(java/'javac','-J-XX:ActiveProcessorCount=2','-encoding','UTF-8','-J-Duser.language=en','--release','8',
        '-classpath',platform,'-d',classes,*sorted((app/'src').glob('*.java')),
        *sorted((temp/'gen').rglob('*.java')))
    with zipfile.ZipFile(temp/'classes.jar','w') as jar:
        for f in classes.rglob('*.class'):
            jar.write(f,f.relative_to(classes))
    run(java/'java','-XX:ActiveProcessorCount=2','-Xmx768m','-cp',tools/'lib/d8.jar',
        'com.android.tools.r8.D8','--release','--min-api','26','--lib',platform,
        '--output',temp,temp/'classes.jar')
    with zipfile.ZipFile(temp/'resources.apk') as resources, zipfile.ZipFile(temp/'unsigned.apk','w') as apk:
        for item in resources.infolist():
            apk.writestr(item.filename,resources.read(item),compress_type=item.compress_type)
        for f in temp.glob('classes*.dex'):
            apk.write(f, f.name)
        assert 'classes.dex' in apk.namelist()
    target = out / 'dafeiyu-unsigned.apk'
    run(tools/'zipalign','-f','4',temp/'unsigned.apk',target)
    run(tools/'zipalign','-c','4',target)
    print('Built android/build/dafeiyu-unsigned.apk')
