import { group,box,cut,rod,oval,wire,spindle } from './workshop.mjs'
import { around, keyLimit, K, capstan } from './linkage.mjs'
import { rankWidth } from './shift.mjs'

// Key stick, frame and backcheck. The isolated key is shown straight, without
// the lateral jog a builder adds to place each action under its string group.
export function keyboard(frame,key,m) {
  const bed=group(frame,'Keyframe'), guide=group(bed,'Front rail and pin')
  box(bed,m.walnut,248,-2.8,0,536,6,34,.83)
  box(bed,m.maple,248,1.1,0,535,2.4,33,.41)
  for(const [x,l,h] of [[22,55,17.8],[237,66,17.5],[467,81,8]]){
    const rail=x===22?guide:bed
    box(rail,m.end,x,h/2+2.4,0,l,h,29,.58)
    box(rail,m.spruce,x,h/2+2.4,0,l-.8,h-.85,29.3,.52)
    for(const z of [-1,1]) {
      box(rail,m.maple,x,h/2+2.4,z*14.76,l-1,h-1,.4,.12)
      box(rail,m.end,x,h/2+2.4,z*14.96,l-1,.53,.18,.06)
    }
  }
  box(bed,m.green,461,11.72,0,82,2.73,19.8,.49)
  box(bed,m.wine,461,13.41,0,81,.86,17.8,.2)
  box(bed,m.maple,246,20.74,0,32,1.7,26,.28)
  // Front guide and graduated punching. Preserve the stop plane in
  // this section, independent of the installed keyframe in the grand.
  rod(guide,m.paper,[21,20.2,0],[21,20.81,0],10.72,10.72,28)
  spindle(guide,m.frontFelt,21,20.81,0,[[0,0],[10.72,0],[11,.37],[11,5.6],[10.68,6],[0,6]])
  const pin=spindle(guide,m.silver,21,0,0,[[1.64,18],[1.64,43.56],[1.46,44.19],[1.07,44.5],[0,44.65]])
  pin.scale.x=1.24
  const arc=r=>Array.from({length:17},(_,i)=>[246+r*Math.cos(i*Math.PI/16),21.58+r*Math.sin(i*Math.PI/16)])
  cut(bed,m.maple,arc(3.61),10.28,0,0)
  cut(bed,m.white,[...arc(4.46),...arc(3.61).reverse()],10.22,0,0)
  rod(bed,m.silver,[246,17.58,0],[246,62,0],1.62)
  oval(bed,m.silver,246,62,0,1.62,.65,1.62)
  // Side reveal in the front mortise shows how the guide pin moves.
  const common=group(key,'Spruce keystick')
  cut(common,m.spruce,[[99,32.7],[245,26],[503,14.1],[503,25],[450,27.35],[429,29.9],
    [403,39.8],[384,42],[365,43],[300,47.2],[161,53.6],[99,56.5]],12.3)
  box(common,m.maple,246,52.62,0,26,5.6,12.55,.52).rotation.z=-.046
  box(common,m.wine,246,55.61,0,10,1.24,8,.4).rotation.z=-.046
  for(const x of [106,151]){
    const y=40-(x-106)*.046
    rod(common,m.end,[x,y,-6.2],[x,y,6.2],5.61)
    rod(common,m.iron,[x,y,-6.27],[x,y,6.27],5.13)
    rod(common,m.lead,[x,y,-6.38],[x,y,6.38],4.48)
  }
  const white=group(key,'Natural'),sharp=group(key,'Sharp')
  cut(white,m.spruce,[[1.5,37.2],[15.7,36.57],[15.7,43],[26,42.5],[26,36.1],
    [58,34.6],[58,58.32],[1.5,60.9]],21.35)
  cut(white,m.spruce,[[58,34.65],[99,32.7],[99,56.5],[58,58.42]],12.3)
  for(const [x,end,width] of [[-1.2,57,22.08],[57,164,12.68]]){
    cut(white,m.ivory,[[x,61.16-x*.046],[end,61.16-end*.046],[end,63.69-end*.046],[x,63.69-x*.046]],width,0,.23)
  }
  cut(white,m.ivoryFace,[[.1,37.6],[1.3,37.6],[1.3,61],[.1,61]],21.73)
  cut(sharp,m.spruce,[[61,34.7],[71.7,34.16],[71.7,40.54],[82.31,40.1],[82.31,33.6],[99,32.71],[99,56.42],[61,58.4]],11.71)
  cut(sharp,m.piano,[[61.1,58.4],[64.7,71.9],[66.3,73.4],[162,69.1],[162,53.9]],10.24,0,.65)
  keyFittings(key,m)
  return {white,sharp,guide}
}

export function keyFittings(key,m,catcher=key) {
  // Brass capstan with the four cross-drilled faces, stem and foot.
  const [x,y]=capstan
  spindle(key,m.brass,x,y,0,[[0,-18],[2.1,-18],[2.1,-9],[3.4,-9],[3.9,-8.62],[3.9,-2.1],
    [3.62,-1.48],[2.59,-.67],[1.4,-.18],[0,0]])
  for(const sign of [-1,1]){
    rod(key,m.black,[x,y-5.47,sign*3.58],[x,y-5.47,sign*3.92],1.24)
    rod(key,m.black,[x+sign*3.58,y-5.47,0],[x+sign*3.92,y-5.47,0],1.24)
  }
  for(let i=0;i<4;i++)rod(key,m.bronze,[x,y-14.5+i,0],[x,y-14.2+i,0],2.29,2.2)
  // The synthetic face meets the tail when checked 12.7 mm below wire.
  const seat=around([462.99,104.25],K,-keyLimit)
  const check=group(catcher,'Backcheck',...seat)
  check.rotation.z=-.475-keyLimit
  // The maple thickens towards the wire. Gauge the rear edge on the
  // bench at 69 degrees, independently of the working face of the hide.
  const lean=21*Math.PI/180
  const heel=8.23+26.8*Math.tan(-check.rotation.z-lean)
  cut(check,m.maple,[[1.4,-16.42],[heel-.51,-16.42],[heel-.08,-15.87],[8.23,10.4],[7.02,10.4],
    [6.82,13.72],[5.92,14.73],[4.1,15.21],[2.85,15.13],[2.85,-4.42],[1.4,-4.54]],10.4,0,.24)
  box(check,m.crimson,2.06,5.49,0,1.67,20.16,10.7,.26)
  box(check,m.hide,.60,0,0,1.26,31.84,10.9,.46)
  // Wrap the synthetic cover over the top and a short way down the back.
  cut(check,m.hide,[[.23,15.5],[1.55,16.31],[4.17,16.52],[6.72,15.78],
    [7.96,14.14],[8.08,10.49],[7.17,10.42],[6.92,13.92],[5.99,14.97],
    [4.07,15.38],[1.15,15.22],[.83,14.31]],10.86,0,.15)
  cut(check,m.hide,[[.27,-15.78],[1.65,-16.14],[heel-.58,-16.14],[heel-.83,-17.26],[1.45,-17.26]],10.7)
  // One centred steel wire enters the spruce vertically. A rounded bend
  // about two thirds of the way up turns the upper leg parallel to the
  // rear edge. It passes through the return of the cover into the maple.
  const root=457.72,bend=61,r=18,tangent=bend-r*Math.tan(lean/2)
  const arc=Array.from({length:9},(_,i)=>{
    const a=lean*i/8
    return [root+r*(1-Math.cos(a)),tangent+r*Math.sin(a),0]
  })
  const upper=y=>[root+(y-bend)*Math.tan(lean),y,0]
  const stem=wire(catcher,m.silver,[[root,19,0],[root,40,0],[root,55,0],...arc,
    upper(66.5),upper(76),upper(86.7)],2.825/2,48,24)
  stem.name='Backcheck wire'
  // Small longitudinal flutes on the driven end, 3 mm over the ridges.
  const p=stem.geometry.attributes.position
  for(let i=0;i<p.count;i++){
    if(p.getY(i)>33||i%25%2)continue
    p.setX(i,root+(p.getX(i)-root)*3/2.825)
    p.setZ(i,p.getZ(i)*3/2.825)
  }
  stem.geometry.computeVertexNormals()
  // The installed rank compresses the wippens. Keep the wire round.
  if(catcher!==key)stem.scale.z=1/rankWidth
  if(catcher!==key)return // The rank has its own felt, placed under the actual lifter.
  box(key,m.crimson,491,28.87,0,22.68,6.29,12.77,.55).rotation.z=-.046
}
