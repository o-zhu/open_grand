import {modes} from './board.mjs'
import {modeTracker} from './follow.mjs'
import {makePlot,pitch} from './plot.mjs'

const styles=`
:host {
  --cream:#f6eee0; --gold:#e9ca92; --blue:#83c5cf; --quiet:#c2bcaf;
  display:block; width:100%; height:100%; min-height:0; overflow:auto;
  container:plate / size; font:400 15px/1.42 var(--sans, sans-serif);
  color:var(--cream); font-variant-numeric:tabular-nums; color-scheme:dark;
  /* The light follows the centre of the instrument. Only the contents
     stop growing at the width limit, so the glow has no vertical seam. */
  --spread:min(100%,1560px);
  background:radial-gradient(ellipse at calc(50% - .16 * var(--spread)) 49%,#6e604426,transparent 63%);
}
* { box-sizing:border-box }
.layout {
  display:grid; margin:auto; width:var(--spread); height:100%;
  grid-template-columns:minmax(0,1fr) clamp(300px,28%,410px);
  gap:clamp(24px,5cqw,94px); padding:4cqh 5cqw; align-items:center;
}
figure { position:relative; margin:0; height:100%; min-height:0 }
canvas { width:100%; height:100%; display:block; font-family:inherit; touch-action:manipulation }
.legend { position:absolute; top:8%; right:3%; pointer-events:none; color:var(--quiet); font-size:13px }
.legend span { display:flex; align-items:center; gap:9px; margin:.32em 0 }
.legend i { display:block; width:17px; height:2px; background:#f5ead5ab }
.legend span:first-child i, .legend span:last-child i { height:7px; border-radius:2px; background:var(--gold) }
.legend span:last-child i { background:var(--blue) }
section { min-width:0 }
#distribution { height:clamp(24px,5cqh,45px); width:100%; margin-top:1.2cqh }
#distribution[hidden] { display:none }
@container plate (max-height:475px) { #distribution { height:16px; margin-top:1px } }
button, select { font:inherit; color:inherit; border:none; background:none; cursor:pointer; padding:0 }
button { display:inline-flex; align-items:center; justify-content:center; min-height:38px; min-width:38px }
button:focus-visible, select:focus-visible, canvas:focus-visible { outline:2px solid var(--gold); outline-offset:3px }
button:hover, select:hover { color:var(--gold) }
.title, .choose, .measure, .listen, .axis { display:flex; align-items:center; justify-content:space-between; gap:8px }
.title, .axis { color:var(--quiet) }
.label { font-size:11px; font-weight:500; text-transform:uppercase; letter-spacing:.16em; color:var(--gold) }
.follow { gap:7px; font-size:13px }
.follow:before { content:''; width:7px; height:7px; border-radius:50%; border:1px solid currentColor }
.follow[aria-pressed=true] { color:var(--gold) }
.follow[aria-pressed=true]:before { background:currentColor; box-shadow:0 0 8px #e9ca9288 }
.measure { margin:clamp(0px,1.6cqh,20px) 0; flex-wrap:wrap }
h2 { font:400 clamp(48px,5.5cqw,78px)/1 var(--serif,serif); margin:0; letter-spacing:-.035em; white-space:nowrap }
h2 small { font-size:.47em; color:var(--quiet); letter-spacing:0 }
select { font-size:14px; padding:7px 0; background:transparent; width:auto; max-width:90px }
.choose { min-width:159px }
@container plate (min-width:761px) and (min-height:441px) {
  .measure { display:grid; grid-template-columns:100% }
  .choose { justify-content:flex-start; gap:16px }
}
option { background:#171713 }
.arrows { display:flex; gap:5px }
.arrows button { border-radius:50%; border:1px solid #f1ddae55 }
svg { width:18px; height:18px; stroke:currentColor; fill:none; stroke-width:1.5; stroke-linecap:round; stroke-linejoin:round }
.explain { font-size:14px; color:var(--quiet); margin:1.7cqh 0 3.5cqh; max-width:39ch }
.plot { border-block:1px solid #f3dfb031; padding:clamp(9px,2.65cqh,24px) 0 }
.plot .title { margin-bottom:12px }
.plot output { font-size:14px; color:var(--cream) }
.plot canvas { height:clamp(40px,12cqh,115px); cursor:crosshair }
.axis { position:relative; height:16px; font-size:11px; margin-top:5px; letter-spacing:.05em }
.axis span { position:absolute; transform:translateX(-50%) }
.axis span:first-child { transform:none }
.axis span:last-child { transform:translateX(-100%) }
.listen { gap:18px; padding-top:clamp(12px,3cqh,24px) }
.listen button { border:1px solid #e9ca92aa; border-radius:25px; gap:7px; color:var(--gold); font-size:14px;
  padding:10px 16px; min-width:115px; white-space:nowrap }
.listen button:hover { background:#ead19a18; color:var(--cream) }
.listen svg { fill:currentColor; width:13px; stroke:none }
.hint { font-size:13px; line-height:1.35; color:var(--quiet); margin:0 }
@container plate (max-width:970px) {
  .layout { padding:3cqh 3cqw; gap:2.5cqw; grid-template-columns:minmax(0,1fr) 282px }
}
@container plate (max-width:560px) or ((max-width:760px) and (min-height:441px)) or (max-aspect-ratio:5/6) {
  .layout { grid-template-columns:100%; grid-template-rows:minmax(158px,1fr) max-content;
    padding:1cqh 5cqw 2.6cqh; gap:1cqh; min-height:445px }
  .legend { top:4%; right:1%; font-size:11px }
  .legend span { gap:6px; margin:.14em 0 }
  .legend i { width:12px }
  .legend span:first-child i, .legend span:last-child i { height:5px }
  .label { font-size:10px }
  .measure { margin:0; flex-wrap:nowrap }
  h2 { font-size:clamp(36px,7.7cqh,54px) }
  .explain { font-size:13px; max-width:none; margin:1cqh 0 1.8cqh }
  .plot { padding:1.5cqh 0 }
  .plot .title { margin:0 0 4px }
  .plot canvas { height:clamp(35px,8.5cqh,88px) }
  .plot output, .hint { font-size:12px }
  .listen { padding-top:1.8cqh; gap:14px }
  .listen button { min-height:37px; padding:8px 13px }
}
@container plate (min-width:561px) and (max-height:440px) and (min-aspect-ratio:5/6) {
  .layout { min-height:270px; grid-template-columns:minmax(0,1fr) min(43%,300px); padding:2cqh 3cqw }
  h2 { font-size:clamp(29px,5cqw,41px) }
  .label { font-size:10px }
  .legend { font-size:10px }
  .legend i { width:10px }
  .measure { margin:0 }
  .explain { font-size:12px; margin:4px 0 8px }
  .plot { padding:8px 0 }
  .plot .title { margin-bottom:2px }
  .axis { margin-top:0 }
  .listen { padding-top:8px; gap:10px }
  .hint { font-size:11px }
  .listen button { padding:5px 8px; min-width:94px }
}
@container plate (max-width:560px) and (max-height:444px) {
  .layout { min-height:376px; grid-template-rows:minmax(132px,1fr) max-content; padding:0 5cqw 6px }
  .plot { padding:4px 0 }
  .explain { font-size:12px; margin:2px 0 6px }
  .listen { padding-top:7px }
  .plot canvas { height:31px }
  .axis { margin-top:1px }
  .title { min-height:26px }
  .title .follow { min-height:30px }
}
@container plate (max-height:320px) and (min-width:561px) {
  .legend { display:none }
  .layout { min-height:222px }
  .plot { padding:4px 0 }
  .plot canvas { height:30px }
  .axis { height:13px }
  .title .follow { min-height:28px }
  .hint { font-size:10px }
}
@container plate (min-width:561px) and (max-width:760px) and (max-height:440px) {
  .layout { grid-template-columns:minmax(0,1fr) 260px }
  .plot .label { letter-spacing:.09em }
}
@container plate (max-width:340px) {
  h2 { font-size:31px }
  .measure { gap:3px }
  .choose { min-width:149px; gap:4px }
}
`

// A visual excitation estimate from bridge overlap and closeness to the
// first few string partials. Scores and manual playing use the same path.
const excitation=Array.from({length:88},(_,key)=>{
  const f=440*2**((key-48)/12)
  return modes.map(({hz,weights,loss})=>{
    let power=.008 // broadband hammer transient
    for(let n=1;n<=8;n++){
      const d=(n*f-hz)/(loss/(2*Math.PI)+4)
      power+=1/(1+d*d)/n**1.7
    }
    return power*weights[key]**2
  })
})

export function mountBoard(element, onAudition, requestDraw=()=>{}, onFollow=()=>{}) {
  const container=document.createElement('div')
  element.append(container)
  const root=container.attachShadow({mode:'open'})
  const arrow=sign=>`<button type="button" aria-label="${sign<0?'Previous':'Next'} mode" data-shift="${sign}">
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="${sign<0?'M15 5 8 12 15 19':'M9 5 16 12 9 19'}"/></svg></button>`
  root.innerHTML=`<style>${styles}</style>
    <div class="layout">
      <figure>
        <canvas id="map" aria-label="Soundboard seen from above, with the keyboard to the left. Select a bridge point to play a note."></canvas>
        <div class="legend"><span><i></i>Up</span><span><i></i>Node</span><span><i></i>Down</span></div>
      </figure>
      <section aria-label="Soundboard modes">
        <div class="title"><span class="label">Soundboard mode</span>
          <button type="button" class="follow" aria-pressed="false" title="Follow the most energetic of the 40 modes">Follow notes</button></div>
        <div class="measure">
          <h2><span id="hz"></span> <small>Hz</small></h2>
          <div class="choose"><select aria-label="Vibration mode">${modes.map((m,i)=>
            `<option value="${i}">${String(i+1).padStart(2,'0')} / 40</option>`).join('')}</select>
            <div class="arrows">${arrow(-1)}${arrow(1)}</div></div>
        </div>
        <canvas id="distribution" hidden role="img" aria-label="Smoothed simulated energy from mode 1 through 40. Gold marks the displayed mode."></canvas>
        <p class="explain"></p>
        <div class="plot">
          <div class="title"><span class="label">Bridge displacement</span><output></output></div>
          <canvas id="chart" tabindex="0" role="slider" aria-label="Play a bridge point. Use arrow keys to choose a note, then Enter to play." aria-valuemin="21" aria-valuemax="108"></canvas>
          <div class="axis" aria-hidden="true">${[21,36,48,60,72,84,96,108].map(m=>
            `<span style="left:${100*(m-20.5)/88}%">${pitch(m)}</span>`).join('')}</div>
        </div>
        <div class="listen">
          <button type="button" id="play"><svg aria-hidden="true" viewBox="0 0 16 16"><path d="M2 1 15 8 2 15Z"/></svg><span></span></button>
          <p class="hint">Tap a point or bar. Each mode is scaled to its peak.</p>
        </div>
      </section>
    </div>`

  const get=s=>root.querySelector(s)
  const map=get('#map'), chart=get('#chart'), dropdown=get('select'), follow=get('.follow')
  const plot=makePlot(map,chart)
  const rings=new Float32Array(88), scores=new Float32Array(modes.length)
  const tracker=modeTracker(modes.length), distribution=get('#distribution')
  const caption=get('.title .label')
  let index=9, selected=60, hover, following=false, disposed=false, simulated=false, total=0
  let distributionRatio,requested
  function drawDistribution(resize=false) {
    if(distribution.hidden)return
    const portion=total>0 ? Math.round(100*tracker.averaged[index]/total) : 0
    const label=total>0?'Mode energy · '+portion+'%':'Mode energy · silent'
    if(caption.textContent!==label)caption.textContent=label
    const ratio=Math.min(2,devicePixelRatio||1)
    // A tick can change the percentage in the caption. Don't force layout
    // by reading CSS dimensions right after that write on every frame.
    if(resize || ratio!==distributionRatio) {
      distributionRatio=ratio
      const w=Math.round(distribution.clientWidth*ratio),h=Math.round(distribution.clientHeight*ratio)
      if(distribution.width!==w)distribution.width=w
      if(distribution.height!==h)distribution.height=h
    }
    const {width:w,height:h}=distribution
    const ctx=distribution.getContext('2d'), step=w/modes.length
    ctx.clearRect(0,0,w,h)
    const peak=Math.max(...tracker.averaged)
    for(let i=0;i<modes.length;i++){
      const size=peak?Math.max(ratio,h*tracker.averaged[i]/peak):ratio
      ctx.fillStyle=i===index?'#edcc92':size===ratio?'#ffffff4d':'#83c5cf'
      ctx.fillRect(Math.round((i+.15)*step),h-size,Math.round(.68*step),size)
    }
  }
  const refresh=()=>{
    const {hz,weights}=modes[index], midi=hover??selected, note=pitch(midi)
    const value=Math.round(100*weights[midi-21]/Math.max(...weights.map(Math.abs)))
    get('#hz').textContent=hz.toFixed(1)
    dropdown.value=String(index)
    get('#play span').textContent='Play '+note
    follow.setAttribute('aria-pressed',following)
    distribution.hidden=!(following && simulated)
    if(distribution.hidden)caption.textContent='Soundboard mode'
    else drawDistribution(true)
    get('.explain').textContent=!following
      ?'Gold and blue regions move in opposite directions. Pale lines mark nodes that stay still.'
      :simulated
        ?'Bars show the energy in each simulated mode, averaged briefly to steady the map.'
        :'The map estimates the strongest mode from the notes. Rings mark sounding keys.'
    if(following && simulated && container.clientHeight<=444) {
      get('.explain').textContent='Smoothed energy across 40 simulated modes.'
    }
    get('output').textContent=note+'   '+(value>0?'+':'')+value+'%'
    get('output').title='Signed displacement relative to the largest bridge displacement in this mode'
    chart.setAttribute('aria-valuenow',midi)
    chart.setAttribute('aria-valuetext',note)
    plot.draw(index,midi,rings)
  }
  function visibility(){
    requested=undefined
    plot.useWorker(following&&!document.hidden)
  }
  document.addEventListener('visibilitychange',visibility)
  function followNotes(on){
    if(on===following)return
    following=on
    visibility()
    tracker.reset();total=0
    // The fixed mode and bridge rings use the key poses alone. Only the
    // energy tracker needs the second, audio-rate mechanical simulation.
    onFollow(on)
  }
  const change=value=>{
    index=(value+modes.length)%modes.length
    followNotes(false)
    refresh()
  }
  dropdown.onchange=()=>change(Number(dropdown.value))
  for(const button of root.querySelectorAll('[data-shift]')) button.onclick=()=>change(index+Number(button.dataset.shift))
  follow.onclick=()=>{followNotes(!following);refresh();requestDraw()}
  const play=midi=>{
    selected=midi
    hover=undefined
    refresh()
    onAudition(midi)
  }
  get('#play').onclick=()=>play(selected)
  for(const panel of [map,chart]) {
    panel.onpointermove=event=>{
      if (event.pointerType==='touch')return
      const value=plot.pick(event)
      if (value!==hover) {
        hover=value
        if(panel===map)panel.style.cursor=value?'pointer':'default'
        refresh()
      }
    }
    panel.onpointerleave=()=>{if(hover!=null){hover=undefined;refresh()}}
    panel.onclick=e=>{const midi=plot.pick(e); if(midi)play(midi)}
  }
  chart.onkeydown=e=>{
    const shift=({ArrowLeft:-1,ArrowRight:1,ArrowDown:-1,ArrowUp:1,Home:-88,End:88})[e.key]
    if(shift) {
      selected=Math.min(108,Math.max(21,selected+shift))
      hover=undefined
      refresh()
    } else if(e.key==='Enter'||e.key===' ') play(selected)
    else return
    e.preventDefault()
    e.stopPropagation()
  }
  const resize=()=>{if(!disposed){plot.resize();refresh()}}
  const observer=new ResizeObserver(resize)
  observer.observe(map); observer.observe(chart); observer.observe(distribution); resize()
  document.fonts?.ready.then(resize)
  function update(notes,pedal,time,energy) {
    if(disposed)return
    let changed=false
    for(let i=0;i<88;i++) {
      const event=notes.get(21+i)
      let amp=0
      if(event) {
        const age=event.elapsed-(event.delay||0)
        const free=pedal||i>70||event.damper>.1||event.key>.1
        if(age>=0) amp=Math.sqrt(event.velocity/127)*Math.exp(-age*(free?1.8:10))
      }
      const value=Math.round(amp*48)/48
      changed ||= Math.abs(rings[i]-value)>.001
      rings[i]=value
    }
    if(following) {
      const clock=Number.isFinite(time)?time:performance.now()/1000
      const live=energy!=null
      if(!live) {
        scores.fill(0)
        for (let i=0;i<88;i++) if(rings[i]) {
          for(let j=0;j<modes.length;j++)scores[j]+=excitation[i][j]*rings[i]**2
        }
      }
      const current=requested??index
      const result=tracker.measure(live?energy:scores,clock,current,live)
      const redraw=simulated!==live
      const updateBars=live && (result.total>0 || total>0)
      simulated=live
      total=result.total
      if(current!==result.index){
        requested=result.index
        plot.prepare(requested,()=>{
          index=result.index
          requested=undefined
          refresh()
        })
        if(requested===undefined)return
      }
      if(redraw){refresh();return}
      if(updateBars)drawDistribution()
    }
    if(changed)plot.draw(index,hover??selected,rings)
  }
  function dispose(){
    disposed=true
    document.removeEventListener('visibilitychange',visibility)
    followNotes(false)
    observer.disconnect()
    container.remove()
  }
  return {update,dispose}
}
