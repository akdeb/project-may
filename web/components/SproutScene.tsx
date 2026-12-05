"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import type { Routine } from "./MoodActivity";
import "./sprout-mascot.css";

type Pose = { dry: boolean; cold: boolean; eventId: number; routine: Routine | null; phase: number | null };

const blades = [
  { x: -.40, z: -.12, angle: 38, height: 1.38, width: .21, dark: "#32885b", light: "#6ec55f" },
  { x: .40, z: -.14, angle: -34, height: 1.55, width: .23, dark: "#318650", light: "#75cb62" },
  { x: -.20, z: -.28, angle: 17, height: 1.91, width: .23, dark: "#237c4a", light: "#60bc57" },
  { x: .16, z: -.25, angle: -8, height: 2.03, width: .24, dark: "#248c48", light: "#86d55a" },
  { x: .28, z: .12, angle: -22, height: 1.33, width: .21, dark: "#3c9e4b", light: "#94d960" },
  { x: -.26, z: .13, angle: 26, height: 1.23, width: .22, dark: "#2c9654", light: "#84d364" },
  { x: -.01, z: .22, angle: 7, height: 1.61, width: .24, dark: "#3aab50", light: "#a2dc60" },
];

export default function SproutScene(props: Pose) {
  const host = useRef<HTMLDivElement>(null);
  const pose = useRef(props);
  const [ready, setReady] = useState(false);
  useEffect(() => { pose.current = props; }, [props]);

  useEffect(() => {
    if (!host.current) return;
    const node = host.current;
    let closed = false;
    let dispose: (() => void) | undefined;

    async function build() {
      const T = await import("three");
      if (closed) return;
      const renderer = new T.WebGLRenderer({alpha: true, antialias: true, powerPreference: "low-power"});
      const scene = new T.Scene();
      const camera = new T.OrthographicCamera(-2, 2, 2, -2, .1, 30);
      camera.position.set(0, 2.8, 9);
      camera.lookAt(0, 1.73, 0);
      scene.add(new T.HemisphereLight(0xfff8eb, 0xffc789, 1.65));
      const light = new T.DirectionalLight(0xfff2d5, 1.8);
      light.position.set(-4, 6, 6);
      scene.add(light);
      const plant = new T.Group();
      scene.add(plant);
      const matte = (color: string) => new T.MeshStandardMaterial({color, roughness: .85});
      const flat = (color: string) => new T.MeshBasicMaterial({color, side: T.DoubleSide});

      function roundSection(profile: number[][], color: string, flutes = false) {
        const geometry = new T.LatheGeometry(profile.map(([r,y]) => new T.Vector2(r,y)), flutes ? 224 : 64);
        if (flutes) {
          const positions = geometry.attributes.position;
          for (let i=0; i<positions.count; i++) {
            const x=positions.getX(i), z=positions.getZ(i);
            const curve = 1 + .014 * Math.cos(Math.atan2(z,x)*28);
            positions.setXYZ(i, x*curve, positions.getY(i), z*curve);
          }
          geometry.computeVertexNormals();
        }
        plant.add(new T.Mesh(geometry,matte(color)));
      }
      roundSection([[0,.10],[.56,.10],[.62,.14],[.64,.23],[.64,.34]], "#ae5b3c");
      roundSection([[.61,.19],[.66,.23],[.70,.32],[.79,1.05],[.80,1.14]], "#e58b51", true);
      roundSection([[.77,1.05],[.84,1.07],[.86,1.12],[.86,1.23],[.83,1.27],[.74,1.27],[.71,1.20]], "#f5aa6b");
      roundSection([[.73,1.20],[.70,1.215],[.01,1.215]], "#614431");

      const leaves = blades.map(blade => {
        const vertices:number[] = [], colors:number[] = [];
        const indices:number[] = [];
        const shades = [blade.dark, blade.dark, blade.light, blade.light].map(c=>new T.Color(c));
        const rows = 20;
        for (let i=0; i<=rows; i++) {
          const t = i/rows;
          const w = blade.width * (.1*(1-t) + Math.pow(Math.sin(Math.PI*Math.pow(t,.79)),.79));
          const arch = Math.sin(t*Math.PI) * .16 - t*t*.05;
          const bend = -Math.sign(blade.angle) * t*t*.07;
          vertices.push(bend-w,t*blade.height,arch, bend,t*blade.height,arch+w*.57,
                        bend,t*blade.height,arch+w*.57, bend+w,t*blade.height,arch);
          for (const c of shades) colors.push(c.r,c.g,c.b);
          if (i<rows) {
            const a=i*4;
            indices.push(a,a+1,a+4,a+1,a+5,a+4, a+2,a+3,a+6,a+3,a+7,a+6);
          }
        }
        const shape = new T.BufferGeometry();
        shape.setAttribute("position", new T.Float32BufferAttribute(vertices,3));
        shape.setAttribute("color", new T.Float32BufferAttribute(colors,3));
        shape.setIndex(indices);
        const leaf = new T.Mesh(shape, new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide}));
        leaf.position.set(blade.x,1.20,blade.z);
        plant.add(leaf);
        return leaf;
      });

      function oval(parent: InstanceType<typeof T.Group>, color:string, x:number, y:number, z:number, w:number, h:number, d:number) {
        const mesh = new T.Mesh(new T.SphereGeometry(1,24,16),flat(color));
        mesh.scale.set(w,h,d); mesh.position.set(x,y,z); parent.add(mesh);
        return mesh;
      }
      const eyes = [-1,1].map(side => {
        const eye = new T.Group();
        eye.position.set(side*.255,.79,.71); eye.rotation.y=side*.22;
        plant.add(eye);
        oval(eye,"#fff9dd",0,0,0,.154,.193,.064);
        oval(eye,"#243e36",.016,.01,.056,.089,.135,.033);
        oval(eye,"#ffffff",-.008,.064,.086,.030,.032,.010);
        oval(plant,"#e77c69",side*.49,.605,.572,.116,.064,.061).rotation.y=side*.48;
        return eye;
      });
      const smile = new T.Shape();
      smile.moveTo(-.134,.030); smile.quadraticCurveTo(0,-.003,.134,.030);
      smile.bezierCurveTo(.118,-.125,-.111,-.135,-.134,.030);
      const mouth = new T.Mesh(new T.ShapeGeometry(smile),flat("#5b382c"));
      mouth.position.set(0,.563,.775); plant.add(mouth);

      const sparkleGroup = new T.Group();
      plant.add(sparkleGroup);
      const sparks = Array.from({length:3},(_,i)=>{
        const star = new T.Mesh(new T.OctahedronGeometry(i===0?.09:.065),flat("#ffcc4e"));
        sparkleGroup.add(star); return star;
      });
      const breath = new T.Mesh(new T.TorusGeometry(.89,.021,8,72),flat("#8cdbf0"));
      breath.rotation.x=Math.PI/2; breath.position.y=.08; plant.add(breath);

      let dirty = true, visible = true, lastFrame = -100, previous = pose.current.eventId, bounceAt = -3;
      let lastPose: Pose | undefined;
      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
      const resize = () => {
        const {clientWidth:w, clientHeight:h} = node;
        if (!w || !h) return;
        const aspect = w/h;
        const halfHeight = Math.max(1.77,1.39/aspect);
        camera.top=halfHeight; camera.bottom=-halfHeight; camera.left=-halfHeight*aspect; camera.right=halfHeight*aspect;
        camera.updateProjectionMatrix();
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1,2));
        renderer.setSize(w,h,false); dirty = true;
      };
      resize();
      const sizing = new ResizeObserver(resize); sizing.observe(node);
      const observer = new IntersectionObserver(([entry]) => {visible=entry.isIntersecting;dirty=true;});
      observer.observe(node);
      const onLost = () => { if (!closed) setReady(false); };
      const onRestored = () => { dirty=true; if (!closed) setReady(true); };
      const onMotion = () => { dirty=true; };
      reduced.addEventListener("change",onMotion);
      const canvas = renderer.domElement;
      canvas.addEventListener("webglcontextlost",onLost);
      canvas.addEventListener("webglcontextrestored",onRestored);
      node.appendChild(canvas);
      renderer.setAnimationLoop(time => {
        if (!visible || document.hidden || time-lastFrame<40) return;
        const p=pose.current, still=reduced.matches, t=time/1000;
        if (still && !dirty && p===lastPose) return;
        lastPose=p; dirty=false; lastFrame=time;
        if (previous!==p.eventId) {previous=p.eventId;bounceAt=t;}
        const elapsed=t-bounceAt;
        const jump=!still && elapsed<.7 ? Math.sin(Math.PI*elapsed/.7):0;
        const idle=still?0:Math.sin(t*(p.routine==="Wind down"?.85:1.5));
        plant.position.y=jump*.10;
        plant.scale.set(1-.023*jump,1+.045*jump+idle*.006,1);
        plant.rotation.z=idle*.013+(p.cold && !still?Math.sin(t*12)*.012:0);
        leaves.forEach((leaf,i)=>{
          const angle=blades[i].angle;
          leaf.rotation.z=T.MathUtils.degToRad(angle+(p.dry?Math.sign(angle)*4:0)) + idle*.020;
        });
        const blinkPhase=t%4.8;
        const open=still?1:1-.93*Math.max(0,1-Math.abs(blinkPhase-4.58)/.095);
        for (const eye of eyes) eye.scale.y=open;
        sparkleGroup.visible=p.routine==="Morning" || p.routine==="Productivity";
        sparks.forEach((star,i)=>{
          const a=i*2.5;
          star.position.set(Math.cos(a)*1.04,1.12+i*.61+(still?0:Math.sin(t*2+a)*.09),.6);
          star.material.color.set(p.routine==="Morning"?"#ffca3d":"#c59cfd");
        });
        breath.visible=p.routine==="Wind down";
        breath.scale.setScalar(still?1:1+.13*Math.sin((p.phase??t)*Math.PI/5));
        renderer.render(scene,camera);
      });
      dispose=()=>{
        sizing.disconnect(); observer.disconnect();
        reduced.removeEventListener("change",onMotion);
        canvas.removeEventListener("webglcontextlost",onLost); canvas.removeEventListener("webglcontextrestored",onRestored);
        renderer.setAnimationLoop(null);
        plant.traverse(item=>{
          if (item instanceof T.Mesh) { item.geometry.dispose(); item.material.dispose(); }
        });
        renderer.dispose(); canvas.remove();
      };
      setReady(true);
    }
    build().catch(()=>{if(!closed)setReady(false);});
    return ()=>{closed=true;dispose?.();};
  },[]);

  return <div className="sprout-character" aria-hidden="true" data-routine={props.routine ?? undefined}>
    <span className="sprout-character-shadow"/>
    {!ready && <div className="sprout-character-art">
      {blades.map((b,i)=><span className="sprout-character-blade" key={i} style={{
        "--tip": b.light, "--base": b.dark, "--lean": `${-(b.angle + (props.dry ? Math.sign(b.angle)*4 : 0))}deg`,
        height:`${b.height*28}%`, left:`${50+b.x*25}%`,
      } as CSSProperties}/>)}
      <span className="sprout-character-ceramic"/>
      <span className="sprout-character-rim"/>
      <span className="sprout-character-face">
        <i className="sprout-character-eye"/><i className="sprout-character-eye"/>
        <i className="sprout-character-smile"/>
      </span>
    </div>}
    <div className="sprout-character-canvas" ref={host}/>
  </div>;
}
