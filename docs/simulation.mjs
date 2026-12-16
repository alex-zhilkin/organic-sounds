import {createInstrument} from './motion.mjs';
let instrument;
self.onmessage=async ({data})=>{
  try {
    if(data.points) instrument=await createInstrument(data.points);
    const result=instrument.sample(data.n||0,data.temp,data.pull);
    self.postMessage(result,[result.coords.buffer]);
  } catch(error){self.postMessage({error:String(error)})}
};
