import * as T from 'three'
import {group,cut,box,rod,wire,screw} from './workshop.mjs'

// A single rear hanger beside the sectioned action. The front hanger is
// omitted to show the knuckle, escapement and the whole capstan line.
export function bracket(root,m) {
  const casting=group(root,'Bronze action bracket',0,0,-19.5)
  const s=new T.Shape()
  s.moveTo(267,3)
  s.lineTo(267,10)
  s.lineTo(276,12)
  s.bezierCurveTo(279,24,294,48,294,63)
  s.bezierCurveTo(294,77,275,100,280,124)
  s.bezierCurveTo(284,145,297,149,311,146)
  s.bezierCurveTo(323,142,321,130,313,125)
  s.bezierCurveTo(307,122,307,116,308,111)
  s.bezierCurveTo(308,101,294,101,302,80)
  s.lineTo(311,62)
  s.bezierCurveTo(336,67,353,63,363,63)
  s.bezierCurveTo(387,63,399,67,409,67)
  s.bezierCurveTo(424,68,428,56,424,48)
  s.bezierCurveTo(421,41,434,23,441,13)
  s.lineTo(448,12)
  s.lineTo(448,3)
  s.lineTo(425,3)
  s.bezierCurveTo(413,37,390,51,358,51)
  s.bezierCurveTo(326,51,305,31,295,3)
  s.closePath()
  cut(casting,m.cast,s,10,0,1.3)
  // Raised cast ribs follow the arch between the mounting pads.
  const lines=[
    [[276,7],[287,27],[298,60],[299,73],[290,99],[286,123],[294,138],[305,141]],
    [[288,6],[303,36],[328,52],[357,56],[385,54],[412,39],[432,7]],
    [[300,60],[327,61],[358,60],[382,60],[408,62],[418,56],[417,43]]
  ]
  for(const pts of lines)wire(casting,m.patina,pts.map(([x,y])=>[x,y,5.12]),1.25,54,12)
  for(const [x,y,r] of [[306,134,10.24],[296,111,9.3],[413,54,10.27]]){
    rod(casting,m.patina,[x,y,3.34],[x,y,6.35],r,r,36)
    rod(casting,m.bronze,[x,y,6.35],[x,y,7.42],r-.86,r-1.3,36)
    screw(casting,m,x,y,-5.6,3.15,-Math.PI/2)
  }
  for(const [x,y] of [[294.25,127],[301,62],[414,36]])screw(casting,m,x,y,6.8,2.01)
  for(const x of [279,437]){
    box(casting,m.bronze,x,5.69,0,30,7,15,1.34)
    box(casting,m.walnut,x,-2,0,34,9,26,1.31)
    screw(casting,m,x+(x===279?-9:9),9.61,0,2.97,0)
  }
}
