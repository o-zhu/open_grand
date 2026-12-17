// Inspect every packed triangle that meets a clear span of wood or iron.
// A ray through the centre alone can miss a thin rim or a flush overlay.
import assert from 'node:assert/strict';
import {Box3,Matrix4,Triangle,Vector3} from 'three';
import {facePoint,lean} from '../src/instrument/piano/fallboard-plan.mjs';

// Clip the face to the window so gaps and double layers affect its area.
function area(points,window){
  for(const k of ['x','y'])for(const sign of [1,-1]){
    const keep=[],distance=p=>window.max[k]-p[k]*sign;
    let a=points.at(-1);
    for(const b of points){
      const u=distance(a),v=distance(b);
      if((u<0)!==(v<0))keep.push(a.clone().lerp(b,u/(u-v)));
      if(v>=0)keep.push(b);
      a=b;
    }
    points=keep;
  }
  let sum=0,a=points.at(-1);
  for(const b of points){
    sum+=a.x*b.y-a.y*b.x;
    a=b;
  }
  return Math.abs(sum)/2;
}

export function clearSurfaces({geometries,ambient,timber}){
  // Millimetres in the reference pose. The treble span runs obliquely
  // between the high rib, hitch ledge and flange. Check both axes.
  const spans=[];
  function span(name,finish,xyz,normal,across,width,height){
    const n=new Vector3(...normal),u=new Vector3(...across);
    const frame=new Matrix4().makeBasis(u,n.clone().cross(u),n).setPosition(...xyz);
    const window=new Box3(new Vector3(-width/2,-height/2,-.05),new Vector3(width/2,height/2,4.2));
    const bounds=window.clone().applyMatrix4(frame);
    spans.push({name,finish,n,window,bounds,level:xyz[1],local:frame.invert(),expected:width*height,covered:0});
  }
  span('bass rim',67,[475,842,-779.5],[0,0,-1],[1,0,0],450,159);
  span('treble rim',67,[475,820,779.5],[0,0,1],[1,0,0],450,159);
  span('fallboard',62,[...facePoint(.092).map(v=>1000*v),0],[-Math.cos(lean),Math.sin(lean),0],[0,0,1],500,104);
  span('bass web',80,[346,868.6,-367],[0,1,0],[1,0,0],68,35);
  span('pin bed',65,[273.5,863,534],[0,1,0],[1,0,0],29,174);
  for(const [w,h] of [[172,92],[238,30]])
    span('treble field',63,[829,862.9,554],[0,1,0],[-.5,0,Math.sqrt(.75)],w,h);

  const tri=new Triangle(),points=[tri.a,tri.b,tri.c],box=new Box3(),n=new Vector3();
  for(const {index,attributes:{position,normal,tags}} of Object.values(geometries)){
    for(let i=0;i<index.count;i+=3){
      for(let j=0;j<3;j++)points[j].fromBufferAttribute(position,index.getX(i+j)).multiplyScalar(1000);
      box.setFromPoints(points);
      for(const m of spans){
        if(!box.intersectsBox(m.bounds))continue;
        const local=tri.clone();
        const vertices=[local.a,local.b,local.c];
        for(const v of vertices)v.applyMatrix4(m.local);
        if(!m.window.intersectsTriangle(local))continue;
        for(const [j,v] of vertices.entries()){
          const k=index.getX(i+j);
          assert.equal(tags.getY(k),m.finish,'Unexpected finish on '+m.name);
          assert.ok(Math.abs(v.z)<.01,'Uneven '+m.name);
          assert.ok(m.n.dot(n.fromBufferAttribute(normal,k))>.9995,'Crease on '+m.name);
        }
        m.covered+=area(vertices,m.window);
      }
    }
  }
  for(const m of spans)assert.ok(Math.abs(m.covered-m.expected)<.01,'Incomplete or doubled surface on '+m.name);
  // Visibility is baked separately. A stale shadow can survive a mesh
  // replacement. Probe both the main field and the raised web atlas.
  for(const [name,texture,channel,bias,pitch] of [
    ['treble field',ambient,0,236,1.6],['pin bed',ambient,0,236,1.6],['bass web',timber,3,0,1.8]
  ]){
    const m=spans.find(s=>s.name===name),{width,height,data}=texture.image;
    const v=new Vector3();
    let count=0;
    for(let j=0;j<height;j++)for(let i=0;i<width;i++){
      v.set(bias+(i+.5)*pitch,m.level,-716.8+(j+.5)*1.6);
      if(!m.bounds.containsPoint(v)||!m.window.containsPoint(v.applyMatrix4(m.local)))continue;
      assert.ok(data[4*(j*width+i)+channel]>80,'Obstructed light on '+name);
      count++;
    }
    assert.ok(count>500,'No light samples on '+name);
  }
  console.log('Clear wood and iron spans checked',spans.length);
}
