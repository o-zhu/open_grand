"""Single-page publication graphic. Requires Python, reportlab, fontTools, numpy, pypdf and Poppler."""
from pathlib import Path
import io, csv, subprocess, os, sys
import numpy as np
from reportlab.pdfgen.canvas import Canvas
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfbase import pdfmetrics as fm
from reportlab.lib.colors import HexColor as col
from fontTools.ttLib import TTFont as Font
from pypdf import PdfReader
here=Path(__file__).resolve().parent
root=here/'../../node_modules/@fontsource'
for name,face,weight in [('Regular','outfit',400),('Bold','outfit',600),('Serif','eb-garamond',400)]:
    font=Font(root/face/'files'/f'{face}-latin-{weight}-normal.woff')
    # Use one reproducible conversion time, in OpenType seconds since 1904.
    font.recalcTimestamp=False
    font['head'].modified=1797645900+2082844800
    font.flavor=None
    stream=io.BytesIO()
    font.save(stream)
    fm.registerFont(TTFont(name,io.BytesIO(stream.getvalue())))
def read(p):
    with open(here/p) as f:
        rows={(int(r['key']),int(r['v'])):r for r in csv.DictReader(f)}
        assert len(rows)==440
        return rows
vel=[115,91,68,44,18]
def table(data,field):
    a=np.abs([[float(data[(m,v)][field]) for m in range(21,109)] for v in vel])
    assert np.isfinite(a).all()
    return a
keys=read('keys.csv')
attack=table(keys,'attack_db')
held=table(keys,'late_db')
spectral=table(keys,'spectrum')
pedals=read('pedals.csv')
release=table(pedals,'delta2')
assert all(int(r['damped'])==int(m<=91) for (m,v),r in pedals.items())
with (here/'gestures.csv').open() as f:
    wider=list(csv.DictReader(f))
assert len(wider)==8216
errors=np.abs([[float(r[f'delta{i}']) for i in range(3)] for r in wider])
assert np.isfinite(errors).all()
W=792;H=990
out=Path(sys.argv[1]).resolve() if len(sys.argv)>1 else here/'../../outputs/lune'
out.mkdir(parents=True,exist_ok=True)
path=str(out/'Lune-Physical-fit')
# Keep the original measurement timestamp across checkouts.
os.environ.setdefault('SOURCE_DATE_EPOCH','1797645900')
c=Canvas(path+'.pdf',pagesize=(W,H),invariant=True,pageCompression=1)
c.setTitle('Open Grand | Lune Physical fit across 88 piano keys')
c.setAuthor('Open Grand')
c.setCreator('Open Grand')
c.setSubject('Dry stereo comparison of attack, sustain and pedal release at five MIDI velocities')
ink='#182c2f'; muted='#43585b';paper='#FAF9F5';gold='#EFCC88';line='#C6CDC8';white='#FFFFFF';accent='#155958'
def rect(x,y,w,h,color):
    c.setFillColor(col(color))
    c.rect(x,H-y-h,w,h,stroke=0,fill=1)
def rule(x,y,x1,y1,color=line,width=.8):
    c.setStrokeColor(col(color))
    c.setLineWidth(width)
    c.line(x,H-y,x1,H-y1)
def text(x,y,s,size=14,face='Regular',color=ink,align='l',cap=None):
    w=fm.stringWidth(s,face,size)
    if cap is not None: assert w<=cap, (s,w,cap)
    x-={'l':0,'c':w*.5,'r':w}[align]
    assert x>=0 and x+w<W and 0<y<H, (x,y,w,s)
    c.setFillColor(col(color))
    c.setFont(face,size)
    c.drawString(x,H-y,s)
def stats(a):
    return np.percentile(a,[50,95,100])
for label,a in [('attack',attack),('held',held),('damped',release[:,:71]),('controls',release[:,71:])]: print(label,stats(a))
rect(0,0,W,H,paper)
rect(0,0,W,153,ink)
for u,v in [(37,3),(48,7),(55,15),(59,25),(60,35)]:rule(34,43,34+(u-3)*.61,43+(v-35)*.61,gold,1.1)
text(81,43,'Open Grand',23,'Serif',white)
text(758,41,'88 KEYS    /    5 VELOCITIES    /    440 TESTS PER PHASE',13,'Bold',gold,'r')
text(32,99,'Lune Physical',56,'Serif',white)
text(34,132,'How closely does a sample-free piano match Lune II Live?',21,'Regular',white)
text(34,184,'Absolute level error in dB',18,'Bold')
text(758,184,'The color scale magnifies small errors at the calibration points.',14,'Regular',muted,'r')
palette=['#e1ebe7','#b1d7cd','#65b6ac','#288982','#145768','#1b3248','#d86632','#872b0c']
edges=[.000005,.00001,.00002,.00004,.00006,.0001,.00012]
for i,color in enumerate(palette):
    rect(34+90.5*i,197,90.5,13,color)
for i,label in enumerate(['0','0.000005','0.00001','0.00002','0.00004','0.00006','0.0001','0.00012']):
    x=34+i*90.5
    if i:rule(x,197,x,210,paper,.7)
    rule(x,210,x,213,muted,.8)
    text(x,226,label,12,'Bold',muted,'c')
text(755,226,'dB',12,'Bold',muted,'r')
# A chromatic strip keeps every key, including the accidentals, equally wide.
x0=78;dx=680/88
def xkey(m):return x0+(m-21+.5)*dx
for m in range(21,109):
    x=xkey(m)
    black=m%12 in {1,3,6,8,10}
    rect(x-dx/2,234,dx-.3,17,'#D3DAD4')
    if black:rect(x-dx/2+.05,234,dx-.45,12.5,ink)
    if m==21 or m%12==0:
        text(x,268,'A0' if m==21 else 'C'+str(m//12-1),12,'Bold',muted,'c')
text(34,247,'Key',13,'Bold',muted)
def panel(top,title,caption,a,cut=False):
    rule(34,top,758,top)
    text(34,top+32,title,26,'Serif')
    text(34,top+54,caption,13.4,'Regular',muted,cap=434)
    for i,(num,label) in enumerate(zip(stats(a[:,:71] if cut else a),('MEDIAN','95TH PERCENTILE','MAXIMUM'))):
        x=552+i*103
        text(x,top+24,label,10.2,'Bold',muted,'r')
        text(x,top+51,f'{num:.6f}',16,'Bold',accent,'r')
    start=top+66
    h=12.4
    for i,v in enumerate(vel):
        text(64,start+i*h+10,str(v),11.5,'Bold',muted,'r')
        for j,z in enumerate(a[i]):
            rect(x0+j*dx,start+i*h,dx-.45,h-.65,palette[np.searchsorted(edges,z,side='right')])
    for m in range(24,109,12):
        xx=xkey(m)-dx*.5
        rule(xx,start,xx,start+5*h-.65,paper,1.1)
    positions=[21,24,36,48,60,72,84,96,108]
    for m in positions:
        text(xkey(m),start+5*h+14,'A0' if m==21 else 'C'+str(m//12-1),11.5,'Bold',muted,'c')
    if cut:
        sep=x0+71*dx
        rule(sep,start-3,sep,start+h*5+2,paper,4)
        rule(sep,start-3,sep,start+h*5+2,ink,1.6)
        for a,b,name in [(x0,sep-3,'71 damped keys  /  355 strikes'),(sep+3,758,'17 open keys')]:
            rule(a,start+5*h+23,b,start+5*h+23,muted)
            text((a+b)/2,start+5*h+39,name,12,'Bold',muted,'c')
panel(282,'Attack','First 35 ms after the strike',attack)
panel(440,'Held key','300 to 1,000 ms after the strike, with the key held down',held)
panel(598,'Pedal release','120–300 ms after lift. Statistics cover damped keys only.',release,True)
rule(34,783,758,783)
text(34,804,'Undamped controls',15,'Bold')
text(189,804,f'85 strikes    /    Median {stats(release[:,71:])[0]:.6f} dB    /    95th percentile {stats(release[:,71:])[1]:.6f} dB    /    Max {stats(release[:,71:])[2]:.6f} dB',13,'Regular',muted)
text(34,827,'Spectral similarity',15,'Bold')
text(189,827,f'Median {np.median(spectral):.5f}    /    Minimum {spectral.min():.5f}    /    First 400 ms, magnitude cosine (1 = match)',14,'Regular',muted,cap=570)
rect(34,840,724,43,'#E1EBE7')
text(44,858,'Pedal timing check',14,'Bold',accent)
text(195,858,f'{len(wider):,} gestures × 3 windows    /    {np.sum(errors<.25):,} of {errors.size:,} below 0.25 dB    /    Max {errors.max():.3f} dB',13.7,'Bold',accent,cap=548)
text(44,875,'Measured 0–40, 40–120 and 120–300 ms after lift. We reserved 2,640 gestures for the final check.',12.8,'Regular',muted,cap=700)
text(34,902,'Dry stereo RMS at 48 kHz. Each column is one key. Rows show MIDI velocity from loud (115) to soft (18).',13.2,'Regular',muted,cap=724)
text(34,919,'For the pedal panel, the key rose at 300 ms and sustain fell to 10% at 650 ms. Levels use the preceding 80 ms.',13.2,'Regular',muted,cap=724)
rule(34,930,758,930)
text(34,951,'Lune II Live uses edited bitKlavier Grand recordings by M. Wang, A. Villalta and D. Trueman (Princeton, CC BY 4.0).',12,'Regular',muted)
text(34,970,'github.com/o-zhu/open_grand',12.5,'Bold',accent)
text(758,970,'bitklavier.com/the-bitklavier-grand',12,'Regular',muted,'r')
c.linkURL('https://bitklavier.com/the-bitklavier-grand/',(538,14,758,32),relative=0)
c.linkURL('https://github.com/o-zhu/open_grand',(34,14,215,32),relative=0)
c.linkURL('https://creativecommons.org/licenses/by/4.0/',(34,34,758,50),relative=0)
c.showPage();c.save()
r=PdfReader(path+'.pdf')
assert len(r.pages)==1
assert all(s in r.pages[0].extract_text() for s in ['Lune Physical','Held key','Pedal release'])
subprocess.run(['pdftoppm','-singlefile','-png','-r','180',path+'.pdf',path],check=True)
