"""Render the factory sounds from the installed VST3, using the supplied MIDI file."""
from pathlib import Path
from pedalboard import load_plugin
from pedalboard.io import AudioFile
import mido, re, sys
import numpy as np

root=Path(__file__).resolve().parent
out=Path(sys.argv[1])
out.mkdir(exist_ok=True,parents=True)
path=Path(sys.argv[2]) if len(sys.argv)>2 else Path.home()/'Library/Audio/Plug-Ins/VST3/Open Grand.vst3'
plugin=load_plugin(str(path.resolve()))
timeline=[]
time=0
for m in mido.MidiFile(root/'Afterlight.mid'):
    time+=m.time
    if not m.is_meta: timeline.append((m.bytes(),time))
presets=re.findall(r'\{"([^"]+)",\s*\{([^}]+)\}\}',(root/'Editor.h').read_text())
assert len(presets)==6
for index,(name,values) in enumerate(presets,1):
    for key,v in zip(('voicing','concert_room','stereo_width','sustain_depth','output_db'),values.split(',')):
        setattr(plugin,key,float(v.replace('f','')))
    y=plugin(timeline,duration=22,sample_rate=48000,buffer_size=64)
    peak=np.max(abs(y))
    print(name,'peak dBFS',20*np.log10(peak))
    assert .001<peak<.99 and np.isfinite(y).all()
    # Common listening gain preserves relative dynamics across presets.
    with AudioFile(str(out/f'{index:02d} {name}.flac'),'w',48000,2,bit_depth=24) as f:
        assert peak*6<1
        f.write(y*6)
