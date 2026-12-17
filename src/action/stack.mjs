import * as T from 'three'
import {group,box,cut,rod,oval,wire,spindle,screw,bearing,link} from './workshop.mjs'
import {turn,around,sub,W,R,restJack,jackLength,button,capstan,roller,radius} from './linkage.mjs'
const {cos,sin,PI}=Math

// The frame is sectioned at both sides of the isolated action. Show the
// maple plugs inside the brass tubes and the fluting on each circumference.
function rail(g,m,x,y,r,width) {
  const a=group(g,'Fluted brass rail',x,y)
  const outline=Array.from({length:128},(_,i)=>{
    const t=i*PI/64, rr=r*(1+.058*cos(8*t))
    return [rr*cos(t),rr*sin(t)]
  })
  cut(a,m.brass,outline,width,0,.14)
  for(const [radius,mat,extra] of [[r*.86,m.bronze,.05],[r*.79,m.end,.10],[r*.75,m.maple,.16]]){
    rod(a,mat,[0,0,-width*.5-extra],[0,0,width*.5+extra],radius,radius,48)
  }
}
function thread(parent,m,x,y,z,r,count) {
  rod(parent,m.iron,[x,y-.7,z],[x,y+count*.73,z],r*.83)
  for(let j=0;j<count;j++)rod(parent,m.silver,[x,y+j*.73,z],[x,y+j*.73+.38,z],r,r*.89,16)
}
export function frameRails(g,m) {
  rail(g,m,306,134,7.5,27)
  rail(g,m,296,111,6.17,26)
  rail(g,m,413,54,7.28,27)
  cut(g,m.crimson,[[299.2,138.1],[301.02,140.2],[303.3,141.54],[306,141.98],[308.7,141.54],
    [310.98,140.2],[312.8,138.1],[313.33,138.53],[311.31,140.89],[309,142.18],[306,142.66],
    [303,142.18],[300.69,140.89],[298.67,138.53]],26.9,0,.05)
  cut(g,m.maple,[[296,141.9],[301.7,141.9],[306,142.94],[310.3,141.9],[312,141.9],[316,138],[330,138],[330,145],[319,147.33],[296,147.33]],11.43,0,.39)
  cut(g,m.maple,[[323,138.53],[333.42,138.53],[335,140],[335,144.44],[327.8,145.78],[323,145.78]],6.22,0,.28)
  screw(g,m,306,148,0,3.42,0)
  thread(g,m,327,134.29,0,1.26,19)
  spindle(g,m.iron,327,133.25,0,[[0,0],[1.58,0],[1.96,.37],[1.96,1.44],[.92,1.64],[0,1.64]])
  screw(g,m,327,148.46,0,1.43,0)
  // Let-off button and forked eye screw passing through the regulating rail.
  const dolly=group(g,'Let-off button',...button)
  dolly.rotation.z=.31
  spindle(dolly,m.maple,0,.63,0,[[0,.2],[4.65,.2],[4.65,4.53],[3.9,5.1],[0,5.1]])
  rod(dolly,m.crimson,[0,-.18,0],[0,.98,0],4.6)
  rod(dolly,m.silver,[0,4.62,0],[0,34.6,0],1.06)
  thread(dolly,m,0,8,0,1.24,9)
  wire(dolly,m.silver,Array.from({length:21},(_,i)=>{
    const a=i*PI/10
    return [2.02*sin(a),36.33-2.02*cos(a),0]
  }),.72)
  const block=group(g,'Regulating rail',296,111)
  block.rotation.z=.31
  box(block,m.brass,7.2,0,0,6.3,10.2,21,.57)
  box(block,m.end,7.2,0,0,5.77,9.46,21.38,.3)
  // Flange supporting the rear of the wippen.
  cut(g,m.maple,[[404,59.47],[426,59.47],[426,69.52],[417.77,69.52],[417.77,65],[404,65]],11.5,0,.24)
  for(const z of [-4.87,4.87])cut(g,m.maple,[[417.82,64.7],[426,64.7],[426,76.7],[424.7,79],[419.48,79],[417.82,77.2]],2.44,z,.25)
  screw(g,m,411,65.69,0,2.62,0)
}

export function stack(frame,w,jack,rep,m) {
  // The support is mortised to accept the fly and the centre pin flange.
  cut(w,m.maple,[[327.85,70],[343,69.6],[354,68],[355,62],[369,62],[369.3,68.8],
    [374.1,70.1],[390,70.6],[413.6,69.74],[417.7,73.45],[417.7,78.8],[403,79.4],
    [384,81.01],[380.71,82.2],[372.11,82.2],[370.6,79.7],[337.72,78.3],[328.25,78.3]],11.48,0,.42)
  cut(w,m.maple,[[413,70.5],[424.1,70.5],[426,73],[426,77.6],[423.58,79.8],[413,78.5]],6.7,0,.3)
  for(const z of [-4.17,4.17])cut(w,m.maple,[[316.2,71.4],[319,69.62],[331,69.62],[331,78.5],[318,78.5],[316.2,77.6]],2.95,z,.3)
  const x=capstan[0]
  box(w,m.maple,x,65.5,0,16.4,7.5,11.44,.52)
  box(w,m.white,x,60.19,0,17.1,3.14,11.16,.78)
  box(w,m.leather,x,58.53,0,17.51,1.1,11.59,.27)
  bearing(w,m,...W,12.4,1.17)
  // Concert style repetition support, forked around the balancier.
  for(const z of [-4.05,4.05])cut(w,m.fly,[[372.4,80],[379.64,80],[379.64,105.64],[378.1,107.71],[374.01,107.71],[372.55,106.47]],2.67,z,.35)
  box(w,m.maple,376,89,0,7.2,16.5,10.6,.32)
  for(const s of [-1,1])rod(w,m.wine,[...R,s*5.36],[...R,s*5.56],2.04)
  bearing(w,m,...R,11.12,1.1)
  // Spring grub and rear stop. The hammer pad is just clear of the shank
  // at rest. Its face follows the unexcited shank's slope.
  const pad=group(w,'Shank rest',410.1,97.1)
  pad.rotation.z=-.351
  box(pad,m.maple,5.29,-10.2,0,7.2,15.73,10.19,.61)
  box(pad,m.crimson,3.22,-2.87,0,10.06,2.54,11.12,.49)
  cut(pad,m.white,[[-1.88,-1.32],[7.02,-1.32],[7.87,.41],[7.87,9.34],[6.04,11.22],
    [-6.04,11.22],[-7.87,9.34],[-7.87,3.81]],11.2,0,.53)
  box(pad,m.white,0,10.32,0,16.56,2.22,11.38,.81)
  box(w,m.crimson,400,79.89,0,10.28,1.53,10.71,.28)
  // The button lifts with the threaded screw, leaving its cloth seat on
  // the wippen. At rest the two cloth faces meet.
  thread(rep,m,400,85.94,0,1.16,5)
  rod(rep,m.crimson,[400,80.65,0],[400,82.59,0],4.38)
  rod(rep,m.maple,[400,82.59,0],[400,86,0],4.29)
  // Split the full length rail of the repetition lever around the jack.
  const shelf=roller(0)[1]-radius
  const lever=[[323,124.16],[352.8,124.16],[365,116.92],[370.8,111.64],[369.23,105.73],
    [363.4,110.14],[347.43,118.7],[324.47,118.7],[321.89,120.81]]
  for(const z of [-4.21,4.21])cut(rep,m.hornbeam,lever,2.8,z,.2)
  // Undercut the front bridge to clear the leaning jack at aftertouch.
  cut(rep,m.hornbeam,[[322.92,124.16],[331.73,124.16],[329.85,118.64],[324.2,118.64],[321.97,120.81]],7)
  // The blue working surface turns around the closed end of the slot.
  // Keep its bearing height at the roller and leave the jack free to trip.
  cut(rep,m.hornbeam,[[349.8,117.57],[357.61,113.83],[357.61,121.33],[352.67,124.16],[349.8,124.16]],5.86,0,.15)
  const deck=group(rep,'Balancier slot',0,shelf-.1)
  deck.rotation.x=-PI/2
  const u=new T.Shape()
  u.moveTo(330.9,-5.56)
  u.lineTo(352.74,-5.56);u.lineTo(352.74,5.56);u.lineTo(330.9,5.56)
  u.lineTo(330.9,2.84);u.lineTo(346.97,2.84)
  u.absarc(346.97,0,2.84,PI/2,-PI/2,true)
  u.lineTo(330.9,-2.84);u.closePath()
  const lip=new T.Shape()
  lip.moveTo(346.97,2.84);lip.absarc(346.97,0,2.84,PI/2,-PI/2,true)
  lip.lineTo(350,-2.84);lip.lineTo(350,2.84);lip.closePath()
  cut(deck,m.hornbeam,lip,5.31,-2.735,.08)
  cut(deck,m.emralon,u,.2,0,.05)
  box(rep,m.crimson,327,125.12,0,9.04,1.64,8.89,.29)
  box(rep,m.hide,327,126.36,0,9.12,1.05,9,.29)
  cut(rep,m.hornbeam,[[356.8,118.63],[369.86,112.1],[378.59,107.26],[400.76,95.37],
    [404.57,94.7],[404.52,88.27],[398.42,88.27],[380.98,97.27],[369.83,103.21],[356.8,112.23]],5.09,0,.28)
  for(const z of [-3.74,3.74])cut(rep,m.hornbeam,[[384,104.1],[403.73,94.32],[404.49,88.43],[399,88.27],[384,95.7]],3.39,z,.24)
  screw(rep,m,400,95.73,0,1.45,0)
  rod(rep,m.graphite,[400,89.24,0],[400,93.72,0],1.05)
  // The jack local y axis points from its moving pivot toward the roller.
  cut(jack,m.fly,[[-2.73,1.23],[-1.96,14.02],[-1.69,jackLength-1.1],[1.54,jackLength-1.1],
    [1.79,15],[3.08,2.29],[2.76,-2.69],[-2.22,-2.69]],4.65,0,.22)
  box(jack,m.emralon,0,jackLength-.73,0,3.78,1.46,4.96,.72)
  const arm=group(jack,'Tender')
  arm.rotation.z=-restJack
  cut(arm,m.maple,[[-12.61,2.67],[-10.48,3.57],[-5,.87],[2.3,2.89],[2.93,-2.86],[-1.13,-3.26],[-10.43,-.14],[-12.67,1.12]],5.16,0,.41)
  cut(arm,m.crimson,[[-10.57,3.37],[-9.79,4.7],[-4.82,1.97],[-5,.68]],5.24,0,.21)
  cut(arm,m.hide,[[-13.4,3.22],[-10,4.99],[-8.3,4.05],[-8.61,3.21],[-10.23,3.9],[-12.72,2.57],[-12.92,1.4],[-10.34,.27],[-10.49,-.35],[-13.82,.77]],5.38,0,.16)
  for(const s of [-1,1])rod(arm,m.wine,[0,0,s*5.62],[0,0,s*5.81],1.97)
  bearing(arm,m,0,0,11.62,1.08)
  rod(arm,m.silver,[5.37,23.39,0],[26.22,21.33,0],.74)
  box(arm,m.graphite,4.84,23.44,0,2.82,2.18,2.18,.24).rotation.z=-.099
  for(let i=0;i<12;i++){
    const x=13.18+i*.82,y=22.61-.099*(x-13.18)
    rod(arm,m.silver,[x,y,0],[x+.44,y-.044,0],.89,.77,10)
  }
  // Turn the red face toward the stop. The stop's axis is tangent
  // to the felt at x=349.1, y=95.15 before the tender starts to trip.
  rod(arm,m.maple,[23.1,21.744,0],[26.2,21.437,0],4.65)
  rod(arm,m.crimson,[26.2,21.437,0],[29.1,21.15,0],4.74)
  rod(w,m.hornbeam,[348.97,78,0],[351.31,101.6,0],1.56)
  oval(w,m.hide,351.31,101,0,1.6,1.26,1.6)
  // Paired wires move around the repetition flange. The spring coil itself
  // lives in the support frame, and only its two free arms change length.
  const coil=[375.7,96.3]
  wire(w,m.spring,Array.from({length:97},(_,i)=>{
    const a=i/96*PI*10
    return [coil[0]+2.46*cos(a),coil[1]+2.46*sin(a),-2.98+i/96*5.96]
  }),.46,172)
  wire(w,m.spring,[[375.3,98.41,3.29],[365.3,102.12,3.63],[356.99,100,3.74],[349,90.36,4.86],[342.5,84.76,3.92]],.43)
  const lower=link(frame,m.spring,.43),upper=link(frame,m.spring,.43)
  return state=>{
    const a=around([342.5,84.76],W,state.w)
    const b=turn([1.4,13.7],state.jack,state.jackPin)
    lower([...a,3.92],[...b,1.94])
    const c=around([375.48,98.6],W,state.w)
    const d=turn(sub([356.99,113.6],R),state.rep,state.repPin)
    upper([...c,-3.14],[...d,-1.84])
  }
}
