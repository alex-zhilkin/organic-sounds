// Extract display coordinates from the deposited structures and infer drawing edges.
const fs=require("node:fs");
function read(id,name){
  const pdb=fs.readFileSync('data/'+id+'.pdb','utf8');
  const blocks=pdb.includes('\nMODEL ')?pdb.split(/^MODEL .+$/m).slice(1):[pdb];
  const models=blocks.map(m=>m.split(/\r?\n/).filter(l=>l.startsWith("ATOM  ")&&l[21]==='A'&&' A'.includes(l[16])));
  const first=models[0];
  const offset=+first[0].slice(22,26);
  const atoms=first.map(l=>[l.slice(76,78).trim(),+l.slice(22,26)-offset,l.slice(12,16).trim()]);
  const ca=atoms.flatMap((a,i)=>a[2]==="CA"?[i]:[]);
  const residues=ca.map(i=>first[i][17]+first[i].slice(18,20).toLowerCase());
  const frames=models.map(m=>{
    const raw=m.map(l=>[30,38,46].map(i=>+l.slice(i,i+8)));
    const center=[0,1,2].map(k=>ca.reduce((s,i)=>s+raw[i][k]/ca.length,0));
    return raw.map(p=>{
      const [x,y,z]=p.map((v,k)=>+(v-center[k]).toFixed(3));
      return id==='1I6C'?[y,-x,z]:[x,y,z];
    });
  });
  const bonds=[];
  frames[0].forEach((p,i,A)=>A.slice(0,i).forEach((q,j)=>{
    const h=Number(atoms[i][0]==='H')+Number(atoms[j][0]==='H');
    // The shorter generic drawing cutoff left sulfur floating in the viewer.
    const sulfur=atoms[i][0]==='S'||atoms[j][0]==='S';
    const cutoff=h?1.18:sulfur?1.95:1.72;
    if(h<2 && Math.hypot(...p.map((v,k)=>v-q[k]))<cutoff)bonds.push([i,j]);
  }));
  console.log(name,frames.length,atoms.length,bonds.length,ca.length);
  return {name,id,atoms,bonds,frames,ca,residues};
}
const proteins=[read("1I6C","Pin1 WW"),read("1UAO","Chignolin"),read("1L2Y","Trp-cage"),read("1YRF","Villin HP35")];
fs.writeFileSync("docs/ensemble.js","const proteins="+JSON.stringify(proteins)+";\n");
