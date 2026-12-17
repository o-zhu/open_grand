// The return behind the six low tenor hitches runs from the descending
// bass rib to the spine. Share the curve under the vault with the arch
// above it. The inner edge stays well aft of the pins and the felt.
import * as T from 'three';
import {part} from './parts.mjs';
import {sweep} from './web.mjs';
import {turned,bolt} from './plate-hardware.mjs';
import {castEdges,fieldHeight} from './casting.mjs';

export function tailVault(g,plate){
  const back=new T.CubicBezierCurve(
    new T.Vector2(2.517,-.653),new T.Vector2(2.569,-.638),
    new T.Vector2(2.603,-.489),new T.Vector2(2.599,-.382));
  const inner=new T.CubicBezierCurve(
    new T.Vector2(2.49,-.641),new T.Vector2(2.54,-.611),
    new T.Vector2(2.574,-.506),new T.Vector2(2.571,-.399));
  const arch=new T.Shape();
  // The crossed bars remain open above the tenor strings.
  // Roll the two projecting tips in plan before turning the lip over
  // them. The long spans retain their tangents at both spring points.
  arch.moveTo(2.2095,-.456325);
  arch.bezierCurveTo(2.202956,-.457081,2.199351,-.464247,2.203491,-.468268);
  arch.bezierCurveTo(2.235402,-.499263,2.310385,-.517351,2.295934,-.566598);
  arch.bezierCurveTo(2.294318,-.572103,2.296802,-.57764,2.301386,-.578752);
  arch.bezierCurveTo(2.394846,-.601417,2.453112,-.622992,back.v0.x,back.v0.y);
  arch.add(back);
  arch.currentPoint.copy(back.v3);
  arch.bezierCurveTo(2.541,-.417,2.517,-.421,2.472,-.426);
  arch.lineTo(2.2095,-.456325);
  arch.closePath();
  const window=new T.Path();
  window.moveTo(2.541,-.504);
  window.bezierCurveTo(2.541,-.458,2.524,-.448,2.462,-.448);
  window.bezierCurveTo(2.409,-.448,2.379,-.465,2.379,-.502);
  window.bezierCurveTo(2.379,-.546,2.405,-.564,2.46,-.564);
  window.bezierCurveTo(2.519,-.564,2.541,-.557,2.541,-.504);
  // Triangulate the two tangent contours on the packed grid. Otherwise
  // rounding an extremely thin triangle can reverse its winding.
  const path=q=>q.getPoints(28).map(p=>p.multiplyScalar(1e5).round().multiplyScalar(.00001));
  const outline=new T.Shape(path(arch));
  outline.holes.push(new T.Path(path(window)));
  const hood=new T.ExtrudeGeometry(outline,{depth:.0146,bevelThickness:.0033,bevelSize:.0036,bevelSegments:10});
  hood.rotateX(Math.PI/2);
  part(g,castEdges(hood),plate,0,.8723).name='Tail vault';

  // Flare the foot into the web. Both ends of the wall continue
  // inside the descending ribs and the sole beds into the plate.
  const rows=back.getPoints(28).map((p,i)=>{
    const q=inner.getPoint(i/28),d=p.distanceTo(q)*1000;
    const at=(offset,height)=>{
      const v=p.clone().lerp(q,offset/d);
      return new T.Vector3(v.x,fieldHeight+height*.001,v.y);
    };
    return [at(-9,-2),at(-9,-.21),at(-8.39,-.039),at(-7.95,-.014),at(-6.29,.012),
      at(-5.75,.043),at(-4.82,.156),at(-3.31,.56),at(-1.35,1.57),
      at(.1,3.39),at(.92,6.5),at(1.26,15),at(1.14,18.02),at(.74,19.94),
      at(.13,21.08),at(-.34,21.69),at(-.94,22.16),at(-1.69,22.62),
      at(-2.09,22.92),at(-2.4,23.31),at(-2.58,23.81),at(-2.53,24.83),at(-1.85,25.82),
      at(d+4,25.82),at(d+4,22.67),at(d+2.19,22.1),at(d+.79,20.86),
      at(d+.16,19.6),at(d,17.32),at(d,5.77),at(d+.42,3.28),at(d+1.62,1.48),
      at(d+3.18,.399),at(d+3.83,.099),at(d+4.17,.029),at(d+4.43,.011),at(d+5.18,-.012),at(d+5.28,-.019),
      at(d+5.34,-.13),at(d+5.5,-.48),at(d+5.5,-2),at(-9,-2)];
  });
  sweep(g,plate,rows,'Tail end wall',true);
}

// A full-depth eye, with the lower corner rolling into the foot of
// the crossing. The washer and the hex head keep their original seat.
export function tailEye(g,plate,x,z){
  const profile=[[0,-49.95],[14.86,-49.95],[15.32,-49.55],[15.48,-46.74],
    [15.65,-12.36],[16.87,-6.02],[17.1,-5.51],[17.06,-5.14],
    [16.95,-5.025],[16.81,-5.011],[16.28,-4.989],[16.18,-4.975],[16.09,-4.92],[15.72,-4.55],
    [15.48,-4.08],[15.32,-3.39],[15.01,-2.33],[14.54,-1.41],
    [13.83,-.62],[12.91,-.16],[11.79,0],[0,0]];
  const eye=part(g,turned(profile,88),plate,x,.927,z);
  eye.name='Web boss';
  bolt(g,x,.927,z,23,1.09);
}
