import {execFileSync} from 'node:child_process'
import {existsSync,mkdtempSync,readFileSync,rmdirSync,unlinkSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
const root=fileURLToPath(new URL('../',import.meta.url))
const cc=process.env.WASM_CC || 'clang'
export const src=path=>readFileSync(join(root,path))
export function isolated(name){
  const temp=mkdtempSync(join(tmpdir(),'open-grand-probe-')), target=join(temp,'probe.wasm')
  try {
    // Match the numerical settings in tools/dsp.sh.
    execFileSync(cc,['--target=wasm32','-std=c23','-O3','-nostdlib','-msimd128','-ffast-math',
      '-fno-math-errno','-fno-builtin','-Wall','-Wno-unused-variable','-Wl,--no-entry',
      '-Wl,--strip-all','-Wl,--export-dynamic','-Wl,--allow-undefined',
      '-o',target,'tests/'+name+'.c'],{cwd:root})
    return new WebAssembly.Instance(new WebAssembly.Module(readFileSync(target)),{env:Math}).exports
  } finally {
    if(existsSync(target))unlinkSync(target)
    rmdirSync(temp)
  }
}
