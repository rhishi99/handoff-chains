/* Original ambient Three.js scene; bundle with pinned Three.js, no network or engine dependency. */
import * as THREE from 'three';
(() => {
  const art=document.getElementById('hero-art'),canvas=document.getElementById('chain-scene');
  if(!art||!canvas)return;
  const motion=window.matchMedia('(prefers-reduced-motion: reduce)');
  if(motion.matches){art.dataset.reason='reduced-motion';return}
  let renderer;
  try {
    renderer=new THREE.WebGLRenderer({canvas,alpha:true,antialias:true,powerPreference:'low-power',failIfMajorPerformanceCaveat:false,preserveDrawingBuffer:true});
  } catch {art.dataset.reason='no-webgl';return}
  const scene=new THREE.Scene();
  const camera=new THREE.PerspectiveCamera(36,1,.1,40);
  camera.position.set(0,0,10.5);camera.lookAt(0,0,0);
  // Software GPU contexts (e.g. headless SwiftShader) cost more per pixel.
  const gl=renderer.getContext();
  let software=false;
  try{const ext=gl.getExtension('WEBGL_debug_renderer_info');software=!!ext&&/swiftshader|llvmpipe|software/i.test(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL))}catch{}
  renderer.setPixelRatio(software?.8:Math.min(1.25,window.devicePixelRatio||1));
  const interval=software?80:42;
  renderer.setClearColor(0x000000,0);renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.18;
  const chain=new THREE.Group();scene.add(chain);
  const geometry=new THREE.TorusGeometry(1.06,.155,14,80);
  const edgeGeometry=new THREE.TorusGeometry(1.055,.018,6,64);
  const direction=art.dataset.direction||'flux';
  const schemes={
    flux:{body:[0x7187fe,0xa3f8fe,0xb3a1ff],em:[0x3b50db,0x147f9e,0x6346d9],rim:0x8190ff,left:0x8871ff,right:0x44dbff,route:[0x64d3dc,0x8a8fff],flow:[0x91fcff,0xb7a8ff]},
    circuit:{body:[0x85a75b,0xd9ff90,0x90d9a5],em:[0x41611e,0x789f2a,0x367a50],rim:0xa8df78,left:0xc5ff57,right:0x65dc8f,route:[0x8ade68,0xa4b97b],flow:[0xc7ff75,0xe0ffac]},
    vector:{body:[0x2e65c5,0x9bf6ff,0x58bbff],em:[0x144ca8,0x167e9c,0x286fcf],rim:0x5ea3ff,left:0x42cafe,right:0x526eff,route:[0x39dbff,0x6297ff],flow:[0xc0fcff,0x75bfff]}
  };
  const palette=schemes[direction]||schemes.flux;
  const rings=[
    {color:0x7187fe,emissive:0x3b50db,pos:[-1.43,-.43,0],rot:[.45,-.28,.48],scale:[1.28,.72,1]},
    {color:0xa3f8fe,emissive:0x147f9e,pos:[0,.0,.3],rot:[.15,.95,-.47],scale:[1.24,.76,1]},
    {color:0xb3a1ff,emissive:0x6346d9,pos:[1.43,.43,-.04],rot:[-.5,.22,.48],scale:[1.28,.72,1]}
  ];
  rings.forEach((spec,index)=>{spec.color=palette.body[index];spec.emissive=palette.em[index];
    const group=new THREE.Group();group.position.set(...spec.pos);group.rotation.set(...spec.rot);group.scale.set(...spec.scale);
    const body=new THREE.Mesh(geometry,new THREE.MeshPhysicalMaterial({color:spec.color,metalness:.62,roughness:.22,clearcoat:1,clearcoatRoughness:.17,emissive:spec.emissive,emissiveIntensity:.11}));
    const edge=new THREE.Mesh(edgeGeometry,new THREE.MeshBasicMaterial({color:0xc2ecff,transparent:true,opacity:.56}));
    edge.position.z=.139;group.add(body,edge);chain.add(group);
  });
  chain.rotation.z=-.15;
  const light=new THREE.HemisphereLight(0xb8d7ff,0x47316b,2.15);scene.add(light);
  const key=new THREE.DirectionalLight(0xfff9ff,3.6);key.position.set(-4,5,8);scene.add(key);
  const violet=new THREE.PointLight(palette.left,36,14,2);violet.position.set(2,2,3);scene.add(violet);
  const cyan=new THREE.PointLight(palette.right,27,12,2);cyan.position.set(-2,-1,3);scene.add(cyan);
  const rim=new THREE.DirectionalLight(palette.rim,1.8);rim.position.set(1,0,-6);scene.add(rim);
  // Quiet DAG-inspired routing behind the interlocking links.
  const route=new THREE.Group();route.position.z=-1.3;scene.add(route);
  const points=[
    [[-2.9,-1.3,0],[-1.8,-1.3,0],[-.7,-.72,0],[.5,-.72,0],[1.7,-1.45,0],[2.8,-1.45,0]],
    [[-2.9,1.4,0],[-1.65,1.4,0],[-.4,.84,0],[.75,.84,0],[1.65,1.45,0],[2.9,1.45,0]]
  ];
  const paths=points.map((p,i)=>{
    const vec=p.map(x=>new THREE.Vector3(...x));
    const line=new THREE.Line(new THREE.BufferGeometry().setFromPoints(vec),new THREE.LineBasicMaterial({color:palette.route[i],transparent:true,opacity:.37}));route.add(line);
    for(const x of [vec[0],vec[vec.length-1]]){const dot=new THREE.Mesh(new THREE.SphereGeometry(.047,10,10),new THREE.MeshBasicMaterial({color:palette.route[i]}));dot.position.copy(x);route.add(dot)}
    return new THREE.CatmullRomCurve3(vec,false,'centripetal');
  });
  const flow=paths.map((path,i)=>{const d=new THREE.Mesh(new THREE.SphereGeometry(.052,12,12),new THREE.MeshBasicMaterial({color:palette.flow[i]}));route.add(d);return d});
  let frame=0,last=0,visible=true,alive=true,clock=0,px=0,py=0;
  const pointer=e=>{const b=art.getBoundingClientRect();px=((e.clientX-b.left)/b.width-.5)*.12;py=((e.clientY-b.top)/b.height-.5)*.10};
  art.addEventListener('pointermove',pointer,{passive:true});art.addEventListener('pointerleave',()=>{px=py=0});
  function render(time){
    frame=0;
    if(!alive||!visible||document.hidden||motion.matches)return;
    if(time-last>=interval){
      clock+=Math.min(120,time-last||interval)*.001;last=time;
      chain.rotation.y=Math.sin(clock*.37)*.17+px;chain.rotation.x=Math.sin(clock*.27)*.085+py;chain.position.y=Math.sin(clock*.6)*.072;
      flow.forEach((d,i)=>d.position.copy(paths[i].getPoint((clock*.16+i*.41)%1)));
      try{renderer.render(scene,camera);art.dataset.renderer='webgl';art.dataset.frames=String(Math.floor(clock*1000/interval));}
      catch{alive=false;art.dataset.renderer='fallback';art.dataset.reason='render-failed';return}
    }
    frame=requestAnimationFrame(render);
  }
  function sync(){if(!alive||!visible||document.hidden||motion.matches){if(frame)cancelAnimationFrame(frame);frame=0;art.dataset.motion='paused';if(motion.matches)art.dataset.renderer='fallback';return}if(!frame){last=performance.now();art.dataset.motion='running';frame=requestAnimationFrame(render)}}
  function resize(){
    const rect=art.getBoundingClientRect();if(rect.width<1||rect.height<1)return;
    const pixelCap=Math.min(1,Math.sqrt(330000/(rect.width*rect.height)));renderer.setPixelRatio((software?.8:Math.min(1.25,window.devicePixelRatio||1))*pixelCap);renderer.setSize(rect.width,rect.height,false);camera.aspect=rect.width/rect.height;
    camera.position.z=camera.aspect<1.04?12.3:(direction==='flux'?10.5:7.8);camera.updateProjectionMatrix();
  }
  const ro=new ResizeObserver(()=>{if(alive){resize();sync()}});ro.observe(art);
  if('IntersectionObserver' in window){const observer=new IntersectionObserver(entries=>{visible=entries[0].isIntersecting;sync()},{threshold:.04});observer.observe(art)}
  document.addEventListener('visibilitychange',sync);motion.addEventListener('change',sync);
  canvas.addEventListener('webglcontextlost',event=>{event.preventDefault();alive=false;art.dataset.renderer='fallback';art.dataset.reason='context-lost';sync()});
  window.addEventListener('pagehide',()=>{alive=false;sync();ro.disconnect();renderer.dispose()},{once:true});
  resize();sync();
})();
