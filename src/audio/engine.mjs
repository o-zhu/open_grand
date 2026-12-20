import {Transport} from './transport.mjs'
import {makeDSP} from './voicing.mjs'
import fit from './model.json' with {type:'json'}

// Tools and acoustic studies can specify an arbitrary calibration.
export class Engine extends Transport {
  constructor(module,scale,rate,params=fit,lune=null){
    super(makeDSP(module,scale,rate,params),rate,lune)
  }
}
