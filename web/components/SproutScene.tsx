"use client";
import { useEffect, useRef, useState } from "react";

export default function SproutScene({ dry, cold, eventId }: { dry: boolean; cold: boolean; eventId: number }) {
  const node = useRef<HTMLDivElement>(null);
  const pose = useRef({ dry, cold, eventId });
  const [ready, setReady] = useState(false);
  useEffect(() => { pose.current = { dry, cold, eventId }; }, [dry, cold, eventId]);
  useEffect(() => {
    const host = node.current;
    if (!host) return;
    let gone = false;
    let cleanup: (() => void) | undefined;
    async function build(host: HTMLDivElement) {
      const T = await import("three");
      if (gone) return;
      const renderer = new T.WebGLRenderer({alpha:true, antialias:true});
      renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
      const world = new T.Scene();
      const camera = new T.OrthographicCamera(-1.75,1.75,1.75,-1.75,.1,30);
      camera.position.set(0,2.45,8); camera.lookAt(0,1.45,0);
      world.add(new T.HemisphereLight(0xfff7ed,0xcdac8e,2.4));
      const sun = new T.DirectionalLight(0xffe8b7,2.1); sun.position.set(-4,5,4); world.add(sun);
      const plant = new T.Group(); world.add(plant);
      function mesh(geo: import("three").BufferGeometry, color: number, x: number, y: number, z: number) {
        const item = new T.Mesh(geo,new T.MeshStandardMaterial({color,roughness:.8}));
        item.position.set(x,y,z); plant.add(item); return item;
      }
      mesh(new T.CylinderGeometry(.8,.57,1,64),0xe49871,0,.6,0);
      mesh(new T.CylinderGeometry(.85,.84,.19,64),0xf3b28d,0,1.1,0);
      mesh(new T.CylinderGeometry(.74,.74,.025,48),0x5b4430,0,1.202,0);
      mesh(new T.CylinderGeometry(.043,.058,1.16,16),0x638651,0,1.76,0);
      const leaves = [-1,1,-1].map((side,i) => {
        const leaf = mesh(new T.SphereGeometry(1,32,20),[0x74aa57,0x98ba5b,0x9fc686][i],side*(i===2?.27:.42),1.82+i*.3,0);
        leaf.scale.set(i===2?.4:.58,.23,.13);return leaf;
      });
      const eyes = [-1,1].map(side => mesh(new T.SphereGeometry(.068,18,12),0x313f33,side*.23,.73,.68));
      const curve = new T.QuadraticBezierCurve3(new T.Vector3(-.12,.62,.72), new T.Vector3(0,.48,.76),new T.Vector3(.12,.62,.72));
      mesh(new T.TubeGeometry(curve,18,.021,8,false),0x313f33,0,0,0);
      host.append(renderer.domElement);
      const size = new ResizeObserver(() => renderer.setSize(host.clientWidth,host.clientHeight,false)); size.observe(host);
      let previous = pose.current.eventId, start = -5;
      const reduce = matchMedia("(prefers-reduced-motion: reduce)");
      renderer.setAnimationLoop(ms => {
        if (document.hidden) return;
        const t = ms/1000, state = pose.current;
        if (state.eventId !== previous) { previous = state.eventId; start = t; }
        const hop = !reduce.matches && t-start<1 ? Math.sin((t-start)*Math.PI) : 0;
        const sway = reduce.matches ? 0 : Math.sin(t*1.8);
        plant.position.y = hop*.3;
        plant.rotation.z = hop*.12 + (state.cold && !reduce.matches ? Math.sin(t*15)*.022 : 0);
        plant.rotation.y = -.09+sway*.09;
        leaves.forEach((leaf,i) => { leaf.rotation.z=(i===1?1:-1)*((state.dry?.03:.52)+sway*.05); });
        eyes.forEach(eye => {eye.scale.y = !reduce.matches && t%4.6<.14 ? .3 : 1.4;});
        renderer.render(world,camera);
      });
      cleanup = () => {
        size.disconnect();renderer.setAnimationLoop(null);
        plant.traverse(item=>{if(item instanceof T.Mesh){item.geometry.dispose();item.material.dispose();}});
        renderer.dispose(); renderer.domElement.remove();
      };
      setReady(true);
    }
    build(host).catch(()=>{if(!gone)setReady(false);});
    return ()=>{gone=true;cleanup?.();};
  }, []);
  return <div className="gg-pot" aria-hidden="true">{!ready && <div className="may-plant perk" key={eventId}><div className={dry?"may-stem droop":"may-stem"}><i/><i/></div><div className="may-pot"><i/><i/></div></div>}<div className="gg-canvas" ref={node}/></div>;
}
