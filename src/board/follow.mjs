// Mode selection for the display. Use elapsed seconds so sampling rate
// changes do not change the averaging time or shorten the mode hold.
export function modeTracker(count) {
  const averaged=new Float64Array(count)
  let clock, changed, source, silent
  function reset() {
    averaged.fill(0)
    clock=source=undefined
    changed=-Infinity
    silent=true
  }
  reset()
  function measure(values, now, current, simulated) {
    const elapsed=now-clock
    if(source!==simulated || elapsed<0 || elapsed>1)reset()
    const mix=(silent || !simulated) ? 1 : -Math.expm1(-elapsed/.09)
    clock=now
    source=simulated
    let winner=current,total=0,active=false
    for (let i=0;i<count;i++) {
      const e=Number.isFinite(values[i]) && values[i]>0 ? values[i] : 0
      active ||= e>0
      averaged[i]+=mix*(e-averaged[i])
      if(averaged[i]>averaged[winner])winner=i
      total+=averaged[i]
    }
    // An explicit all-zero block means silence even with notes held or
    // estimates still fading. Preserve the last map for inspection.
    silent=!active
    if(silent) {
      averaged.fill(0)
      return {index:current,total:0}
    }
    if(now-changed>=.28 && averaged[winner]>1.18*averaged[current]) {
      current=winner
      changed=now
    }
    return {index:current,total}
  }
  return {averaged,measure,reset}
}
