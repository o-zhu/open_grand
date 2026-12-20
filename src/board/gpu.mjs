// One workgroup per packed block of 16 points. Each thread accumulates
// four points at eight instants, following the SIMD 32-row reduction.
const code=`
@group(0) @binding(0) var<storage,read> basis: array<vec4f>;
@group(0) @binding(1) var<storage,read> samples: array<f32>;
@group(0) @binding(2) var<storage,read_write> energy: array<vec4f>;
var<workgroup> partial:array<vec4f,96>;

@compute @workgroup_size(4,24)
fn main(@builtin(workgroup_id) group:vec3u, @builtin(local_invocation_id) local:vec3u){
  let start = (local.y / 4u) * 32u + local.y % 4u;
  var u:array<vec4f,8>;
  for(var m=0u; m<176u; m++){
    let h=basis[(group.x*176u+m)*4u+local.x];
    for(var i=0u; i<8u; i++){
      u[i]+=h*samples[(start+4u*i)*176u+m];
    }
  }
  var sum=vec4f();
  for(var i=0u; i<8u; i++){sum+=u[i]*u[i];}
  partial[local.y*4u+local.x]=sum;
  workgroupBarrier();
  if(local.y==0u){
    var total=vec4f();
    for(var i=local.x; i<96u; i+=16u){
      total+=partial[i]+partial[i+4u]+partial[i+8u]+partial[i+12u];
    }
    energy[group.x*4u+local.x]=total;
  }
}`

export async function gpuProjector({index,values},reference){
  const adapter=await navigator.gpu?.requestAdapter()
  if(!adapter||adapter.info?.isFallbackAdapter||adapter.isFallbackAdapter)return
  const device=await adapter.requestDevice()
  let active=true,verified=false
  function disable(){active=false;device.destroy()}
  device.lost.then(()=>{active=false})
  device.onuncapturederror=disable
  try{
    const module=device.createShaderModule({code})
    const pipeline=await device.createComputePipelineAsync({layout:'auto',compute:{module,entryPoint:'main'}})
    const buffer=(size,usage)=>device.createBuffer({size,usage})
    const B=GPUBufferUsage,size=values.byteLength/176
    const padding=new Float32Array(192*176)
    const basis=buffer(values.byteLength,B.STORAGE|B.COPY_DST)
    const input=buffer(padding.byteLength,B.STORAGE|B.COPY_DST)
    const energy=buffer(size,B.STORAGE|B.COPY_SRC)
    const readback=buffer(size,B.COPY_DST|B.MAP_READ)
    device.queue.writeBuffer(basis,0,values)
    const group=device.createBindGroup({layout:pipeline.getBindGroupLayout(0),
      entries:[basis,input,energy].map((buffer,binding)=>({binding,resource:{buffer}}))})
    return async samples=>{
      const rows=samples.length/176
      if(!active||rows<128||rows>192||!Number.isInteger(rows))return
      let timer
      try{
        if(rows<192){padding.set(samples);padding.fill(0,samples.length)}
        device.queue.writeBuffer(input,0,rows===192?samples:padding)
        const commands=device.createCommandEncoder()
        const pass=commands.beginComputePass()
        pass.setPipeline(pipeline)
        pass.setBindGroup(0,group)
        pass.dispatchWorkgroups(size/64)
        pass.end()
        commands.copyBufferToBuffer(energy,0,readback,0,size)
        device.queue.submit([commands.finish()])
        // Use the display’s 8 ms recovery threshold as the readback limit.
        const mapped=await Promise.race([readback.mapAsync(GPUMapMode.READ).then(()=>true),
          new Promise(resolve=>{timer=setTimeout(resolve,8)})])
        if(!mapped||!active){disable();return}
        const packed=new Float32Array(readback.getMappedRange())
        const out=new Float32Array(106*72)
        for(let i=0;i<index.length;i++){
          const v=packed[i]
          if(!(v>=0&&v<Infinity))throw Error('Invalid plate energy')
          out[index[i]]=Math.sqrt(v/rows)
        }
        readback.unmap()
        // Validate the first non-silent result against the exact SIMD path.
        if(!verified){
          const ref=reference(samples)
          let peak=0,error=0
          for(let i=0;i<out.length;i++){
            peak=Math.max(peak,ref[i])
            error=Math.max(error,Math.abs(out[i]-ref[i]))
          }
          if(!(error<=peak*3e-6))disable()
          verified=peak>0
          return ref
        }
        return out
      }catch{disable()}
      finally{clearTimeout(timer)}
    }
  }catch{disable()}
}
