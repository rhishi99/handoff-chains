import json, pathlib, sys, time
step=sys.argv[1]
start=time.monotonic_ns()
root=pathlib.Path('out')
expected={'a':'alpha\n','b':'beta\n','c':'alpha+beta\n'}
def read(k): return (root/(k+'.txt')).read_text()
def write(k):
    root.mkdir(exist_ok=True)
    (root/(k+'.txt')).write_text(expected[k])
    assert read(k)==expected[k]
if step in ('a','b'):
    time.sleep(0.15); write(step)
elif step=='c':
    assert read('a')==expected['a'] and read('b')==expected['b']
    time.sleep(0.15); write('c')
elif step=='verify':
    time.sleep(0.15)
    assert all(read(k)==v for k,v in expected.items())
else: raise ValueError(step)
record={'step':step,'start_ns':start,'end_ns':time.monotonic_ns(),'ok':True}
if step in ('a','b'):
    (root/(step+'-timing.json')).write_text(json.dumps(record)+'\n')
print(json.dumps(record),flush=True)
