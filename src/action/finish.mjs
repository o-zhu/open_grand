// Materials are generated in memory. A small, linear HDR light tent also
// supplies real reflections on piano wire, pin heads and lacquered surfaces.
import * as T from 'three'

function generator(seed){
  return ()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)
}
function surface(kind) {
  const rand=generator(53), n=512, p=new Uint8Array(4*n*n)
  const t=Math.PI*2/n, albedo=new Uint8Array(p.length), lines=Array.from({length:n},()=>rand())
  // All three phases in the weave are integer combinations of x and
  // y. Reuse one period, including the negative phase at the left edge.
  const sine=Float64Array.from({length:n},(_,i)=>Math.sin(i*t))
  const grain=a=>{
    const j=Math.floor(a), f=a-j
    return lines[j&511]*(1-f)+lines[(j+1)&511]*f
  }
  for(let y=0,i=0;y<n;y++) for(let x=0;x<n;x++) {
    const noise=rand()+rand()-1
    const r=y+5*sine[(x+y)&511]+2.3*sine[(2*x+3*y)&511]+.7*sine[(6*x-y)&511]
    let color, depth
    if(kind==='wood'){
      const u=.5+.5*Math.sin(r*t*9+grain(r*.25)),u2=u*u
      const ring=u2*u2*u2*u
      const pore=grain(r+noise*.7)
      const f=grain(r*2+grain(x*.25)),fleck=f*f*f*f
      color=238-31*ring+34*(pore-.5)-21*fleck+noise*27
      depth=145+67*pore-45*fleck-50*ring+noise*17
    }else{
      const fibre=grain(x+y*2)*.3+grain(y-x)*.3+noise
      color=205+fibre*65
      depth=99+fibre*135
    }
    p[i]=p[i+1]=p[i+2]=Math.max(0,Math.min(255,depth))
    albedo[i]=albedo[i+1]=albedo[i+2]=Math.max(0,Math.min(255,color))
    p[i+3]=albedo[i+3]=255
    i+=4
  }
  const texture=bytes=>{
    const tex=new T.DataTexture(bytes,n,n)
    tex.wrapS=tex.wrapT=T.RepeatWrapping
    tex.magFilter=T.LinearFilter
    tex.minFilter=T.LinearMipmapLinearFilter
    tex.anisotropy=4
    tex.generateMipmaps=true
    tex.needsUpdate=true
    return tex
  }
  const diffuse=texture(albedo)
  diffuse.bump=texture(p)
  return diffuse
}
function tent() {
  const w=256,h=128,p=new Uint16Array(4*w*h), half=T.DataUtils.toHalfFloat
  for(let i=0,y=0;y<h;y++)for(let x=0;x<w;x++){
    const a=x/w,b=y/h
    let light=.045+.23*b
    if(b>.63&&b<.83&&a>.1&&a<.46) light+=3.1
    if(b>.44&&b<.72&&a>.65&&a<.74) light+=2.45
    if(b>.1&&b<.54&&a>.93&&a<.96) light+=1.9
    if(b>.30&&b<.32)light+=.95
    if(b>.86) light+=.75
    p[i++]=half(light*1.03);p[i++]=half(light);p[i++]=half(light*.961);p[i++]=half(1)
  }
  const data=new T.DataTexture(p,w,h,T.RGBAFormat,T.HalfFloatType)
  data.mapping=T.EquirectangularReflectionMapping
  data.needsUpdate=true
  return data
}

export function finishes(scene) {
  // The piano's instanced stack reads colour and grain parameters only.
  // Generate the four 512² textures for the standalone Action view.
  const wood=scene?surface('wood'):null, wool=scene?surface('wool'):null
  const paint=(name,color,roughness,metalness=0,map=null,period=0,grain=0)=>{
    const m=new T.MeshStandardMaterial({color,roughness,metalness,map,
      bumpMap:map?.bump||null,bumpScale:map===wood?.000032:.000085})
    m.name=name
    m.userData={period,grain}
    return m
  }
  const timber=(name,c,grain=0)=>paint(name,c,.47,.01,wood,39,grain)
  const cloth=(name,c)=>paint(name,c,.94,.003,wool,28)
  const materials={
    spruce:timber('Spruce',0xf7e1bb),maple:timber('Quarter-sawn maple',0xf8dcba),
    hornbeam:timber('Hornbeam',0xf7debe),moulding:timber('Hammer moulding',0xf1d4b4,Math.PI/2),
    end:timber('End grain',0xc88f63,Math.PI/2), walnut:timber('Walnut',0x75412a),
    fly:timber('Jack',0xf4d7b0,Math.PI/2), piano:paint('Ebony',0x110f12,.23),
    ivory:paint('Keytop',0xe8e3da,.27),ivoryFace:paint('Front',0xd4cfc3,.37),
    crimson:cloth('Scarlet cloth',0xd4162b), wine:cloth('Bushing felt',0x8c1722),
    white:cloth('Pressed wool',0xfff3de),green:cloth('Baize',0x285744),
    underfelt:cloth('Hammer underfelt',0x512442),frontFelt:cloth('Front punching',0x128543),
    hide:cloth('Synthetic buckskin',0xd79b36), leather:cloth('Leather',0x844525),
    emralon:paint('Emralon',0x357995,.54),paper:paint('Paper punching',0xe8dac6,.77),
    graphite:paint('Graphite',0x292220,.53,.12),black:paint('Bore',0x170f0c,.67),
    lead:paint('Key lead',0x6f6762,.48,.59),spring:paint('Spring',0xe2a369,.24,.76),
    cast:paint('Cast bronze',0x543322,.57,.49),patina:paint('Antique brass',0x94673e,.45,.73),
    brass:paint('Polished brass',0xe9b463,.29,.78),bronze:paint('Bronze',0x98662e,.36,.74),
    silver:paint('Nickel',0xc4c6c7,.24,.87),iron:paint('Steel',0x605b57,.33,.72),
    string:paint('Music wire',0xdddcd2,.19,.85),copper:paint('Copper',0xd38b5f,.29,.82)
  }
  if(!scene)return materials
  scene.environment=tent()
  scene.environmentIntensity=.68
  for(const [color,power,x,y,z] of [
    [0xffeed9,2.25,-1.26,1.55,.92],[0xe0eeff,1.02,2,.75,-.88],[0xffecd3,1.33,-2,.48,-1.5]
  ]){
    const sun=new T.DirectionalLight(color,power)
    sun.position.set(x,y,z);scene.add(sun)
  }
  scene.add(new T.HemisphereLight(0xf4f6ff,0xcd9571,.31))
  return materials
}
