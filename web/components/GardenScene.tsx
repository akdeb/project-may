import SproutScene from "./SproutScene";

export default function GardenScene({dry,cold,eventId}:{dry:boolean;cold:boolean;eventId:number}) {
  return <div className="garden-scene" aria-hidden="true">
    <svg className="garden-landscape" viewBox="0 0 640 240" preserveAspectRatio="none" focusable="false">

      <g fill="#f4ffe1" opacity=".73"><path d="M337 51a11 11 0 0 1 11-11 16 16 0 0 1 31 2 9 9 0 0 1 9 9Z"/><path d="M570 85a9 9 0 0 1 9-8 13 13 0 0 1 25 2 8 8 0 0 1 8 6Z"/></g>
      <path fill="#94d76c" d="M110 240C220 214 258 162 323 177c81 19 128-70 206-58 45 7 68 29 111 19v102Z"/>
      <path fill="#7ec65b" d="M220 240c42-15 87-60 151-47 87 18 102 5 170-22 44-17 67-21 99-18v87Z"/>
      <path fill="#64af4d" d="M340 240c54-10 90-30 154-22 63 7 82-30 146-33v55Z"/>
      <g fill="#509944"><path d="m609 211-3-16 9 11 4-19 4 19 10-7-4 13Z"/><path d="m366 213-2-10 6 6 4-12 2 13 5-3-1 6Z"/></g>
      <g fill="#fff2a0"><circle cx="393" cy="202" r="2"/><circle cx="587" cy="190" r="2"/><circle cx="574" cy="204" r="3"/><circle cx="317" cy="220" r="2"/></g>
    </svg>
    <i className="garden-sun"/>
    <div className="companion-figure"><SproutScene dry={dry} cold={cold} eventId={eventId} routine={null} phase={null}/></div>
  </div>;
}
