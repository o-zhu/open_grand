"""Optional independent VST3 host. Run with uv run --with pedalboard,numpy,mido test_vst.py."""
import sys
from pathlib import Path
import numpy as np
from mido import Message
from pedalboard import load_plugin

path = Path(sys.argv[1]) if len(sys.argv)>1 else Path.home()/'Library/Audio/Plug-Ins/VST3/Open Grand.vst3'
p=load_plugin(str(path.resolve()))
assert {'output_db','voicing','concert_room','stereo_width','sustain_depth','touch'} <= set(p.parameters)

def phrase(rate, block, pitch=60, velocity=96, controls=()):
    events=[Message('control_change',control=k,value=v) for k,v in controls]
    events.extend([Message('note_on',note=pitch,velocity=velocity,time=37/rate),
                   Message('note_off',note=pitch,time=.11)])
    a=p(events,duration=.55,sample_rate=rate,buffer_size=block)
    assert np.isfinite(a).all() and abs(a).max()<=.986 and not a[:,:36].any()
    return a

for rate in (44100,48000,96000):
    for block in (32,64,257):
        a=phrase(rate,block)
        first=np.flatnonzero(abs(a).max(axis=0)>1.e-6)[0]
        print(rate,block,'C4 onset',first,'requested 37')
        assert 37<=first<=45 and np.any(a[0]!=a[1])
p.concert_room=0
p.stereo_width=0
dry=phrase(48000,64)
assert np.array_equal(dry[0],dry[1])
p.stereo_width=100
def energy(controls):
    a=phrase(48000,64,controls=controls)[:,18000:]
    return float(np.mean(a*a))
assert energy([(64,127)])>energy([])*5
assert energy([(67,127)])<energy([])
assert np.max(abs(phrase(48000,64,20)))==0
assert np.max(abs(phrase(48000,64,109)))==0
for k in range(21,109):
    a=phrase(48000,128,k)
    assert np.max(abs(a))>1e-5,k
print('PASS VST3 timing, stereo, mono, damper, soft pedal, 88 keys and boundaries')
