// Reproducible dry pedal tests. The sampler and the model receive exactly
// the same gestures. No measurements are used to generate this schedule.
const centers=[18,44,68,91,115]
export function gestures(){
  const jobs=[]
  // Both sides of each layer transition plus the five calibration velocities.
  for(const lift of [650,420,880,1250])
    for(const v of [...centers,31,32,56,57,79,80,103,104])
      for(let key=21;key<=108;key++)jobs.push({set:'grid',key,v,lift})

  // Quiet F6 and nearby damped keys, with the 650 ms cases counted above.
  for(let lift=500;lift<=750;lift+=5)if(lift!==650)
    for(const v of [18,31])
      for(const key of [80,81,82,83,85,87,88,89,90,91])jobs.push({set:'soft',key,v,lift})

  // Separate timing check. Draw an integer millisecond from each of three
  // ranges for each key and velocity, excluding multiples of 5 ms.
  let seed=192653
  for(const low of [383,683,983])
    for(const v of [...centers,25,40,63,87,109])
      for(let key=21;key<=108;key++){
        let lift
        do{
          seed=seed*16807%2147483647
          lift=low+Math.floor(seed*300/2147483647)
        }while(lift%5===0)
        jobs.push({set:'timing',key,v,lift})
      }
  return jobs
}
