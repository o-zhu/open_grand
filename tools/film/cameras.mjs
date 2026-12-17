// Poses are eye, aim, vertical field of view, film shift, lens radius and roll.
// Units are metres, degrees and fractions of the film gate. Positive shift
// puts the target on the right. A polar rail moves about a fixed assembly.
import {duration,pivot,fps} from './timeline.mjs'
export const clamp=x=>Math.min(1,Math.max(0,x))
export const smooth=x=>clamp(x)**2*(3-2*clamp(x))
const curve=x=>clamp(x)**3*(10+clamp(x)*(-15+6*clamp(x)))
const radians=a=>a*Math.PI/180
const mix=(a,b,u)=>a+(b-a)*u
const lerp=(a,b,u)=>a.map((x,i)=>mix(x,b[i],u))
const cart=(a,b)=>u=>lerp(a,b,u)
const orbit=(a,b)=>u=>{
  const [az,el,r,x,y,z,...lens]=lerp(a,b,u),radius=r*Math.cos(radians(el))
  return [x+radius*Math.sin(radians(az)),y+r*Math.sin(radians(el)),z+radius*Math.cos(radians(az)),x,y,z,...lens]
}
const shot=(time,view,pose,extra={})=>({time,view,pose,...extra})
const backoff=u=>.64*u+.36*smooth(u)
export const cuts=[
  shot(0,'exploded',u=>{
    const open=curve(u/.5)
    const v=1-(1-u)**1.42
    // Hold the bearings in frame as the damper bank rises.
    const az=-53+44*v, el=20.4-6*v
    const pos=[az,el,8.6+2.75*open+.24*u,1.28-.64*open,.638+.586*open,-.11,15.95+.84*open,.083+.051*open,0,-1.6*(1-v)]
    return orbit(pos,pos)(0)
  },{separation:u=>.033+.967*curve((u+.047)/.522),speed:u=>u}),
  shot(5.55,'keys',cart([-.294,.932,.405,.14,.767,.076,22.4,0,.0027,5],
                         [-.326,.995,.458,.14,.766,.165,23.5,0,.002,1])),
  shot(8.35,'grand',orbit([-63,8.9,9.18,1.02,.815,-.175,15.65,.074,0,0],
                            [-20,16.3,9.52,1.15,.809,-.095,15.0,.059,0,0])),
  shot(11.95,'plate',orbit([13,73,2.69,1.306,.874,-.05,36.4,.006,0,-3],
                            [-9,52,2.12,1.315,.875,.02,34.8,.002,.0015,6])),
  shot(14.55,'strings',cart([2.185,1.335,.649,1.12,.864,.05,22.5,0,.003,3],
                              [1.665,1.486,.401,.831,.856,-.236,22.55,0,.004,-5])),
  shot(16.95,'keys',cart([-.272,1.025,-.100,.147,.775,.115,25.1,0,.003,0],
                           [-.198,.962,-.066,.147,.774,.062,23.4,0,.002,2])),
  shot(18.60,'underside',orbit([77,-58,2.26,1.45,.626,-.087,38.5,0,.0015,4],
                                [15,-36,2.66,1.34,.57,-.083,35.8,0,0,-1])),
  shot(22.10,'panel',orbit([24,38,3.15,1.68,.794,-.046,34.3,.134,.001,3],
                            [2,69,3.72,1.59,.786,-.03,31.5,.135,0,0]),
       {field:u=>smooth((u-.01)/.11)}),
  shot(pivot,'keys',cart([-.19,.931,-.165,.115,.756,.098,26.3,0,.0019,1],
                           [-.291,1.069,-.018,.128,.759,.082,26.5,0,.002,-3])),
  shot(33.10,'hammers',cart([.269,.952,.403,.581,.816,.069,26,0,.0022,1],
                              [.304,.956,.475,.565,.816,.142,24,0,.0022,-2])),
  shot(34.65,'dampers',cart([.86,1.074,.179,.623,.88,.020,24.7,0,.0017,1],
                             [.828,1.086,.414,.6,.886,.168,25.5,0,.002,0])),
  shot(37.75,'regulation',cart([-.470,1.11,1.657,.34,.741,.126,26.8,0,.001,0],
                                [-1.013,1.39,1.126,.355,.728,.136,29.4,0,.0006,1])),
  shot(39.00,'live',orbit([-55,12,6.28,1.005,.783,-.162,27.5,-.237,0,0],
                          [-31,23,6.71,1.093,.77,-.122,26.5,-.237,0,0])),
  shot(44.60,'exploded',orbit([-18,10.5,11.26,.654,1.208,-.137,16.53,.053,0,0],
                               [-73,16.5,10.53,.659,1.198,-.143,17.4,.045,0,0]),
       {separation:u=>1-curve((u-.586)/.4),field:u=>1-smooth(u/.42)}),
  shot(52.50,'keys',cart([-.271,.96,.155,.11,.761,-.036,29.5,0,.0025,-2],
                          [-.39,.96,.233,.102,.758,.003,32.5,0,.003,0])),
  shot(3332/fps,'grand',orbit([-29.7,14.4,9.71,1.075,.786,-.122,15.6,.154,0,0],
                             [-47,10.8,10.02,1.034,.772,-.158,15.15,.152,0,0]),
       {speed:u=>1-(1-u)**2.3})
]
export function at(time){
  const index=Math.max(0,cuts.findLastIndex(c=>c.time<=time))
  const c=cuts[index],end=cuts[index+1]?.time??duration,start=c.time
  const u=clamp((time-start)/(end-start))
  const pose=c.pose((c.speed||backoff)(u))
  if(index===13){
    const close=curve((u-.61)/.39)
    pose[1]-=.51*close;pose[4]-=.51*close
    pose[0]+=.49*close;pose[3]+=.49*close
    pose[6]-=5.32*close;pose[7]+=.026*close
  }
  return {view:c.view,index,pose,start,end,u,field:c.field?.(u)||0,separation:c.separation?.(u)??1}
}
