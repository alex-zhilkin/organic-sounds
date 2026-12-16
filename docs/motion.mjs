import {LammpsClient} from './engine/client.js';

// A bead-chain musical toy in reduced units. The initial coordinates give the
// chain its shape. Interactions are illustrative, with no peptide force field.
export async function createInstrument(points) {
  const engine=await LammpsClient.create({print:()=>{},printErr:console.warn});
  engine.start();
  const n=points.length;
  const bound=Math.max(120,n*4);
  const lines=['Organic Sounds','',n+' atoms',(n-1)+' bonds','1 atom types','1 bond types',
    '',...['x','y','z'].map(k=>[-bound,bound,k+'lo',k+'hi'].join(' ')),'','Atoms',''];
  points.forEach((p,i)=>lines.push([i+1,1,1,...p].join(' ')));
  lines.push('','Bonds','');
  for(let i=1;i<n;i++)lines.push([i,1,i,i+1].join(' '));
  engine.writeFile('shape.dat',lines.join('\n')+'\n');
  let temp=1.45,pulling=false;
  const start=()=>engine.runScript([
    'clear','units lj','atom_style bond','boundary f f f','read_data shape.dat',
    'mass * 1','bond_style harmonic','bond_coeff 1 60 3.8',
    'pair_style lj/cut 8.5','pair_coeff * * 0.85 3.55','pair_modify shift yes',
    'special_bonds lj 0 1 1','neighbor 1.2 nsq','neigh_modify every 1 delay 0 check yes',
    'group first id 1','group last id '+n,
    'variable heat equal '+temp,'variable pull equal '+(pulling?6:0),
    'variable opposite equal -v_pull',
    'velocity all create '+temp+' 92122 mom yes','fix move all nve',
    'fix bath all langevin v_heat 1 1.8 321432 zero yes',
    'fix left first addforce v_opposite 0 0','fix right last addforce v_pull 0 0',
    'timestep 0.008','thermo 1000000','run 0'].join('\n'));
  start();
  return {
    sample(steps,temperature=temp,pull=pulling){
      if(!Number.isFinite(temperature)||temperature<.05||temperature>4)throw Error('Invalid temperature');
      if(temp!==temperature){
        temp=temperature;engine.runCommand('variable heat equal '+temp);
      }
      if(pulling!==pull){
        pulling=pull;engine.runCommand('variable pull equal '+(pull?6:0));
      }
      if(steps<0)start();
      if(steps>0)engine.advance(steps);
      const {positions,ids,count}=engine.syncParticles({copy:false});
      if(count!==n)throw Error('Lost particle');
      const coords=new Float32Array(positions.length);
      for(let i=0;i<n;i++)coords.set(positions.subarray(i*3,i*3+3),3*(Number(ids[i])-1));
      if(!coords.every(Number.isFinite))throw Error('Invalid coordinates');
      return {coords,step:Number(engine.getCurrentStep())};
    },
    close(){engine.dispose()}
  };
}

