// Lower the middle of the controller range without losing pianissimo,
// fortissimo or Note On with velocity zero (Note Off).
export function midiVelocity(v,touch){
  const dip=touch==='gentle'?18:touch==='balanced'?9:0
  if(!dip||!v)return v
  const x=(v-1)/126
  return Math.round(v-4*dip*x*(1-x))
}

// Web MIDI exposes every endpoint, including virtual and split keyboards.
// Only the last owner of a pitch can put its damper back down.
export function midiInput(access,{press,release,pedal,connected}){
  const ports=new Map(),channels=new Set()
  function lift(channel,key){
    if(!channel.keys.delete(key))return
    for(const other of channels)if(other.keys.has(key))return
    release(key)
  }
  function controller(channel,key,value){
    if((channel[key]||0)===value)return
    channel[key]=value
    let max=0
    for(const other of channels)max=Math.max(max,other[key]||0)
    pedal(key,max)
  }
  function reset(channel,notes,controls){
    if(notes)for(const key of channel.keys)lift(channel,key)
    if(controls)for(const cc of [64,66,67])controller(channel,cc,0)
  }
  function message(bank,data){
    const [status,key,v]=data,type=status>>4,id=status&15
    if(data.length!==3||![8,9,11].includes(type))return
    if(type!==11&&(key<21||key>108))return
    if(!bank[id]){
      bank[id]={keys:new Set()}
      channels.add(bank[id])
    }
    const channel=bank[id]
    if(type===9&&v){
      // A repeated Note On retriggers the action even without a preceding Up.
      press(key,v)
      channel.keys.add(key)
    }else if(type!==11)lift(channel,key)
    else if(key===64||key===66||key===67)controller(channel,key,v)
    else if(key===120||key===121||key===123)reset(channel,key!==121,key!==123)
  }
  function detach(port){
    port.onmidimessage=null
    for(const channel of ports.get(port)){
      if(!channel)continue
      reset(channel,true,true)
      channels.delete(channel)
    }
    ports.delete(port)
  }
  function connect(){
    const inputs=new Set(access.inputs.values())
    for(const port of ports.keys())if(!inputs.has(port))detach(port)
    for(const port of inputs)if(!ports.has(port)){
      const bank=[]
      ports.set(port,bank)
      port.onmidimessage=e=>message(bank,e.data)
    }
    connected(ports.size)
  }
  access.onstatechange=connect
  connect()
  return {
    clearKeys(){for(const channel of channels)channel.keys.clear()},
    clearPedals(){for(const channel of channels)for(const cc of [64,66,67])channel[cc]=0},
    disconnect(){
      access.onstatechange=null
      for(const port of ports.keys())detach(port)
    }
  }
}
