import {title} from './timeline.mjs'
// Screen type is independent of the scene resolution and the lens.
import {smooth} from './cameras.mjs'
const white='#fff7e9',gold='#f4ce8e',light='#efe5d6'
export function type(c,text,size,x,y,face='sans',color=white,spacing=0){
  c.font=size+'px film'+face
  c.letterSpacing=spacing+'px'
  c.fillStyle=color
  c.fillText(text,x,y)
  return c.measureText(text).width
}
export function fan(c,x,y,w,t){
  c.save();c.translate(x,y);c.scale(w/62,w/62)
  c.strokeStyle=gold;c.lineCap='round';c.lineWidth=1.3
  for(const [j,[a,b]] of [[37,3],[48,7],[55,15],[59,25],[60,35]].entries()){
    const u=smooth(2.6*t-.13*j)
    c.beginPath();c.moveTo(3,35);c.lineTo(3+u*(a-3),35+u*(b-35));c.stroke()
  }
  c.restore()
}
export function dim(c,color,x0,y0,x1,y1,a){
  const g=c.createLinearGradient(x0,y0,x1,y1)
  g.addColorStop(0,color);g.addColorStop(1,'rgba(7,6,5,0)')
  c.save();c.globalAlpha*=a;c.fillStyle=g;c.fillRect(0,0,1920,1350);c.restore()
}
function caption(c,small,large,anchor=0,italic=false){
  const x=anchor?1812:108
  c.textAlign=anchor?'right':'left'
  type(c,small,27,x,910,'sans',gold,3.65)
  type(c,large,62,x-1,977,italic?'italic':'serif',white,-.55)
}
export function titles(c,t,shot,board){
  const {index:u,start,end}=shot
  const age=t-start,rest=end-t
  // Same pixel grid for all exports. Leave room for playback controls.
  c.save()
  c.scale(c.canvas.width/1920,c.canvas.height/1080)
  if(shot.view==='live'){
    c.save()
    dim(c,'rgba(15,13,12,.96)',1920,0,1015,0,.57)
    const x=1435,y=548,w=833
    c.drawImage(board,x-w/2,y-w*.34,w,w*.68)
    c.textAlign='center'
    type(c,'Live soundboard',64,x,201,'serif',white,-1)
    const colors=['#22506a','#2caaaa','#e3a44b','#ffe0a1','#fff9dc']
    const bar=c.createLinearGradient(x-125,0,x+125,0)
    colors.forEach((c,i)=>bar.addColorStop(i/4,c))
    c.fillStyle=bar;c.fillRect(x-125,900,250,4)
    type(c,'Quiet',26,x-185,911,'sans',light)
    type(c,'Strong',26,x+190,911,'sans',light)
    c.restore()
  }
  if(u===0||u===15){
    const intro=u===0
    const enter=intro?smooth((age-.52)/.65):smooth(age/.64)
    const out=intro?smooth((rest-.06)/.51):1
    const a=out*enter
    dim(c,'rgba(8,6,5,.86)',0,0,807,0,a*.94)
    c.globalAlpha=a
    const x=111,y=(intro?358:555)+18*(1-enter)
    fan(c,x,y-151,77,age-(intro?.45:0))
    c.save()
    c.beginPath();c.rect(x-9,y-105,705,153);c.clip()
    const last=type(c,'Open',intro?108:120,x-4,y+26*(1-enter),'serif',white,-4)
    type(c,'Grand',intro?108:120,x+last+17,y+41*(1-enter),'italic',gold,-3)
    c.restore()
    c.globalAlpha=out*smooth((age-(intro?.99:.37))/.63)
    if(intro){
      type(c,title,36,x+1,y+79,'sans',light,-.2)
    }else{
      type(c,'Play it in your browser.',37,x,y+76,'sans',light,-.2)
      type(c,'github.com/o-zhu/open_grand',30,x,y+135,'sans',gold,.2)
      type(c,'OPEN SOURCE   /   MIT CODE',24,x,y+201,'sans','#dccab0',3.2)
    }
  }
  const caps={
    1:['CLAUDE DEBUSSY','Clair de lune',0,true],
    2:['OPEN GRAND','88 keys. 243 strings.'],
    4:['STRING PHYSICS','One note sets other strings ringing.'],
    6:['BELOW THE CASE','17 ribs shape the sound.'],
    8:['J. S. BACH','Fugue in C minor, BWV 847',0,true],
    10:['DAMPERS','71 dampers. One pedal.'],
    13:['INTERACTIVE 3D','Bring your own MIDI.']
  }
  if(caps[u]){
    const a=smooth(age/.30)*smooth((rest-.022)/.31)*(u===13?smooth((4.72-age)/.72):1)
    dim(c,'rgba(7,5,4,.96)',0,1080,0,644,a*.96)
    c.globalAlpha=a
    c.translate(0,10*(1-a))
    caption(c,...caps[u])
  }
  if(u===7){
    const a=smooth((age-.41)/.48)*smooth((rest-.05)/.47)
    dim(c,'rgba(10,7,6,.82)',0,0,650,0,a*.77)
    c.globalAlpha=a
    type(c,'SOUNDBOARD',26,108,419,'sans',gold,4.2)
    type(c,'176 modes',76,107,510,'serif',white,-1)
    type(c,'of vibration',76,107,582,'italic',white,-1.3)
  }
  c.restore()
}
