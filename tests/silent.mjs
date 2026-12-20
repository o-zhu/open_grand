// Headless WebKit can still play through the Mac's speakers. Keep a real
// running audio clock, but interpose a zero-gain node at the speaker input
// in these test documents only. Worklet taps and exported files are upstream.
export async function muteOutput(target){
  await target.addInitScript(()=>{
    if(!window.AudioContext)return
    const Native=window.AudioContext
    window.AudioContext=class extends Native{
      constructor(...args){
        super(...args)
        const mute=this.createGain()
        mute.gain.value=0
        Object.defineProperty(this,'destination',{value:mute})
        mute.connect(super.destination)
      }
    }
  })
}
