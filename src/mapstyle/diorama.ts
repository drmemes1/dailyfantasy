import {ferry} from './harbor';
import {neighborhood} from './neighborhood';
import {Mesh} from './mesh';
import {crossing, spans} from './crossings';

const vertex=`#version 300 es
uniform mat4 matrix;
uniform float night;
in vec3 position;
in vec4 material;
out vec4 tint;
void main(){
  gl_Position=matrix*vec4(position,1.);
  float lit=step(1.5,material.a);
  vec3 color=material.rgb;
  vec3 dusk=color*vec3(.32,.43,.63)+vec3(.022,.047,.095);
  color=mix(color,mix(dusk,vec3(1.,.77,.37),lit),night);
  tint=vec4(color,min(1.,material.a));
}`;
const fragment=`#version 300 es
precision mediump float;
in vec4 tint;
out vec4 outColor;
void main(){outColor=vec4(tint.rgb*tint.a,tint.a);}`;

export function projection(mesh:Mesh, matrix:ArrayLike<number>){
  const out=new Float32Array(16);
  for(let i=0;i<12;i++)out[i]=matrix[i]*mesh.k;
  for(let i=0;i<4;i++)out[12+i]=matrix[12+i]+matrix[i]*mesh.origin[0]+matrix[4+i]*mesh.origin[1];
  return out;
}
type GL=WebGL2RenderingContext;
function compile(gl:GL,type:number,source:string){
  const shader=gl.createShader(type)!;
  gl.shaderSource(shader,source);gl.compileShader(shader);
  if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS)){gl.deleteShader(shader);throw Error('Map shader unavailable');}
  return shader;
}
function renderer(gl:GL){
  const program=gl.createProgram()!;
  for(const [type,source] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]] as const){
    const shader=compile(gl,type,source);gl.attachShader(program,shader);gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if(!gl.getProgramParameter(program,gl.LINK_STATUS)){gl.deleteProgram(program);throw Error('Map program unavailable');}
  const matrix=gl.getUniformLocation(program,'matrix'),night=gl.getUniformLocation(program,'night');
  function batch(mesh:Mesh){
    const vao=gl.createVertexArray(),buf=gl.createBuffer(),count=mesh.vertices.length/7;
    gl.bindVertexArray(vao);gl.bindBuffer(gl.ARRAY_BUFFER,buf);
    gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(mesh.vertices),gl.STATIC_DRAW);
    for(const [name,n,offset] of [['position',3,0],['material',4,12]] as const){
      const index=gl.getAttribLocation(program,name);
      gl.enableVertexAttribArray(index);gl.vertexAttribPointer(index,n,gl.FLOAT,false,28,offset);
    }
    gl.bindVertexArray(null);gl.bindBuffer(gl.ARRAY_BUFFER,null);
    mesh.vertices.length=0;
    return {
      paint(m:ArrayLike<number>){
        gl.bindVertexArray(vao);gl.uniformMatrix4fv(matrix,false,projection(mesh,m));
        gl.drawArrays(gl.TRIANGLES,0,count);
      },
      free(){gl.deleteVertexArray(vao);gl.deleteBuffer(buf);}
    };
  }
  return {batch,begin(dark:boolean){
    gl.useProgram(program);gl.uniform1f(night,dark?1:0);
    gl.disable(gl.CULL_FACE);gl.enable(gl.DEPTH_TEST);gl.depthMask(true);
    gl.depthFunc(gl.LEQUAL);gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
  },free(){gl.deleteProgram(program);}};
}
type Renderer=ReturnType<typeof renderer>;
type Batch=ReturnType<Renderer['batch']>;
export function addDiorama(map:any, h:{mode:()=>string;simple:()=>boolean}){
  const id='groo-diorama';
  let enabled=false;
  function install(){
    // A palette/detail change can diff the base style without replacing
    // custom layers. Free the meshes on Simple and restore them on Full.
    if(h.simple()){
      if(map.getLayer(id))map.removeLayer(id);
      return;
    }
    if(!map.getLayer('stone-pylons'))return;
    if(map.getLayer(id)){
      if(enabled && map.getLayoutProperty('stone-pylons','visibility')!=='none')
        map.setLayoutProperty('stone-pylons','visibility','none');
      return;
    }
    let gpu:Renderer|undefined;
    let bridges:Batch[]=[];
    let scenery:Batch|undefined,pending:Mesh|undefined;
    let center:Mesh|undefined,busy=false;
    const update=()=>{
      if(!gpu||h.simple()||busy||map.getZoom()<15.8||document.hidden)return;
      const {lng,lat}=map.getCenter();
      if(center&&Math.hypot(...center.local([lng,lat]))<95)return;
      busy=true;
      void neighborhood(lng,lat).then(mesh=>{
        if(gpu){pending=center=mesh;map.triggerRepaint();}
      }).catch(()=>{}).finally(()=>{busy=false;});
    };
    const layer={
      id,type:'custom',renderingMode:'3d',
      onAdd(_:unknown,gl:GL){
        try{gpu=renderer(gl);enabled=true;map.on('moveend',update);map.on('idle',update);}catch{ /* Keep native map layers on limited screens. */ }
      },
      render(gl:GL,args:{defaultProjectionData:{mainMatrix:ArrayLike<number>}}){
        if(!gpu||map.getZoom()<14||h.simple())return;
        const {lng,lat}=map.getCenter();
        const near=Math.abs(lng+73.994)<.05&&Math.abs(lat-40.706)<.04;
        if(pending){scenery?.free();scenery=gpu.batch(pending);pending=undefined;}
        if(near&&!bridges.length)bridges=[...spans.map(s=>gpu!.batch(crossing(s))),gpu.batch(ferry())];
        if(!near&&!scenery)return;
        gpu.begin(h.mode()==='night');
        if(near)for(const b of bridges)b.paint(args.defaultProjectionData.mainMatrix);
        if(map.getZoom()>=15.8)scenery?.paint(args.defaultProjectionData.mainMatrix);
        gl.bindVertexArray(null);
      },
      onRemove(){
        map.off('idle',update);map.off('moveend',update);scenery?.free();
        for(const b of bridges)b.free();
        bridges=[];gpu?.free();gpu=undefined;enabled=false;
      }
    };
    map.addLayer(layer,map.getLayer('label0')?'label0':undefined);
    if(gpu)map.setLayoutProperty('stone-pylons','visibility','none');
  }
  map.on('style.load',install);map.on('idle',install);
  return ()=>{map.off('style.load',install);map.off('idle',install);if(map.getLayer(id))map.removeLayer(id);};
}
