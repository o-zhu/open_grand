// Screen-space callouts for the actual moving landmarks. Search locally
// around each pin instead of assigning labels to the edges of the viewport.
const clamp=(v,a,b)=>Math.max(a,Math.min(v,b))
const ns='http://www.w3.org/2000/svg'
function svg(tag,attrs){
  const node=document.createElementNS(ns,tag)
  for(const [key,value] of Object.entries(attrs))node.setAttribute(key,value)
  return node
}

function overlaps(a,b,g=0){
  return a.l<b.r+g&&a.r>b.l-g&&a.t<b.b+g&&a.b>b.t-g
}
function contains(box,p,g){
  return box.l-g<p.x&&box.r+g>p.x&&box.t-g<p.y&&box.b+g>p.y
}
function cuts(a,r,g){
  const l=r.l-g,t=r.t-g,b=r.b+g,right=r.r+g
  if(Math.max(a.x,a.u)<l||Math.min(a.x,a.u)>right||Math.max(a.y,a.v)<t||Math.min(a.y,a.v)>b)return false
  // The normal to the segment is the last separating axis.
  const dx=a.u-a.x,dy=a.v-a.y
  return Math.abs(dx*(t+b-2*a.y)-dy*(l+right-2*a.x))<=Math.abs(dx)*(b-t)+Math.abs(dy)*(right-l)
}
function across(a,x,y){
  return (x-a.x)*(a.v-a.y)-(y-a.y)*(a.u-a.x)
}
function crosses(a,b){
  return across(a,b.x,b.y)*across(a,b.u,b.v)<0&&across(b,a.x,a.y)*across(b,a.u,a.v)<0
}
function hits(a,b){
  return overlaps(a,b,6)||crosses(a,b)||cuts(a,b,4)||cuts(b,a,4)
}
function near(a,p){
  const dx=a.u-a.x,dy=a.v-a.y
  const t=clamp(((p.x-a.x)*dx+(p.y-a.y)*dy)/(dx*dx+dy*dy||1),0,1)
  return (p.x-a.x-t*dx)**2+(p.y-a.y-t*dy)**2<36
}
function aim(p,l,t){
  const r=l+p.w,b=t+p.h
  const u=clamp(p.x,l,r),v=clamp(p.y,t,b)
  return {label:p.label,x:p.x,y:p.y,l,r,t,b,u,v,d:Math.hypot(p.x-u,p.y-v)}
}

// Read a tiny version of the rendered alpha only after framing settles.
// Summed areas make testing many possible text positions inexpensive.
// Thin damper wires register much less cost than the solid plate.
function silhouette(probe,source,w,h){
  const s=Math.min(1/3,320/Math.max(w,h)),W=Math.ceil(w*s),H=Math.ceil(h*s)
  probe.width=W;probe.height=H
  const c=probe.getContext('2d',{willReadFrequently:true})
  c.drawImage(source,0,0,W,H)
  const pixels=c.getImageData(0,0,W,H).data
  // Give fine stripes (wires, shanks, string courses) a little breathing
  // room without treating an entire perforated assembly as solid.
  const coverage=new Float32Array(W*H)
  for(let i=0;i<coverage.length;i++){
    const value=pixels[4*i+3]/255
    if(value<.11)continue
    coverage[i]=Math.max(coverage[i],value)
    for(const n of [i-W,i+W,i-1,i+1]){
      if(n>=0&&n<coverage.length)coverage[n]=Math.max(coverage[n],value*.62)
    }
  }
  const stride=W+1,area=new Float32Array(stride*(H+1))
  for(let y=0;y<H;y++){
    let row=0
    for(let x=0;x<W;x++){
      row+=coverage[y*W+x]
      area[(y+1)*stride+x+1]=row+area[y*stride+x+1]
    }
  }
  return (l,t,r,b)=>{
    l=clamp(Math.floor(l*s),0,W);r=clamp(Math.ceil(r*s),0,W)
    t=clamp(Math.floor(t*s),0,H);b=clamp(Math.ceil(b*s),0,H)
    return (area[b*stride+r]+area[t*stride+l]-area[t*stride+r]-area[b*stride+l])/Math.max(1,(r-l)*(b-t))
  }
}
const sides={
  'Damper heads':-1,'Lift tray':1,'Trap lever':-1,'Sustain pedal':-1,'Pedal rod':1,Pitman:1,
  'Wire guide':-1,'Damper wire':1,'Top post':-1,Underlever:1,
  'Plate and strings':1,Dampers:-1,Braces:1,Soundboard:1,Action:-1,Keybed:-1,'Back action':1,
  'Balance pin':-1,Capstan:-1,Jack:-1,Knuckle:-1,Backcheck:1,Hammer:1
}
// A leader extending a thin vertical member looks like part of the
// mechanism. Prefer an angled or transverse exit from those pins.
const uprights=new Set(['Pitman','Damper wire','Pedal rod','Balance pin'])
function choices(p,state){
  const {w,h,mask,points,obstacles,length,limit,previous}=state
  const options=[],side=sides[p.label]??(p.x<w/2?-1:1)
  const old=previous.get(p.label)
  function attempt(left,top,style=0){
    if(left<6||top<6||left+p.w>w-6||top+p.h>h-6)return
    const a=aim(p,left,top)
    if(a.d<11||a.d>limit)return
    if(obstacles.some(r=>overlaps(a,r,5)||cuts(a,r,2)))return
    if(points.some(q=>contains(a,q,7)||q!==p&&near(a,q)))return
    const dx=a.u-p.x,dy=a.v-p.y
    // Penalties apply to the silhouette behind both the type and the line.
    // A very short exit through a part is often inevitable.
    const area=mask(a.l-4,a.t-4,a.r+4,a.b+4)
    let onPart=0
    for(let j=1;j<=6;j++){
      const x=p.x+dx*j/6,y=p.y+dy*j/6
      onPart+=mask(x-2,y-2,x+2,y+2)
    }
    const deviation=old?Math.hypot(a.l-old.l,a.t-old.t):0
    a.cost=area*360+onPart*a.d*.082+Math.abs(a.d-length)*.31+a.d*.06+
      (dx*side<0?10:dx===0?3:0)+(uprights.has(p.label)&&Math.abs(dx)<.33*a.d?44:0)+
      style+Math.min(deviation*.5,23)
    options.push(a)
  }
  if(old)attempt(old.l,old.t,-14)
  // Try just outside a thicker rail as well as nearby gaps in the assembly.
  for(const d of [length,length*1.6,length*2.35,length*.63,length*3.1,limit-1]){
    for(const sign of [side,-side]){
      const x=p.x+sign*d-(sign<0?p.w:0),y=p.y+sign*d-(sign<0?p.h:0)
      attempt(x,p.y-p.h/2)
      for(const k of [-1,1]){
        attempt(x,p.y+k*d*.58-(k<0?p.h:0),1)
        attempt(x,p.y+k*d*1.12-(k<0?p.h:0),3)
        attempt(p.x-p.w*(.5+.31*k),y,3)
        attempt(p.x+k*d*.6-(k<0?p.w:0),y,2)
      }
      attempt(p.x-p.w*.5,y,1)
    }
  }
  return options.sort((a,b)=>a.cost-b.cost)
}

// Beam search allows a crowded part to take the good space and its
// neighbour to take its second choice. Prefer dropping a callout in a
// very tight crop to drawing a crossed leader or covering another pin.
export function arrange(state){
  const groups=state.points.map(p=>choices(p,state)).sort((a,b)=>a.length-b.length)
  let best=[{placed:[],cost:0}]
  for(const group of groups){
    if(!group.length)continue
    const next=[]
    for(const {placed,cost} of best){
      let n=0
      for(const item of group){
        if(placed.some(a=>hits(a,item)))continue
        next.push({placed:[...placed,item],cost:cost+item.cost})
        if(++n>=12)break
      }
      next.push({placed,cost:cost+620})
    }
    next.sort((a,b)=>a.cost-b.cost)
    best=next.slice(0,28)
  }
  return best[0].placed
}
function blocked(canvas){
  const origin=canvas.getBoundingClientRect(),areas=[]
  for(const el of document.querySelectorAll('#diagnosis,#camera,#workshop,.toolbar .right')){
    const r=el.getBoundingClientRect()
    if(r.width&&r.height)areas.push({l:r.left-origin.left,r:r.right-origin.left,t:r.top-origin.top,b:r.bottom-origin.top})
  }
  return areas
}
function create(label){
  const group=svg('g',{})
  const line=svg('path',{}),box=svg('rect',{rx:5}),dot=svg('circle',{r:3.1})
  const text=svg('text',{'text-anchor':'middle'})
  text.textContent=label
  group.append(line,dot,box,text)
  return {group,paint(a,font){
    line.setAttribute('d','M'+a.x+','+a.y+' L'+a.u+','+a.v)
    dot.setAttribute('cx',a.x);dot.setAttribute('cy',a.y)
    box.setAttribute('x',a.l);box.setAttribute('y',a.t)
    box.setAttribute('width',a.r-a.l);box.setAttribute('height',a.b-a.t)
    text.setAttribute('font-size',font)
    text.setAttribute('x',(a.l+a.r)/2);text.setAttribute('y',(a.t+a.b)/2+font*.35)
  }}
}

export function annotations(root,canvas){
  const probe=document.createElement('canvas')
  const c=document.createElement('canvas').getContext('2d')
  let name='',width,height,mask=()=>0,obstacles=[],old=new Map(),identity='',stale=true
  const nodes=new Map()
  function clear(){
    root.replaceChildren();old.clear();name='';stale=true
  }
  function show(pose,points,w,h,navigating){
    const fresh=pose!==name||width!==w||height!==h
    const compact=w<560||h<390
    const font=compact?11.5:clamp(Math.min(w/86,h/42),13,16)
    const length=compact?23:clamp(Math.min(w*.039,h*.059),32,58)
    const limit=compact?94:Math.min(182,length*4.25)
    c.font=font+'px Outfit, system-ui'
    for(const p of points){
      p.w=Math.ceil(c.measureText(p.label).width)+(compact?12:18)
      p.h=Math.ceil(font)+(compact?8:11)
    }
    const key=points.map(p=>p.label+p.w).join('|')
    if(fresh){old.clear();name=pose;width=w;height=h;stale=true;obstacles=blocked(canvas)}
    if(navigating)stale=true
    // Keep the text stationary while the hammer and damper move. Only
    // re-flow when moving pins actually threaten a label or another line.
    let solve=fresh||identity!==key||!old.size
    if(stale&&!navigating){
      mask=silhouette(probe,canvas,w,h)
      obstacles=blocked(canvas)
      stale=false;solve=true
    }
    identity=key
    let result=[]
    if(!solve){
      for(const p of points){
        const prev=old.get(p.label)
        if(!prev)continue
        const a=aim(p,prev.l+(navigating?p.x-prev.x:0),prev.t+(navigating?p.y-prev.y:0))
        if(a.l<5||a.r>w-5||a.t<5||a.b>h-5||a.d<10||a.d>limit||
          points.some(q=>contains(a,q,6)||q!==p&&near(a,q))||result.some(q=>hits(a,q))||
          obstacles.some(q=>overlaps(a,q,3)||cuts(a,q,1))){solve=true;break}
        result.push(a)
      }
    }
    if(solve)result=arrange({points,w,h,mask:navigating?()=>0:mask,obstacles,length,limit,previous:old})
    old=new Map(result.map(a=>[a.label,a]))
    for(const [label,node] of nodes)if(!old.has(label))node.group.remove()
    for(const a of result){
      if(!nodes.has(a.label))nodes.set(a.label,create(a.label))
      const node=nodes.get(a.label)
      if(!node.group.parentNode)root.append(node.group)
      node.paint(a,font)
    }
  }
  return {show,clear,invalidate(){stale=true}}
}
