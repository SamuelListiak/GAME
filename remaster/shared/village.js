// The southern settlement is one shared plan for the terrain, buildings, camera and collisions.
import { WORLD } from './config.js'

export const lots=[0,18,-18,36,-36,54,-54,72].map(x=>({x,z:32}))
export const pumps=[{x:0,z:-38},{x:66,z:-38}]

// Rectangular strips measured from the road centre. The three long approaches
// overlap the ends of the same dirt tracks that lead into the wilderness.
function strip(left,top,right,bottom){
  return {x:(left+right)*.5,z:(top+bottom)*.5,rx:(right-left)*.5,rz:(bottom-top)*.5}
}
const limit=WORLD.highway+16
export const lanes=[
  strip(-limit,-3.65,limit,3.65),
  strip(-3.55,-limit,3.55,38),
  strip(-68,-31.25,69.25,-24.75),
  strip(-68,-28,-61.5,0),
  strip(62.75,-55,69.25,0),
  strip(-61,10.25,79,16.75),
  ...pumps.map(({x,z})=>strip(x-5.8,z-7,x+5.8,z+8)),
  ...lots.map(({x})=>strip(x-3.85,0,x+3.85,37.5)),
]
export function laneDistance(x,z){
  if(Math.abs(x)>limit+4||z< -limit-4||z>43)return Infinity
  let edge=Infinity
  for(const s of lanes)edge=Math.min(edge,Math.max(Math.abs(x-s.x)-s.rx,Math.abs(z-s.z)-s.rz))
  return edge
}

// Two short rows of homes, with a timber barn next to each field.
// h is the eave height, rise is measured from the eaves to the ridge.
export const buildings=[
  [-52,-14,9.4,8.2,3.28,3.45,'cottage',0],
  [-34,-15.8,11.3,9.1,3.76,3.97,'cottage',1],
  [-15.4,-14.5,11.6,9,4.14,4.12,'bakery',2],
  [15.2,-15,12.7,9.7,4.64,4.02,'inn',3],
  [34.3,-13.7,9.2,7.7,3.4,3.68,'cottage',4],
  [51,-14.9,10.4,8.5,3.55,3.67,'cottage',0],
  [-52.6,-40.7,10.8,8.2,3.85,4,'cottage',3],
  [-34.2,-42.4,9.4,8.5,3.2,3.6,'cottage',4],
  [-15.1,-40.9,10.1,8.4,3.5,3.85,'cottage',1],
  [17.6,-42.6,11.4,9.8,3.78,4.05,'cottage',0],
  [40,-40.8,10.4,8.1,3.34,3.84,'cottage',2],
  [-79,-18.5,13.4,13.5,4.4,4.62,'barn',0],
  [82,-17,12.8,12.3,4.05,4.56,'barn',1],
].map(([x,z,w,d,h,rise,kind,style])=>({x,z,w,d,h,rise,kind,style}))

export const fields=[
  {x:-96,z:21,w:43,d:29},
  {x:-87,z:-43,w:30,d:23},
  {x:101,z:-27,w:20,d:43},
  {x:101,z:24,w:29,d:35},
]
export const parkedCars=[{x:-43,z:-6.3},{x:43,z:-6.4},{x:29,z:-34.4}]
export const lanterns=[
  [-62,5.4],[-44,5.2],[-25,5.2],[-7.6,5.2],[8,5.25],[27,5.35],[45,5.4],[62.5,5.28],[79.6,5.3],
  [-59,-23],[-24,-22.6],[7,-22.3],[42.8,-22.9],[60.1,-23],
  [-6,-49],[60,-49],
].map(([x,z])=>({x,z}))

// Short lengths of fence leave a wide opening at each gate.
export const fences=[]
for(const {x,z,w,d,kind} of buildings){
  if(kind==='inn'||kind==='bakery'||kind==='barn')continue
  for(const side of [-1,1]){
    const len=w/2-.62
    fences.push({x:x+side*(1.28+len*.5),z:z+d*.5+2.18,len})
  }
}
for(const {x,z,w,d} of fields){
  const edge=z+Math.sign(-z)*(d*.5+.32)
  for(const side of [-1,1])fences.push({x:x+side*(w*.25+1.6),z:edge,len:w*.5-3.2})
}
export const bales=fields.flatMap(({x,z,w,d})=>[-1,1].map(side=>({
  x:x+side*w*.31,z:z+side*d*.24
})))
export const waymarks=[
  {x:5.7,z:-5.5,angle:0,label:'MOSS HILL'},
  {x:-69.6,z:5.5,angle:Math.PI/2,label:'BLOSSOM PEAK'},
  {x:72,z:-5.9,angle:-Math.PI/2,label:'PINE KNOLL'}
]
export const orchard=[
  ...Array.from({length:9},(_,i)=>[-63+i*18,19.5+(i%3)*1.3]),
  ...Array.from({length:9},(_,i)=>[-63+i*18,34.8-(i%2)*2.1]),
  [-70,-10.4],[-60,-12],[-44,-17.4],[-24,-12.1],[-6.3,-13.6],[6.8,-16.9],[25.5,-11],[42,-14.5],[58.6,-10.1],
  [-63,-42],[-41.9,-38.5],[-24,-43.1],[-8,-33.5],[9.2,-40],[29,-44],[50,-36],[73.8,-40],
  [-58,-52],[-49,-56.5],[-31,-52],[-19.8,-55.2],[-9,-53.8],[8,-56],[18,-53],[34,-55],[47,-51.8],[54,-56],
  [-70,6.6],[-51,43],[-38,44],[-22,43.5],[-11,46.6],[3.3,44],[22,44.1],[39,45.2],[61,43],[75,46],
].map(([x,z])=>({x,z}))

// Represent the perimeter by rows of small colliders, including every corner.
// These remain accurate for the different house sizes and for pedestrians.
const barriers=[]
function rail(x,z,width,depth,r){
  const count=Math.ceil(Math.hypot(width,depth)/(r*1.65))
  for(let i=0;i<=count;i++)barriers.push({x:x+width*i/count,z:z+depth*i/count,r})
}
for(const {x,z,w,d} of buildings){
  const rx=w/2-.38,rz=d/2-.38
  for(const side of [-1,1]){
    rail(x-rx,z+side*rz,2*rx,0,.61)
    rail(x+side*rx,z-rz,0,2*rz,.61)
  }
}
for(const {x,z,len} of fences)rail(x-len*.5,z,len,0,.22)
for(const {x,z,w,d,kind} of buildings){
  if(kind==='inn'||kind==='bakery')
    for(const dir of [-1,1])rail(x+dir*w*.295-1.08,z+d*.5+1.21,2.16,0,.33)
}
for(const {x,z} of parkedCars)rail(x-1.36,z,2.72,0,.96)
for(const {x,z} of pumps)for(const d of [-1,1])rail(x+3.68*d,z-1.33,0,2.66,.88)
for(const {x,z} of [...lanterns,...waymarks])barriers.push({x,z,r:.19})
for(const {x,z} of bales)barriers.push({x,z,r:.89})

// Trim the candidate set before performing the precise Rapier contact query.
const sections=new Map()
const cell=(x,z)=>Math.floor(x/16)*256+Math.floor(z/16)
for(const b of barriers){
  const k=cell(b.x,b.z)
  if(!sections.has(k))sections.set(k,[])
  sections.get(k).push(b)
}
export function villageObstacles(x,z,r,result){
  for(let i=Math.floor((x-r-1)/16);i<=Math.floor((x+r+1)/16);i++)
    for(let j=Math.floor((z-r-1)/16);j<=Math.floor((z+r+1)/16);j++){
      const row=sections.get(i*256+j)
      if(row)for(const b of row)if((x-b.x)**2+(z-b.z)**2<=(r+b.r)**2)result.push(b)
    }
}
