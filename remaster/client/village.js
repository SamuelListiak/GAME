import * as T from 'three'
import { buildings, pumps, fields, fences, bales, waymarks, lanterns, orchard, lanes } from '../shared/village.js'
import { noise } from '../shared/wilderness.js'

const {sin,cos,PI}=Math
const bark='#583726',pine='#815134',oak='#ad7546',cream='#ffe6b6',iron='#353735'
const styles=[
  ['#f1d8ae','#ae3a24','#345744'],
  ['#ddbf89','#93442c','#355560'],
  ['#f7e7c7','#c4482a','#913526'],
  ['#f7deaf','#923320','#476052'],
  ['#ecc799','#4e6370','#733f2a'],
]

// Sample procedurally in metres so tile sizes match across every roof pitch
// and wood grain runs along the boards, irrespective of instance scale.
function finishMaterial(roof){
  const mat=new T.MeshStandardMaterial({roughness:roof?.84:.78})
  mat.customProgramCacheKey=()=>roof?'village-tile':'village-larch'
  mat.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec3 boards;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      vec3 p=(instanceMatrix*vec4(position,1.)).xyz;
      vec3 n=abs(normalize(mat3(instanceMatrix)*normal));
      boards=vec3(n.x>.8?p.z:p.x,p.y,p.z);
    `)
    shader.fragmentShader='varying vec3 boards;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      float fade=1.-smoothstep(27.,99.,length(vViewPosition));
      `+(roof?`
      vec2 uv=boards.xz*vec2(3.2,4.1);
      uv.y+=mod(floor(uv.x),2.)*.5;
      vec2 f=fract(uv);
      float tile=fract(sin(dot(floor(uv),vec2(19.153,8.17)))*2813.7);
      float lap=smoothstep(.15,.43,abs(f.x-.5))*.09;
      float joint=1.-smoothstep(.0,.08,min(min(f.x,1.-f.x),min(f.y,1.-f.y)));
      diffuseColor.rgb*=1.+fade*(.04+tile*.17-lap-joint*.38);
      `:`
      float grain=boards.y*166.+sin(boards.x*2.7+boards.y*17.)*1.6;
      diffuseColor.rgb*=.99+fade*(.056*sin(grain)+.079*cos(grain*.21+boards.x));
      `))
  }
  return mat
}
export function villageMaterials(){
  return {
    timber:finishMaterial(false),tiles:finishMaterial(true),
    bulb:new T.MeshBasicMaterial({color:new T.Color(3.2,2.1,1.04)}),
    warm:new T.MeshStandardMaterial({emissive:'#ff9439',emissiveIntensity:.43,roughness:.39}),
  }
}

// The same eaves, ridge cap and bargeboards also dress the player workshops.
export function pitchedRoof(box,{x,z,w,d,h,rise},color,roof=box,trim=box){
  const run=w/2+.73,top=h+rise,angle=Math.atan2(rise,run),slope=Math.hypot(run,rise)
  for(const s of [-1,1]){
    const half=x+s*run/2
    roof(color,half,top-rise/2,z,slope+.08,.22,d+1.94,0,0,-s*angle)
    box(bark,x+s*(run-.11),h-.075,z,.24,.31,d+1.91)
    for(const dir of [-1,1]){
      const f=z+dir*(d/2+.99)
      box(bark,half,top-rise/2-.078,f,slope+.18,.32,.16,0,0,-s*angle)
      trim('#d29b62',half,top-rise/2-.032,f+dir*.09,slope+.2,.085,.044,0,0,-s*angle)
    }
  }
  box(color,x,top+.128,z,.35,.19,d+2.17)
  // Taper the courses to the pitch of the roof.
  const n=Math.ceil(rise/.205)
  for(let i=0;i<n;i++){
    const f=i/n
    box(i%3?pine:'#734328',x,h+(i+.5)*rise/n-.05,z,Math.min(w,2*run*(1-f)-.2),rise/n+.006,d+.06)
  }
  for(const s of [-1,1]){
    const end=z+s*(d/2+.095)
    box(bark,x,h+.19,end,w+.08,.23,.17)
    box(bark,x,h+rise*.49,end,.19,rise,.17)
    for(const t of [-1,1])box(bark,x+t*w*.28,h+rise*.25,end,.14,rise*.46,.14)
  }
}

function chalet(b,base,detail,sign,addLight,smokers){
  const {x,z,w,d,h,rise,kind,style}=b,[stucco,roof,paint]=styles[style]
  const barn=kind==='barn',shop=kind==='bakery'||kind==='inn'
  const {put,box}=base,small=detail.box
  const front=z+d/2
  const wood=(...args)=>put('timber',...args)
  put(barn?'timber':'concrete',barn?(style?'#94452b':'#9a3921'):stucco,x,h*.5,z,w,h,d)
  put('concrete','#83796b',x,.26,z,w+.32,.53,d+.32)
  wood(bark,x,.61,z,w+.18,.17,d+.19)
  for(const side of [-1,1]){
    for(const dir of [-1,1])wood(bark,x+side*w*.5,h*.5,z+dir*d*.5,.23,h+.38,.23)
    wood(bark,x+side*w*.5,h-.05,z,.3,.28,d+.38)
    for(let i=0;i<6;i++)small(pine,x+side*(w*.5+.17),h-.16,z+(i-2.5)*d*.18,1.04,.126,.14,0,0,-side*.27)
  }
  pitchedRoof(wood,b,roof,(...args)=>put('tiles',...args),small)
  // Gable window, sill and exposed king post.
  for(const dir of [-1,1]){
    const f=z+dir*(d*.5+.2),y=h+rise*.43
    wood(bark,x,y,f,1.48,1.48,.21)
    put(barn?'glazing':'warm',barn?'#3f5052':'#f3bb70',x,y,f+dir*.12,1.18,1.16,.04)
    small(cream,x,y,f+dir*.15,.084,1.21,.06)
    small(cream,x,y,f+dir*.15,1.22,.082,.06)
    small(oak,x,y-.74,f+dir*.16,1.61,.12,.32)
  }
  if(barn){
    for(let i=1;i<30;i++)small('#6f3220',x-w*.5+w*i/30,h*.56,front+.04,.05,h*.85,.07)
    for(const s of [-1,1]){
      const u=x+s*1.37
      wood('#754126',u,1.97,front+.14,2.7,3.94,.18)
      for(const q of [-1,1]){
        box(cream,u+q*1.29,1.97,front+.27,.14,3.95,.09)
        box(cream,u,1.97,front+.28,4.52,.13,.08,0,0,q*.97)
      }
    }
    box(cream,x,3.99,front+.28,6,.22,.21)
    return
  }
  const chimney=x+(style%2?1:-1)*w*.255
  const stack=h+rise-.09
  put('brick','#bb7352',chimney,stack-1.42,z-.86,.81,2.84,.85)
  box('#624e41',chimney,stack,z-.86,1,.19,1.04)
  box(iron,chimney,stack+.2,z-.86,.6,.3,.63)
  if(shop||style===0)smokers.push([chimney,stack+.42,z-.86])
  // Recessed-looking glazing, deep timber surrounds and shutter leaves.
  function windowAt(u,v,angle,tall,lit,flowers){
    const c=cos(angle),s=sin(angle),cy=tall?1.99:1.88,bw=tall?2.12:1.57,bh=tall?1.81:1.42
    const piece=(draw,col,dx,dy,out,a,b,e)=>draw(col,u+c*dx+s*out,cy+dy,v-s*dx+c*out,a,b,e,angle)
    piece(wood,bark,0,0,.065,bw+.26,bh+.28,.17)
    piece((...args)=>put(lit?'warm':'glazing',...args),lit?'#e4b571':'#51696a',0,0,.162,bw,bh,.064)
    for(const dir of [-1,1]){
      piece(small,cream,dir*(bw*.5-.027),0,.211,.075,bh,.08)
      piece(small,cream,0,dir*(bh*.5-.02),.211,bw,.07,.08)
      if(!tall){
        const off=dir*(bw*.5+.425)
        piece(small,paint,off,0,.09,.48,bh+.16,.125)
        for(let i=0;i<5;i++)piece(small,bark,off,(i-2)*.24,.163,.42,.036,.03)
      }
    }
    piece(small,cream,0,0,.228,.066,bh,.073)
    piece(small,cream,0,.15,.227,bw,.064,.071)
    piece(wood,pine,0,-bh*.5-.156,.21,bw+.43,.13,.43)
    if(flowers){
      piece(small,'#86452a',0,-bh*.5-.16,.44,bw+.18,.28,.32)
      for(let j=0;j<10;j++){
        const dx=(j-4.5)*bw*.097
        piece((...args)=>detail.put('stone',...args),'#426126',dx,-bh*.5+.012,.46,.165,.161,.152)
        piece((...args)=>detail.put('stone',...args),[0xe53a38,0xffae52,0xffedcc,0xf06178][(style+j)%4],dx,-bh*.5+.145+.076*sin(j*4),.49,.085,.09,.089)
      }
    }
  }
  for(const side of [-1,1]){
    windowAt(x+side*w*.286,front,0,shop,shop||style===1||side<0,true)
    windowAt(x+side*w*.24,z-d*.5,PI,false,style===2,false)
    for(const off of [-1,1])windowAt(x+side*w*.5,z+d*.234*off,side*PI/2,false,off===1&&style===3,false)
  }
  wood(bark,x,1.49,front+.111,1.79,2.87,.2)
  wood(paint,x,1.44,front+.238,1.44,2.62,.105)
  for(let i=-3;i<=3;i++)small(bark,x+i*.18,.94,front+.299,.014,1.23,.024)
  put('warm','#dbab6d',x,2.12,front+.302,1.02,.86,.06)
  small(bark,x,2.12,front+.342,.08,.92,.052)
  small(bark,x,2.12,front+.342,1.12,.08,.052)
  small('#d9a955',x+.49,1.37,front+.36,.119,.119,.117)
  box('#827968',x,.094,front+.87,2.47,.188,.65)
  box('#a69a82',x,.174,front+.42,2.27,.348,.68)
  const span=shop?w-.85:2.83
  wood(pine,x,2.95,front+.69,span,.17,1.63,0,.202)
  box(roof,x,3.059,front+.7,span+.18,.096,1.76,0,.202)
  if(kind==='bakery'){
    const stripe=(span+.18)/23
    for(let i=-11;i<=11;i++){
      const u=x+i*stripe,col=i%2?'#b23522':'#ffe6b3'
      small(col,u,3.122,front+.7,stripe,.047,1.8,0,.202)
      small(col,u,2.845,front+1.574,stripe,.233,.058)
    }
  }
  if(kind==='inn'){
    const balcony=front+1.51
    wood(bark,x,h+.031,front+.84,7.36,.231,1.71)
    for(const dy of [.32,1.07])wood(pine,x,h+dy,balcony,7.21,.135,.18)
    for(let i=-12;i<=12;i++){
      const u=x+i*.286
      small(i%3?oak:bark,u,h+.673,balcony,.167,.83,.09)
      if(i%3)small(cream,u,h+.71,balcony+.056,.091,.091,.04,0,0,.785)
    }
    for(const s of [-1,1]){
      wood(bark,x+s*3.46,h+.65,balcony,.19,1.31,.19)
      small(pine,x+s*3.46,h-.46,front+.69,.184,.174,1.6,0,-.55)
      wood(pine,x+s*2.39,h+.94,balcony+.19,1.86,.28,.32)
      for(let j=0;j<13;j++){
        const u=x+s*(1.55+j*.14)
        detail.put('stone','#507231',u,h+1.18,balcony+.22,.15,.166,.158)
        detail.put('stone',j%3?'#df4442':'#ffe8c9',u,h+1.29+.08*cos(j*2.9),balcony+.24,.105,.106,.12)
      }
    }
  }
  for(const dir of [-1,1])small(bark,x+dir*1.05,2.56,front+.507,.11,.13,1.21,0,-.63)
  put('bulb','#ffd483',x-1.15,2.34,front+.33,.185,.347,.19)
  small(iron,x-1.15,2.56,front+.33,.29,.098,.28)
  if(shop){
    wood(bark,x,3.68,front+.22,5.25,.99,.19)
    sign(kind==='inn'?'HOSTINEC':'PEKÁREŇ',x,3.68,front+.33,4.72,0,paint,cream)
    addLight(x-1.15,2.3,front+.96,null,7.4)
    for(const side of [-1,1]){
      const u=x+side*w*.295
      wood(oak,u,.53,front+1.21,2.56,.127,.53)
      for(const dx of [-.96,.96])small(bark,u+dx,.26,front+1.21,.14,.53,.44)
      for(const y of [.86,1.08])small(pine,u,y,front+.97,2.56,.16,.09)
    }
  }
  // Flagstone path from each step to the lane.
  const edge=z< -30?-31.26:-3.67
  for(let v=front+1.55;v<edge-.22;v+=.68)
    small('#c4ad8c',x,.018,v,1.43,.04,.62,.045*sin(v*33))
}


// Small country filling stations. Both lanes are still open from either end.
function fillingStation({x,z},base,sign,addLight){
  const {box,put}=base
  for(const s of [-1,1]){
    const u=x+3.68*s
    put('concrete','#989084',u,.14,z,2.13,.28,4.79)
    for(const dir of [-1,1]){
      put('timber',bark,u,2.52,z+dir*1.68,.37,4.88,.37)
      box(pine,u-s*.64,4.18,z+dir*1.68,1.81,.22,.23,0,0,-s*.68)
      box(cream,u,1.58,z+dir*.55,1.25,1.43,.13)
      box(iron,u,1.72,z+dir*.64,.91,.47,.055)
      box('#dfb55d',u,1.32,z+dir*.64,.73,.11,.058)
      put('bulb','#fff5cd',x+s*2.7,4.38,z+dir*1.4,1.35,.098,.19)
    }
    box('#a12e21',u,1.06,z,1.34,1.73,1.07)
    box(cream,u,2.14,z,1.37,.49,1.31)
    box('#b53528',u,2.41,z,1.41,.11,1.34)
    addLight(u-s,3.98,z,null,26)
  }
  box(pine,x,4.53,z,11.8,.22,7.99)
  pitchedRoof(box,{x,z,w:11.35,d:7.85,h:4.71,rise:1.88},'#a4422c',(...args)=>put('tiles',...args))
  for(const dir of [-1,1]){
    box(bark,x,5.1,z+dir*4.28,4.61,.92,.17)
    sign('BENZÍN  •  95',x,5.1,z+dir*4.38,4.23,dir===1?0:PI,'#983825',cream)
  }
}

function smoke(group,chimneys){
  // One camera-facing, gently drifting plume per lit hearth.
  const geometry=new T.PlaneGeometry(1,1)
  const clock={value:0}
  const material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,uniforms:{clock},
    vertexShader:`uniform float clock;
      varying vec2 offset;
      varying float age;
      void main(){
        float id=float(gl_InstanceID);
        float t=fract(clock*.135+id*.103);
        vec4 centre=instanceMatrix*vec4(0.,0.,0.,1.);
        centre.xyz+=vec3(t*t*4.4+.22*sin(id*3.+t*7.)*t,t*5.7,t*.59);
        vec4 mv=modelViewMatrix*centre;
        mv.xy+=position.xy*(.63+t*3.1);
        gl_Position=projectionMatrix*mv;
        offset=uv-.5;
        age=t;
      }`,
    fragmentShader:`varying vec2 offset;varying float age;
      void main(){
        float alpha=1.-smoothstep(.0,.5,length(offset));
        gl_FragColor=vec4(.9,.85,.77,alpha*.245*(1.-age)*smoothstep(0.,.09,age));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  })
  const plume=new T.InstancedMesh(geometry,material,chimneys.length*10)
  const matrix=new T.Matrix4()
  chimneys.forEach((p,i)=>{
    matrix.makeTranslation(...p)
    for(let n=0;n<10;n++)plume.setMatrixAt(i*10+n,matrix)
  })
  plume.computeBoundingSphere()
  plume.boundingSphere.radius+=9
  group.add(plume)
  return (x,z)=>{
    plume.visible=Math.hypot(x,z)<185
    if(plume.visible)clock.value=performance.now()/1000
  }
}

export function buildVillage(group,base,detail,sign,addLight){
  const {put,box}=base,small=detail.box
  const smokers=[]
  for(const home of buildings)chalet(home,base,detail,sign,addLight,smokers)
  for(const pump of pumps)fillingStation(pump,base,sign,addLight)
  for(const {x,z} of lanterns){
    const dir=z>0?1:-1
    put('post',bark,x,2.14,z,.125,4.29,.125)
    put('post',iron,x,.28,z,.184,.56,.184)
    box(oak,x,4.12,z-dir*.49,.14,.15,1.49)
    small(pine,x,3.82,z-dir*.36,.118,.121,.94,0,dir*.68)
    const lamp=z-dir
    box(iron,x,3.89,lamp,.086,.4,.086)
    box(iron,x,3.76,lamp,.53,.105,.53)
    put('bulb','#ffca78',x,3.51,lamp,.334,.437,.334)
    box(iron,x,3.28,lamp,.39,.09,.39)
    for(const dx of [-.173,.173])for(const dz of [-.173,.173])
      small(iron,x+dx,3.52,lamp+dz,.032,.46,.032)
    addLight(x,3.31,lamp)
  }
  for(const {x,z,angle,label} of waymarks){
    box(bark,x,1.64,z,.19,3.28,.19)
    const board=(text,y,out,yaw,bg)=>{
      box(pine,x,y,z,4.55,.91,.18,yaw)
      sign(text,x+out*sin(yaw),y,z+out*cos(yaw),4.21,yaw,bg,cream)
    }
    board(label+'  ↑',2.92,.1,angle,'#284737')
    sign('RIDGELINE',x-.1*sin(angle),2.92,z-.1*cos(angle),4.21,angle+PI,'#803726',cream)
  }
  for(const {x,z,len} of fences){
    for(const h of [.33,.74])put('timber',oak,x,h,z,len,.14,.109)
    const n=Math.ceil(len/2.13)
    for(let k=0;k<=n;k++){
      const u=x+len*(k/n-.5)
      box(pine,u,.507,z,.17,1.014,.18)
      small('#d9b685',u,1.041,z,.18,.07,.19)
    }
  }
  // Wheat and alternating tilled strips flank the barns at the forest edge.
  for(const {x,z,w,d} of fields){
    box('#84653c',x,.006,z,w,.03,d)
    const rows=Math.floor(w/1.26)
    for(let i=0;i<rows;i++){
      const u=x+w*((i+.5)/rows-.5)
      box(i%2?'#b68b3b':'#cfa752',u,.049,z,1.08,.085,d)
      for(let j=0;j<d;j++){
        const f=noise(i,j,x)
        detail.put('tuft',f>.5?'#edc460':'#d7ad45',u,.08,z+j-d/2+.5,1.18,.74+.33*f,1.28,f*PI)
      }
    }
  }
  for(const {x,z} of bales){
    put('post','#cf983c',x,.84,z,.95,1.83,.95,0,PI/2)
    for(const s of [-1,1])put('post','#83602a',x,.84,z+s*.57,.952,.064,.952,0,PI/2)
  }
  for(const {x,z} of orchard){
    for(let i=0;i<8;i++){
      const a=i*2.4,r=.51+noise(i,x,z)*.52
      const u=x+sin(a)*r,v=z+cos(a)*r
      detail.put('stone',i%3?'#5c7935':'#7f9639',u,.18,v,.43,.24+.28*noise(x,i),.45,a)
      for(let j=0;j<3;j++)
        detail.put('leaf',j===0?'#ffe9b2':i%2?'#ef9242':'#cd575f',u+sin(j*3)*.17,.45+noise(x,i)*.28,v+cos(j*3)*.17,.091,.092,.084,a)
    }
  }
  // Soft green verges, with small groups of meadow flowers between driveways.
  for(const {x,z} of orchard){
    for(let j=0;j<20;j++){
      const a=j*2.39,r=1.1+noise(j,z,x)*1.21
      const u=x+cos(a)*r,v=z+sin(a)*r
      const k=noise(j,x,z)
      detail.put('sedge',k>.5?'#8f9b37':'#5f732a',u,-.01,v,1.14,k*.28+.18,1,a)
      if(j%3===0)detail.put('leaf',k>.43?'#ffe9b2':'#ffb23b',u,.24+k*.175,v,.058,.066,.059,a)
    }
  }
  return smoke(group,smokers)
}

// Generate the shader's signed edge from the same lane rectangles that the
// server uses. This keeps painted roads, tyre grip and planting in agreement.
export const laneShader=lanes.map(({x,z,rx,rz})=>
  'edge=min(edge,max(abs(p.x-('+x.toFixed(3)+'))-'+rx.toFixed(3)+',abs(p.y-('+z.toFixed(3)+'))-'+rz.toFixed(3)+'));'
).join('\n')
