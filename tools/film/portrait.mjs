import {title} from './timeline.mjs'
// Independent 4:5 composition. Change the projection before rendering so
// the action, ribs and plate remain fully detailed in a narrow field.
import {smooth} from './cameras.mjs'
import {fan,type,dim} from './titles.mjs'

export function reframe(shot){
  const v=shot.pose,u=shot.u
  let factor=1.12,up=.018,x=0
  switch(shot.index){
    case 0:factor=1.423+.253*smooth(u/.4);up=-.093;x=.095*(1-smooth(u/.53))-.033*smooth((u-.53)/.47);break
    case 1:factor=1.1;up=.04;break
    case 2:factor=1.51;up=.054;break
    case 3:factor=1.74-.235*smooth(u);up=-.01;v[9]-=70;break
    case 4:factor=1.09;break
    case 5:factor=1.12;break
    case 6:factor=1.17;v[9]-=17;break
    case 7:factor=1.57;up=-.037;x=.036;v[9]-=38+14*smooth(u);break
    case 8:factor=1.08;break
    case 9:factor=1.27;break
    case 10:factor=1.22;break
    case 11:factor=1.77;up=.012;x=-.034;v[9]+=12;break
    case 12:factor=1.86;up=.244;x=.012;break
    case 13:factor=1.55-.20*smooth((u-.5)/.5);up=.055;break
    case 14:factor=1.09;break
    case 15:factor=1.53;up=-.037;break
  }
  v[6]=360/Math.PI*Math.atan(factor*Math.tan(v[6]*Math.PI/360))
  v[7]=x;shot.up=up
  return shot
}
const ivory='#fff7e9',gold='#f4ce8e',sand='#ece1d3'
const captions={
  1:['CLAUDE DEBUSSY','Clair de lune'],
  2:['OPEN GRAND','88 keys. 243 strings.'],
  4:['STRING PHYSICS','One note sets other','strings ringing.'],
  6:['BELOW THE CASE','17 ribs shape the sound.'],
  8:['J. S. BACH','Fugue in C minor, BWV 847'],
  10:['DAMPERS','71 dampers. One pedal.'],
  13:['INTERACTIVE 3D','Bring your own MIDI.']
}
function logotype(c,y){
  c.font='136px filmserif';c.letterSpacing='-4px'
  const first=c.measureText('Open').width
  c.font='136px filmitalic';c.letterSpacing='-3px'
  const left=540-(first+24+c.measureText('Grand').width)/2
  c.textAlign='left'
  type(c,'Open',136,left,y,'serif',ivory,-4)
  type(c,'Grand',136,left+first+24,y,'italic',gold,-3)
  c.textAlign='center'
}
export function portraitTitles(c,t,s,board){
  const {index:i,start,end}=s
  const age=t-start,rest=end-t
  c.save()
  c.scale(c.canvas.width/1080,c.canvas.height/1350)
  c.textAlign='center'
  if(i===0||i===15){
    const intro=i===0
    const on=smooth((age-.14)/.56),off=intro?smooth((rest-.06)/.48):1
    dim(c,'rgba(8,6,5,.84)',0,0,0,445,off*.78)
    c.globalAlpha=on*off
    fan(c,496,63,88,age)
    logotype(c,234+18*(1-on))
    c.globalAlpha=off*smooth((age-.48)/.56)
    type(c,intro?title:'Play it in your browser.',47,540,317,'sans',sand,-.42)
    if(!intro){
      dim(c,'rgba(8,6,5,.8)',0,1350,0,1054,off*.68)
      type(c,'github.com/o-zhu/open_grand',40,540,1164,'sans',gold,.1)
      type(c,'OPEN SOURCE   /   MIT CODE',27,540,1233,'sans',sand,3.7)
    }
  }else if(i===7){
    const a=smooth((age-.17)/.46)*smooth((rest-.05)/.46)
    dim(c,'rgba(9,7,6,.94)',0,0,0,392,a*.82)
    c.globalAlpha=a
    type(c,'SOUNDBOARD',30,540,132,'sans',gold,5)
    type(c,'176 modes of vibration',85,540,235,'serif',ivory,-1.1)
  }else if(i===12){
    dim(c,'rgba(9,7,6,.94)',0,1350,0,638,.72)
    type(c,'Live soundboard',69,540,715,'serif',ivory,-.8)
    const w=755
    c.drawImage(board,540-w/2,741,w,w*.68)
    const bar=c.createLinearGradient(410,0,670,0)
    const colors=['#22506a','#2caaaa','#e3a44b','#ffe0a1','#fff9dc']
    colors.forEach((v,i)=>bar.addColorStop(i/4,v))
    c.fillStyle=bar;c.fillRect(410,1279,260,5)
    type(c,'Quiet',29,336,1291,'sans',sand)
    type(c,'Strong',29,747,1291,'sans',sand)
  }else if(captions[i]){
    const [label,line,line2]=captions[i]
    const a=smooth(age/.28)*smooth((rest-.03)/.34)*(i===13?smooth((4.74-age)/.72):1)
    dim(c,'rgba(8,6,5,.99)',0,1350,0,line2?653:810,a)
    c.globalAlpha=a
    c.textAlign='left'
    const y=1212+11*(1-a),style=i===1||i===8?'italic':'serif'
    type(c,label,31,73,y-(line2?170:94),'sans',gold,4.2)
    type(c,line,i===8?77:84,72,y-(line2?77:0),style,ivory,-1.4)
    if(line2)type(c,line2,84,72,y,style,ivory,-1.4)
  }
  c.restore()
}
