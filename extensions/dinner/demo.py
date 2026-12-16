"""Synthetic draft exercise. A failed or discarded take never enters the journal."""
from pathlib import Path
import secrets
import tempfile

import vault
from takes import Session

def demo():
    with tempfile.TemporaryDirectory() as d:
        vault.LAB = Path(d).resolve()
        trial = Session(secrets.token_hex(32),'fixture',clock=lambda: 2*3600)  # 10 am, UTC+8
        def request(op, step, **args):
            return trial.request(op, dict(runId=trial.run,epoch=trial.epoch,takeId='local',
                                         requestId=secrets.token_hex(12),step=step,**args))
        assert request('start',0)['state']=='DRAFT'
        chosen=set()
        for step in (1,3):
            action=request('step',step)
            bowl=action['bowlId']
            assert action['action']=='CHOOSE' and bowl not in chosen
            chosen.add(bowl)
            assert trial.lookup(action['audioId']).startswith(b'RIFF')
            assert request('step',step+1,bowlId=bowl,dug=True)['action']=='REVEAL'
        assert request('step',5)['state']=='READY'
        assert request('ng',5)['state']=='NG'
        assert not trial.db.receipt('local')
        print('合成音模拟通过，两次选择、揭晓、收尾与废片丢弃完成。')

if __name__=='__main__':
    demo()
