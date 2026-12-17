// Interpretive landmarks [written measure, quarter notes/minute, singing voice velocity].
// The breath before each return is part of the time map, shared by sound and notation.
const readings = {
  debussy: [
    [1,57,56],[1.25,58,64],[2,67,55],[3,68,59],[4,65,54],[4.8,53,49],
    [5,65,56],[5.55,71,66],[6.85,64,53],[7.45,71,72],[8.6,61,61],[8.97,46,48],
    [9,61,57],[10,65,61],[11,70,67],[13,62,52],[14.85,45,42],
    [15,53,55],[16,62,57],[17,55,57],[18.8,62,61],[19,59,60],[21,67,69],
    [23,76,78],[24.6,80,85],[25,67,72],[26,53,51],[26.85,40,41],
    [27,78,55],[29.4,86,66],[30.9,76,55],[31,81,67],[33.5,87,74],[34.85,70,57],
    [35,83,65],[37,91,75],[39,98,86],[40.6,102,92],[41,89,98],[42,83,82],[42.95,54,55],
    [43,71,52],[45,77,63],[46,76,55],[47,74,62],[49,62,53],[50.85,42,38],
    [51,57,48],[53,64,53],[54.85,53,47],[55,61,52],[57.5,69,64],[58.9,50,51],
    [59,62,58],[61,65,53],[63,58,47],[64,54,48],[65.8,44,42],
    [66,71,48],[67,68,51],[69,61,46],[70.95,44,38],[71,55,43],[72,37,39],[73,31,30],
  ],
  chopin: [
    [0,48,63],[1,52,67],[2,54,59],[4,51,57],[5,55,64],[7,50,57],[8.7,53,71],[10,49,56],
    [11,53,63],[12.7,43,70],[13,51,66],[15,54,71],[16,61,79],[17,64,97],[18,56,84],
    [19,50,63],[20,53,69],[21.9,45,53],[22,43,50],[23,40,45],[24,43,48],[26,34,35],
  ],
  bach: [
    [1,65,62],[3,69,68],[4.9,64,55],[6,68,63],[10,71,71],[12,66,60],[17,70,72],[20,66,64],
    [23,71,77],[25,67,68],[28,71,77],[31.8,66,58],[33,65,64],[34,60,57],[34.9,43,43],[35,47,58],
  ],
  satie: [[1,69,55],[5,70,61],[9,72,73],[13,68,57],[17,70,62],[22,69,65],[26,73,69],[31,66,57],[34,69,61],[39.9,48,44],[40,66,56],[43,69,59],[46,61,53],[48,45,38]],
  bells: [
    [1,70,59],[2,69,58],[3,68,61],[4,67,65],[4.8,53,46],
    [5,77,65],[6,80,65],[7,83,72],[8,81,72],[8.75,69,67],
    [9,76,78],[10,78,76],[11,81,80],[12,79,78],[12.75,61,63],
    [13,66,64],[13.6,61,71],[14,65,56],[15,56,50],[16,47,44],[17,38,33]
  ],
  rain: [[1,62,62],[3,65,69],[4.9,54,51],[5,64,64],[7,68,72],[8.9,50,53],[9,66,70],[11,72,83],[12.8,58,67],[13,60,58],[15,56,54],[16,45,49],[17,35,37]],
}
const clamp = (v,a,b)=>Math.max(a,Math.min(b,v))
const round = q=>Math.round(q*1e6)/1e6
function phrase(curve,x,col) {
  const next = curve.findIndex(row=>row[0]>x)
  if (next < 1) return curve[next < 0 ? curve.length-1 : 0][col]
  const a = curve[next-1], b = curve[next]
  return a[col] + (b[col]-a[col]) * (1-Math.cos(Math.PI*(x-a[0])/(b[0]-a[0])))/2
}

function changes(id,bar) {
  const n = bar.number
  if (id === 'bells') return n===15 ? [0,2] : [0]
  if (id === 'satie' || id === 'rain') return [0]
  if (id === 'bach') return n < 33 ? [0,2] : n === 35 ? [0] : [0,1,2,3]
  if (id === 'chopin') {
    // Hold through repeated chords, clear on chromatic movement.
    const keys = new Map()
    for (const event of bar.notes) if (event.staff === 2) {
      keys.set(event.q,(keys.get(event.q) || '') + ',' + event.midi)
    }
    let last
    const points = [0]
    for (const [q,key] of keys) {
      if (q && (last !== key || q === 2)) points.push(q)
      last = key
    }
    return points
  }
  if (id === 'debussy') {
    if (n < 5 || n === 15 || n === 17 || n >= 71) return [0]
    if (n >= 19 && n <= 24) return [0,1.5,3]
    if (n >= 27 && n < 43 || n >= 66 && n <= 69) return [0,1.5,3]
    if (n >= 43 && n <= 46) return [0]
    return [0,3]
  }
  return []
}

function timeline(sequence, id) {
  const curve = readings[id]
  let bpm = 90, time = 0, count = 0
  const bars = [], requests = [], wedges = new Map(), levels = new Map(), ramps = []
  for (const bar of sequence) {
    const {span,number} = bar
    count += bar.notes.length
    if (count > 100000) throw new Error('The expanded score is too long.')
    const points = new Set([0,span])
    const refresh = changes(id,bar)
    for (const q of refresh) points.add(q)
    for (const e of bar.notes) { points.add(e.q); points.add(round(e.q+e.duration)) }
    const tempos = new Map()
    for (const mark of bar.marks) {
      const q = clamp(mark.q,0,span)
      points.add(q)
      if (mark.bpm) tempos.set(q,clamp(mark.bpm,8,600))
    }
    if (curve) for (let q=.125;q<span;q+=.125) points.add(q)
    const clock = new Map()
    let prev = 0
    for (const q of [...points].sort((a,b)=>a-b)) {
      const phase = (prev+q)/2/span
      const breath = curve ? 1 + .031*Math.cos(phase*2*Math.PI) + .012*Math.sin(phase*4*Math.PI+number) : 1
      const speed = curve ? phrase(curve,number+phase,1) : bpm
      time += (q-prev)*60/speed * breath * (bar.fermata && curve ? 1.3 : 1)
      if (tempos.has(q)) bpm = tempos.get(q)
      clock.set(q,time)
      prev = q
    }
    const at = q=>clock.get(clamp(round(q),0,span))
    for (const q of refresh) requests.push({time:at(q),pedal:'change'})
    for (const mark of bar.marks) {
      const {part,level,pedal,wedge,number} = mark, t = at(mark.q)
      if (pedal && !curve) requests.push({time:t,pedal})
      if (level) {
        if (!levels.has(part)) levels.set(part,[])
        levels.get(part).push({time:t,level})
      }
      if (wedge) {
        const key = part+'-'+number
        const start = wedges.get(key)
        if (wedge === 'stop') {
          if (start) ramps.push({...start,end:t})
          wedges.delete(key)
        } else wedges.set(key,{part,time:t,delta:wedge === 'crescendo' ? 15 : -15})
      }
    }
    bars.push({bar,at})
  }
  for (const l of levels.values()) l.sort((a,b)=>a.time-b.time)
  function velocity(e,bar,t) {
    if (curve) return phrase(curve,bar.number+e.q/bar.span,2)
    const level = levels.get(e.part)?.findLast(x=>x.time<=t)?.level || 69
    const ramp = ramps.find(r=>r.part===e.part && t>=r.time && t<r.end)
    return level + (ramp ? ramp.delta*(t-ramp.time)/(ramp.end-ramp.time) : 0)
  }
  return {bars,requests,velocity,duration:time}
}

function pedalTrack(requests,offset,duration) {
  const events = []
  let held = false
  function set(time,down) {
    time = clamp(time-offset,0,duration)
    if (held !== down) {
      events.push({time:Math.max(events.at(-1)?.time || 0,time),down})
      held = down
    }
  }
  for (const {time,pedal} of requests.sort((a,b)=>a.time-b.time)) {
    if (pedal === 'change') {
      set(time+.015,false)
      set(time+.085,true)
    } else if(Number.isFinite(Number(pedal))){
      const amount=clamp(Number(pedal)/100,0,1)
      set(time,amount===0||amount===1?!!amount:amount)
    } else set(time,!['stop','no','discontinue'].includes(pedal))
  }
  set(duration+offset,false)
  return events
}

function decorate(note, e, id) {
  if (!(e.trill || e.turn) || note.duration < .21) return [note]
  const natural = (step) => 'FCGDAEB'.indexOf(step)<e.fifths ? 1 : 'BEADGCF'.indexOf(step)<-e.fifths ? -1 : 0
  const degree = step=>'C D EF G A B'.indexOf(step) + natural(step)
  const index = 'CDEFGAB'.indexOf(e.step)
  const p = note.midi
  const above = p + ((degree('CDEFGAB'[(index+1)%7])-p+240)%12 || 1)
  const below = p - ((p-degree('CDEFGAB'[(index+6)%7])+240)%12 || 1)
  const pitches = e.turn ? (id === 'chopin' ? [p,p+2,p,p-1,p] : [above,p,below,p]) :
    Array.from({length:Math.min(81,Math.floor(note.duration*5)*2+1)},(_,i)=>i%2?above:p)
  const part = note.duration / pitches.length
  return pitches.map((midi,i)=>({...note,midi,time:note.time+i*part,duration:part*.95,velocity:note.velocity-(i%2)*6})).filter(n=>n.midi>=21 && n.midi<=108)
}

export function perform(music,id) {
  const {bars,requests,velocity,duration:total} = timeline(music.sequence,id)
  const ties = new Map(), attacks = [], cues = []
  const expressive = !!readings[id]
  for (const {bar,at} of bars) {
    const groups = new Map()
    for (const e of bar.notes) {
      if (!groups.has(e.q)) groups.set(e.q,[])
      groups.get(e.q).push(e)
    }
    for (const [q,group] of [...groups].sort((a,b)=>a[0]-b[0])) {
      const time = at(q)
      const cue = {index:bar.index,q,time}
      cues.push(cue)
      const highest = Math.max(...group.map(e=>e.midi))
      const graceCount = Math.max(...group.map(e=>e.grace))
      const graceStep = Math.min(.077,.28/Math.max(1,graceCount))
      const sorted = group.slice().sort((a,b)=>a.midi-b.midi)
      for (const [i,e] of sorted.entries()) {
        const {midi,voice,staff,part} = e
        const key = [part,voice,midi].join('/')
        const prior = ties.get(key)
        if (e.tieIn && prior && Math.abs(prior.end-time)<.001) {
          prior.end = at(q+e.duration)
          if (!e.tieOut) ties.delete(key)
          continue
        }
        const melody = midi === highest && staff === 1
        const beat = q===0 ? 2 : q%1===0 ? .5 : -1.5
        const shading = Math.sin(midi*17.3 + time*9.61)
        let balance = melody ? 0 : staff===2 ? -13 : -8
        if (id === 'bells') {
          if(staff===2) balance=q===0?-12:-19
          else if(midi>84)balance+=Math.min(11,(midi-84)*.74)
        }
        if (id === 'bach') balance = (q%2===0 ? 0 : q%1===0 ? -2 : -8)
        if (id === 'chopin' && staff===2) balance = -21+(i===0?3:0)
        if (id === 'debussy' && staff===2 && q===0) balance += 5
        const base = e.level || velocity(e,bar,time)
        const v = base + e.accent + (expressive ? balance+beat+shading*2.3 : 0) - (e.grace?10:0)
        // All members of an unrolled chord share an acoustic onset.
        // Voicing changes finger timing and speed, never impact time.
        const arp = e.arp ? (e.arp>0 ? i : group.length-i-1)*.032 : 0
        const grace = e.grace ? (graceCount-e.grace+1)*graceStep : 0
        const onset = time+arp-grace
        // Seeking to a chord must include the earliest hammer, including a
        // grace attack or an explicitly notated roll.
        cue.time = Math.min(cue.time,onset)
        const note = {midi,time:onset,velocity:clamp(Math.round(v),1,127),end:e.grace?onset+graceStep*.88:at(q+e.duration),gate:e.gate,e}
        if (e.tieOut) ties.set(key,note)
        attacks.push(note)
      }
    }
  }
  // A doubled unison on two written staves still has only one hammer.
  const merged = [], last = new Map()
  for (const a of attacks.sort((a,b)=>a.time-b.time)) {
    const prior = last.get(a.midi)
    if (prior && prior.e.q === a.e.q && Math.abs(prior.time-a.time)<.04) {
      prior.end = Math.max(prior.end,a.end)
      prior.velocity = Math.max(prior.velocity,a.velocity)
    } else {
      if (prior) prior.end = Math.min(prior.end,a.time-.018)
      merged.push(a)
      last.set(a.midi,a)
    }
  }
  const offset = expressive ? (merged[0]?.time || 0)-.08 : Math.min(0,merged[0]?.time || 0)
  const notes = merged.flatMap(({midi,velocity,time,end,gate,e})=>decorate({
    midi,velocity,time:time-offset,duration:Math.max(.02,(end-time)*gate),staff:e.staff,voice:e.voice,
  },e,id)).sort((a,b)=>a.time-b.time)
  let priorCue = 0
  for (const cue of cues) {
    cue.time = Math.max(priorCue,cue.time-offset)
    priorCue = cue.time
  }
  const duration = notes.reduce((t,n)=>Math.max(t,n.time+n.duration),total-offset)
  const pedals = pedalTrack(requests,offset,duration)
  return {notes,pedals,duration,cues}
}
