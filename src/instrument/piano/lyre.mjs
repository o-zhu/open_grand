import * as T from 'three';
import {block,part,group,iron,black,rod,bead} from './parts.mjs';
import {mat} from '../materials.mjs';
import {trapwork} from './trapwork.mjs';
import {lyreBox} from './lyre-box.mjs';

const brass=mat('brass',0xe6bd6a),edge=mat('brass',0xd99f44);
const steel=mat('silver',0xc2bba8),dark=mat('iron',0x393432);
const felt=mat('wool',0xa61526),bush=mat('damper');

// Taper the throat of each spoon, and sweep the two outer shanks
// away from the middle. Cross sections measured in mm. Each row is
// x, centre height, half width, half thickness and outboard offset.
function spoon(g,sign){
  const rows=[
    [142.1,61.5,1.8,1.17,28.7],[142.8,61.5,5.2,2.39,28.68],
    [143.42,61.61,7.57,3.19,28.54],
    [144.5,61.7,9.9,3.72,28.3],[145.9,62.04,12.1,4.15,28.1],[147.6,62.4,14.1,4.54,27.9],
    [149.8,62.65,16.28,4.93,27.59],
    [152,63,17.9,5.18,27.2],[158,63.7,20.36,5.58,26.1],
    [164,64,21.17,5.84,24.5],[172,64.12,21,6.1,22.7],
    [182,63.8,19.51,6.4,19.8],[193,63,17.64,6.94,16],
    [206,61.55,15.1,7.64,11.5],[220,59.94,13.47,8,6.6],
    [233,58.53,12.62,8.68,2.7],[246,56.93,12.19,9.1,.63],
    [253,56,12.1,9.53,0],[262,55.8,12.1,9.58,0],[286,55.8,12.1,9.58,0]];
  const N=32,P=[],F=[],V=(j,i)=>new T.Vector3().fromArray(P,3*(j*N+(i+N)%N));
  const z=sign*.065;
  const pow=(u,r)=>Math.sign(u)*Math.abs(u)**r;
  for(const [j,[x,y,w,h,d]] of rows.entries()){
    const r=.783-.481*T.MathUtils.smoothstep(x,200,254);
    for(let i=0;i<N;i++){
      const t=i/N*2*Math.PI,c=Math.cos(t),s=Math.sin(t);
      const yy=h*pow(c,r),zz=w*pow(s,r);
      const sweep=sign*d;
      // Roll the tip towards each toe, with a nearly rectangular root.
      const dx=sign*zz*(.22-.22*T.MathUtils.smoothstep(x,178,244));
      P.push((x+dx)*.001,(y+yy)*.001,z+(zz+sweep)*.001);
      const a=j*N+i,b=j*N+(i+1)%N;
      if(j)F.push(a-N,b-N,a,b-N,b,a);
    }
  }
  const normals=[];
  for(let j=0;j<rows.length;j++)for(let i=0;i<N;i++){
    const U=V(j,i+1).sub(V(j,i-1));
    const W=V(Math.min(j+1,rows.length-1),i).sub(V(Math.max(0,j-1),i));
    const n=U.cross(W).normalize();
    if(!j)n.lerp(new T.Vector3(-1,0,0),.7).normalize();
    normals.push(...n.toArray());
  }
  const k=rows.length*N;
  for(let i=2;i<N;i++)F.push(0,i,i-1,k-N,k-N+i-1,k-N+i);
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(P,3));
  geo.setAttribute('normal',new T.Float32BufferAttribute(normals,3));geo.setIndex(F);
  const a=part(g,geo,brass);a.name='Pedal spoon '+(sign+1);
  a.userData.pedal=sign+2;
  a.userData.motion=[3,sign+1];
  const tag=(o,name,mode=3)=>{
    o.name=name;o.userData.motion=[mode,sign+1];return o;
  };
  // Separate centre pins with bushings in the folded brass cheeks.
  const bearing=group(g);
  for(const side of [-1,1]){
    const q=z+side*.016;
    block(bearing,edge,.296,.048,q,.029,.041,.003,.00125).name='Pedal bearing cheek';
    rod(bearing,bush,[.296,.055,q-side*.003],[.296,.055,q+side*.0027],.006,.006,12).name='Axle bushing';
  }
  rod(bearing,steel,[.296,.055,z-.019],[.296,.055,z+.019],.0032,.0032,12).name='Pedal axle';
  bearing.traverse(o=>{if(o.isMesh)o.userData.motion=[0,sign+1];});
  // Riser socket at the end of the tail. Its centre is 124 mm behind
  // the axle, clear of the back of the lyre box throughout the stroke.
  const shank=new T.Shape([[.285,.047],[.410,.047],[.410,.063],[.285,.063]]
    .map(p=>new T.Vector2(...p)));
  const bore=new T.Path();bore.absarc(.296,.055,.0039,0,2*Math.PI,true);shank.holes.push(bore);
  const tail=new T.ExtrudeGeometry(shank,{depth:.0224,bevelSize:.0005,
    bevelThickness:.00055,bevelSegments:2,curveSegments:10});
  tag(part(g,tail,brass,0,0,z-.0112),'Pedal tail');
  function socket(material,profile,name){
    const geo=new T.LatheGeometry(profile.map(p=>new T.Vector2(...p)),20);
    tag(part(g,geo,material,.42,0,z),name);
  }
  socket(brass,[[0,.0465],[.0113,.0465],[.012,.0471],[.012,.0626],[.01135,.0635],
    [.0082,.0635],[.0082,.049],[0,.049]],'Pedal end');
  socket(bush,[[0,.049],[.0082,.049],[.0082,.0642],[.0079,.0645],[.0053,.0645],
    [.0048,.0637],[.0048,.055],[.0035,.052],[.002,.051],[0,.0506]],'Pedal socket liner');
  tag(bead(g,brass,.42,.055,z,.00442),'Riser ball',4);
  tag(rod(g,steel,[.42,.0466,z],[.42,.0449,z],.0043,.00397,12),'Pedal adjuster');
  tag(block(g,iron,.42,.0449,z,.0057,.00035,.00098),'Pedal adjuster slot').rotation.y=z*9;
  tag(rod(g,brass,[.42,.055,z],[.42,.533,z],.00352,.00352,14),'Pedal rod',4);
  tag(rod(g,edge,[.42,.067,z],[.42,.074,z],.0048,.0043,15),'Pedal ferrule',4);
  // Lock nut and knurled ring, retained when the lyre is withdrawn.
  tag(rod(g,edge,[.42,.479,z],[.42,.487,z],.0074,.0074,18),'Rod lock ring',4);
  for(let k=0;k<18;k++){
    const a=k*2*Math.PI/18;
    tag(block(g,brass,.42+.0074*Math.cos(a),.483,z+.0074*Math.sin(a),
      .0006,.0076,.00083),'Knurl',4).rotation.y=-a;
  }
  tag(rod(g,edge,[.42,.487,z],[.42,.494,z],.0055,.0055,12),'Rod collar',4);
  tag(rod(g,brass,[.42,.494,z],[.42,.527,z],.0093,.0093,6),'Pedal nut',4);
  tag(rod(g,steel,[.42,.532,z],[.42,.539,z],.0093,.0093,15),'Pedal button',4);
  tag(rod(g,felt,[.42,.539,z],[.42,.547,z],.0102,.0102,17),'Pedal cushion',4);
}

// The two sole plates retain the pedal assembly.
function plates(g){
  for(let s of [-1,1]){
    const x=.331+s*.031;
    block(g,edge,x,.026,0,.0604,.005,.215,.0012).name='Lyre sole plate';
    for(const z of [-.098,-.036,.036,.098])screw(g,x+s*.009,.0235,z,.005);
  }

}
function screw(g,x,y,z,r=.0043){
  rod(g,dark,[x,y+.001,z],[x,y-.00052,z],r*1.24,r*1.21,12).name='Lyre washer';
  rod(g,steel,[x,y-.00034,z],[x,y-.00152,z],r,r*.88,12).name='Lyre screw';
  for(const a of [0,Math.PI/2])
    block(g,iron,x,y-.00158,z,1.18*r,.00033,.000783).rotation.y=45*x-24*z+a;
}

// The lacquered stays have eased rectangular shanks, turned ends and
// dark collars. Cut the ends horizontally to seat on the lyre and foot.
function stay(g,side){
  const A=new T.Vector3(380.6,128.3,side*104),B=new T.Vector3(692,583.5,side*132);
  const axis=B.clone().sub(A),length=axis.length();
  axis.normalize();
  const U=new T.Vector3(axis.y,-axis.x,0).normalize();
  const V=U.clone().cross(axis);
  // Distance from each end, half widths and corner radius in mm.
  const collars=[[0,9.55,9.55,9.5],[8,9.55,9.55,9.5],[9,9.4,9.4,9.35],
    [10,8.8,8.8,8.75],[11,8.15,8.15,8.1]];
  const shoulder=[collars.at(-1),[31,8.15,8.15,8.1],[36,8.42,8.21,7.15],
    [40,9.42,8.61,4.75],[44,10.67,9.04,2.68],[49,11.2,9.3,2.25]];
  const flip=rows=>rows.map(([d,...q])=>[length-d,...q]).reverse();
  function sweep(rows,m,name){
    const pos=[],norm=[],idx=[],steps=7,count=4*(steps+1);
    for(const [j,[d,w,h,r]] of rows.entries()){
      const at=A.clone().addScaledVector(axis,d);
      const a=rows[Math.max(0,j-1)],b=rows[Math.min(rows.length-1,j+1)];
      for(let i=0;i<count;i++){
        const k=Math.floor(i/(steps+1)),angle=(k+i%(steps+1)/steps)*Math.PI/2;
        const c=Math.cos(angle),s=Math.sin(angle);
        const u=(k===0||k===3?w-r:r-w)+r*c,v=(k<2?h-r:r-h)+r*s;
        const p=at.clone().addScaledVector(U,u).addScaledVector(V,v);
        if(d===0||d===length)p.addScaledVector(axis,(at.y-p.y)/axis.y);
        const dr=b[3]-a[3];
        const slope=((b[1]-a[1]-dr)*Math.abs(c)+(b[2]-a[2]-dr)*Math.abs(s)+dr)/(b[0]-a[0]);
        const n=U.clone().multiplyScalar(c).addScaledVector(V,s).addScaledVector(axis,-slope).normalize();
        pos.push(...p);norm.push(...n);
        const q=j*count+i,t=j*count+(i+1)%count;
        if(j)idx.push(q-count,q,t,t,t-count,q-count);
      }
    }
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
    geo.setAttribute('normal',new T.Float32BufferAttribute(norm,3));
    geo.setIndex(idx);
    part(g,geo.scale(.001,.001,.001),m).name=name;
  }
  sweep(collars,dark,'Lower stay ferrule');
  sweep([...shoulder,...flip(shoulder)],black,'Pedal stay');
  sweep(flip(collars),dark,'Upper stay ferrule');
  // Centre the foot on the transverse bearer, leaving both screws in wood.
  block(g,iron,.692,.5905,side*.132,.061,.014,.041,.003).name='Stay foot';
  for(const x of [.670,.714])screw(g,x,.5835,side*.132,.005);
}

export function pedals(g){
  g.name='Pedal lyre';g.userData.assembly='Undercarriage/Pedal lyre and rods';
  // The hollow plinth, with an ogee running into the flats of the uprights.
  lyreBox(g,felt);
  plates(g);
  for(const s of [-1,1]){
    block(g,black,.342,.3122,s*.105,.047,.3576,.036,.0021).name='Lyre post';
    block(g,black,.342,.49375,s*.105,.052,.0055,.041,.00175).name='Lyre post head';
    block(g,black,.342,.13085,s*.105,.0494,.0051,.039,.0012).name='Lyre post base';
    stay(g,s);
  }
  for(const sign of [-1,0,1])spoon(g,sign);
  // The risers pass behind the columns, through separate holes in a
  // transverse guide attached to the two stiles.
  const guide=new T.Shape([[-.014,-.119],[.014,-.119],[.014,.119],[-.014,.119]]
    .map(p=>new T.Vector2(...p)));
  for(const z of [-.065,0,.065]){
    const hole=new T.Path();hole.absarc(0,z,.006,0,2*Math.PI,true);guide.holes.push(hole);
  }
  const shape=new T.ExtrudeGeometry(guide,{depth:.022,bevelEnabled:false,curveSegments:8});
  shape.rotateX(Math.PI/2);
  part(g,shape,black,.42,.46,0).name='Riser guide';
  block(g,black,.342,.515,0,.132,.023,.291,.0032).name='Lyre top block';
  block(g,black,.327,.502,0,.139,.011,.285,.0021).name='Lyre neck';
  for(const s of [-1,1]){
    block(g,black,.38575,.449,s*.105,.0405,.021,.026,.002).name='Guide return';
    block(g,black,.289,.557,s*.117,.052,.082,.044,.0035).name='Lyre lug';
    block(g,dark,.302,.592,s*.117,.113,.015,.078,.0032).name='Lyre mounting plate';
    for(const z of [s*.091,s*.144])screw(g,.326,.5845,z,.005);
    rod(g,dark,[.288,.4991,s*.111],[.288,.489,s*.111],.011,.011,16);
    rod(g,steel,[.288,.49,s*.111],[.288,.488,s*.111],.008,.0078,6);
    rod(g,iron,[.288,.4878,s*.111],[.288,.4882,s*.111],.0041,.004,6);
  }
  trapwork(group(g,-.089,0,-.023));
  g.traverse(o=>{if(o.isMesh){o.userData.train='pedals';o.userData.motion??=[0,0];}});
}
