"use client";
import { useEffect, useRef, useState } from "react";
import type { Routine } from "./MoodActivity";

type Pose = { dry:boolean; cold:boolean; eventId:number; routine:Routine|null; phase:number|null };
export default function SproutScene(props: Pose) {
  const host=useRef<HTMLDivElement>(null);
  const state=useRef(props);
  const [ready,setReady]=useState(false);
  useEffect(()=>{state.current=props;},[props]);
  useEffect(()=>{
    const node=host.current;
    if(!node)return;
    let closed=false;
    let dispose:(()=>void)|undefined;
    async function build(node:HTMLDivElement){
      const T=await import("three");
      if(closed)return;
      const renderer=new T.WebGLRenderer({alpha:true,antialias:true});
      renderer.setPixelRatio(Math.min(devicePixelRatio,2));
      const scene=new T.Scene();
      const camera=new T.OrthographicCamera(-1.9,1.9,1.9,-1.9,.1,30);
      camera.position.set(0,2.65,8);camera.lookAt(0,1.77,0);
      scene.add(new T.HemisphereLight(0xfff8ea,0xd1b99b,1.9));
      const sun=new T.DirectionalLight(0xffe7c5,2.7);sun.position.set(-3,5,4);scene.add(sun);
      const plant=new T.Group();scene.add(plant);
      function mesh(geometry:import("three").BufferGeometry,color:number,x:number,y:number,z:number){
        const item=new T.Mesh(geometry,new T.MeshStandardMaterial({color,roughness:.8}));
        item.position.set(x,y,z);plant.add(item);return item;
      }
      // Flutes are part of the ceramic surface so each ridge catches its own light.
      const body=new T.CylinderGeometry(.72,.62,.88,384);
      const pos=body.attributes.position;
      for(let i=0;i<pos.count;i++){
        const x=pos.getX(i),z=pos.getZ(i),angle=Math.atan2(z,x);
        const scale=1+.026*Math.cos(angle*48);
        pos.setXYZ(i,x*scale,pos.getY(i),z*scale);
      }
      body.computeVertexNormals();
      mesh(body,0xae744a,0,.67,0);
      mesh(new T.CylinderGeometry(.62,.55,.18,80),0x91613d,0,.17,0);
      mesh(new T.CylinderGeometry(.735,.72,.055,96),0xd7ac77,0,1.12,0);
      mesh(new T.CylinderGeometry(.674,.674,.022,80),0x41392e,0,1.155,0);
      const leaves=Array.from({length:15},(_,i)=>{
        const angle=i*2.399963,outer=i<9,r=outer?.37:.16;
        const height=outer?1.53+.46*(.5+.5*Math.cos(i*1.9)):1.96+.36*(.5+.5*Math.sin(i*2));
        const profile=[[.085,0],[.126,height*.22],[.111,height*.56],[.069,height*.83],[.009,height],[.001,height+.022]];
        const leaf=mesh(new T.LatheGeometry(profile.map(([x,y])=>new T.Vector2(x,y)),16),[0x354f3e,0x426448,0x506e4b,0x3d5c43][i%4],Math.cos(angle)*r,1.16,Math.sin(angle)*r);
        leaf.scale.z=.79;
        return {leaf,angle,lean:outer?.23+.1*Math.sin(i):.085};
      });
      const ring=mesh(new T.TorusGeometry(.96,.013,8,90),0xa4e1ff,0,.19,0);
      ring.rotation.x=Math.PI/2;
      const motes=Array.from({length:9},(_,i)=>mesh(new T.OctahedronGeometry(i%3===0?.045:.025),0xffcc72,0,0,0));
      node.appendChild(renderer.domElement);
      let visible=true;
      const observer=new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;});observer.observe(node);
      const resize=new ResizeObserver(()=>{if(node.clientWidth && node.clientHeight)renderer.setSize(node.clientWidth,node.clientHeight,false);});resize.observe(node);
      const reduced=matchMedia("(prefers-reduced-motion: reduce)");
      let previous=state.current.eventId,start=-5;
      renderer.setAnimationLoop(ms=>{
        if(document.hidden || !visible)return;
        const t=ms/1000,p=state.current,still=reduced.matches;
        if(previous!==p.eventId){previous=p.eventId;start=t;}
        const hop=!still && t-start<1 ? Math.sin((t-start)*Math.PI)*.15:0;
        plant.position.y=hop; plant.rotation.z=still?0:hop*.25+(p.cold?Math.sin(t*14)*.012:0);
        const sway=still?0:Math.sin(t*(p.routine==="Wind down"?.6:1.2))*.014;
        for(const {leaf,angle,lean} of leaves){
          const spread=lean+(p.dry?.07:0);
          leaf.rotation.z=-Math.cos(angle)*spread+sway;leaf.rotation.x=Math.sin(angle)*spread;
        }
        ring.visible=p.routine==="Wind down";
        const cycle=(p.phase ?? t)%10;
        ring.scale.setScalar(still?1:.88+.32*(1-Math.cos(cycle*Math.PI/5))/2);
        motes.forEach((m,i)=>{
          m.visible=p.routine==="Morning" || p.routine==="Productivity";
          const phase=still?0:t;
          if(p.routine==="Morning"){
            m.material.color.setHex(0xffc44e);
            m.position.set(Math.cos(i*2.4)*1.1,.7+((i*.36+phase*.22)%2.6),Math.sin(i*2.4)*.55);
          }else{
            m.material.color.setHex(0xad91cf);const a=i*2*Math.PI/motes.length+phase*.42;
            m.position.set(Math.cos(a)*1.05,.8+Math.sin(a)*.28,Math.sin(a)*.82);
          }
        });
        renderer.render(scene,camera);
      });
      dispose=()=>{observer.disconnect();resize.disconnect();renderer.setAnimationLoop(null);
        plant.traverse(item=>{if(item instanceof T.Mesh){item.geometry.dispose();item.material.dispose();}});
        renderer.dispose();renderer.domElement.remove();};
      setReady(true);
    }
    build(node).catch(()=>{if(!closed)setReady(false);});
    return ()=>{closed=true;dispose?.();};
  },[]);
  return <div className="gg-pot" aria-hidden="true">
    {!ready && <div className="spear-plant">{[-22,-13,-4,7,16,24].map((angle,i)=><i key={angle} style={{transform:`rotate(${angle}deg) scaleY(${.8+i%3*.09})`}}/>)}<b/></div>}
    <div ref={host} className="gg-canvas"/></div>;
}
