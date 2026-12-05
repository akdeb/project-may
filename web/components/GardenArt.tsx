import type { ReactNode } from "react";

export type GardenArtName = "morning" | "focus" | "wind" | "letter" | "day" | "sprout";

function Spark({ x, y, size, color }: { x: number; y: number; size: number; color: string }) {
  return <path fill={color} transform={`translate(${x} ${y}) scale(${size})`}
    d="M0-6C.7-2.1 2.1-.7 6 0 2.1.7.7 2.1 0 6-.7 2.1-2.1.7-6 0-2.1-.7-.7-2.1 0-6Z" />;
}

const drawings: Record<GardenArtName, ReactNode> = {
  morning: <>
    <g fill="none" stroke="#F2AB29" strokeWidth="4" strokeLinecap="round">
      <path d="M46 12v7m-19-1 3.5 6M14 31l6 3m43-16-3 5m16 8-6 4" />
    </g>
    <circle cx="45" cy="47" r="22" fill="#F3A12B" />
    <circle cx="44" cy="44" r="20" fill="#FFCB40" />
    <path d="M31 37a15 15 0 0 1 10-7" fill="none" stroke="#FFE992" strokeWidth="5" strokeLinecap="round" />
    <path d="M9 57c8-3 12-10 23-10 13 0 21 11 31 13 4 1 10 0 16-2-4 11-16 17-34 17-18 0-32-6-36-18Z" fill="#92BF59" />
    <path d="M12 60c12 2 22 0 33-6 16-9 26-8 36-2-2 13-15 25-35 25-16 0-29-6-34-17Z" fill="#4C9164" />
    <path d="M17 66c10 1 17 0 24-3 7-3 11-7 18-7" fill="none" stroke="#BADE84" strokeWidth="3" strokeLinecap="round" />
    <g fill="#FFF7D9"><path d="M58 33a5 5 0 0 1 5-5 6 6 0 0 1 11 0 4 4 0 1 1 0 8H61a3 3 0 0 1-3-3Z" /></g>
    <Spark x={15} y={43} size={.55} color="#FBC642" />
  </>,
  focus: <>
    <ellipse cx="45" cy="77" rx="25" ry="4" fill="#AB94DB" opacity=".32" />
    <g transform="rotate(-12 44 47)">
      <path d="m27 65-4 10a3 3 0 0 0 5 3l8-10m16-1 4 10a3 3 0 0 0 6-2l-1-11" fill="#7555AD" />
      <ellipse cx="44" cy="47" rx="29" ry="30" fill="#8161BE" />
      <ellipse cx="40" cy="45" rx="27" ry="29" fill="#B397E8" />
      <ellipse cx="40" cy="45" rx="21" ry="23" fill="#EFE4FF" />
      <ellipse cx="40" cy="45" rx="15.5" ry="17" fill="#AB88DF" />
      <ellipse cx="40" cy="45" rx="9" ry="10" fill="#F9F2FF" />
      <ellipse cx="40" cy="45" rx="4" ry="4.5" fill="#8A5EC2" />
      <path d="M18 36c2-6 6-11 11-14" fill="none" stroke="#D3B9F6" strokeWidth="3" strokeLinecap="round" />
    </g>
    <path d="m40 46 24-22" stroke="#674887" strokeWidth="5" strokeLinecap="round" />
    <path d="m42 43 23-22" stroke="#76559D" strokeWidth="3" strokeLinecap="round" />
    <path d="m60 26 1-10 10-8 1 10 9 1-10 9Z" fill="#B48AE8" />
    <path d="m60 26 12-8 9 1-10 9Z" fill="#9A73CE" />
    <Spark x={13} y={17} size={.76} color="#B296DC" />
    <Spark x={77} y={48} size={.53} color="#B296DC" />
  </>,
  wind: <>
    <ellipse cx="43" cy="77" rx="23" ry="3.5" fill="#80AACB" opacity=".27" />
    <path d="M52 17c2 0 3 2 1 4-8 8-11 18-6 29 5 10 15 14 25 13 2 0 3 2 1 4-7 7-18 12-30 9-18-4-29-22-25-39 4-13 17-22 34-20Z" fill="#4689C4" />
    <path d="M51 14c2 0 3 2 1 4-8 8-11 18-6 29 5 10 15 14 25 13 2 0 3 2 1 4-8 7-19 10-30 7-17-4-26-20-22-36 3-13 15-21 31-21Z" fill="#7CBCEB" />
    <path d="M27 36c2-6 6-11 12-14" fill="none" stroke="#BDE9FF" strokeWidth="4" strokeLinecap="round" />
    <path d="M29 48q3 4 6 1m4 6q3 3 6 0" fill="none" stroke="#355979" strokeWidth="2.7" strokeLinecap="round" />
    <ellipse cx="31" cy="54" rx="3.5" ry="2" transform="rotate(16 31 54)" fill="#A2CEF0" />
    <path d="m66 21 2.4 5.4 6 .4-4.5 4 1.4 5.8-5.3-3-5.1 3 1.1-5.9-4.4-3.9 6-.5Z" fill="#FFD269" />
    <Spark x={76} y={47} size={.72} color="#E5AE43" />
    <Spark x={14} y={57} size={.57} color="#7CBCEB" />
    <circle cx="56" cy="40" r="1.8" fill="#E9BB59" />
  </>,
  letter: <>
    <ellipse cx="44" cy="76" rx="28" ry="4" fill="#DD9D7E" opacity=".25" />
    <g transform="rotate(-8 44 46)">
      <path d="M13 38 38 18q6-5 12 0l25 21v28a6 6 0 0 1-6 6H19a6 6 0 0 1-6-6Z" fill="#D47F62" />
      <path d="M15 38 39 19q5-4 10 0l24 19-29 20Z" fill="#BD714F" />
      <rect x="24" y="16" width="38" height="38" rx="5" transform="rotate(8 43 35)" fill="#FBE6BD" />
      <rect x="25" y="13" width="38" height="39" rx="5" transform="rotate(8 44 32)" fill="#FFFAE9" />
      <path d="M44 41c-3-3-10-7-10-12 0-6 7-8 10-3 4-5 11-2 10 3-1 5-7 9-10 12Z" fill="#5C9F58" />
      <path d="M13 38 44 56l31-18v26a6 6 0 0 1-6 6H19a6 6 0 0 1-6-6Z" fill="#F5B28B" />
      <path d="m13 38 23 16-20 13q-3-2-3-5Z" fill="#F9C4A0" />
      <path d="m75 38-23 16 20 13q3-2 3-5Z" fill="#EC9D78" />
      <path d="m18 67 23-15q3-2 6 0l22 15" fill="none" stroke="#FFD1AF" strokeWidth="2.5" strokeLinecap="round" />
    </g>
    <Spark x={74} y={19} size={.78} color="#E8AA54" />
    <Spark x={12} y={27} size={.52} color="#E8AA54" />
  </>,
  day: <>
    <ellipse cx="44" cy="76" rx="26" ry="4" fill="#BFA471" opacity=".27" />
    <g transform="rotate(7 44 45)">
      <rect x="18" y="21" width="52" height="51" rx="8" fill="#C7AE79" />
      <rect x="16" y="18" width="52" height="50" rx="8" fill="#FFF9DF" />
      <path d="M16 26a8 8 0 0 1 8-8h36a8 8 0 0 1 8 8v10H16Z" fill="#F4B54F" />
      <path d="M16 32h52v4H16Z" fill="#EAA345" />
      <path d="M28 15v10m27-10v10" fill="none" stroke="#788C70" strokeWidth="5" strokeLinecap="round" />
      <circle cx="42" cy="51" r="7" fill="#FFC94B" />
      <path d="M42 40v2m0 18v2M31 51h2m18 0h2m-19-8 2 2m12 12 2 2m0-16-2 2M36 57l-2 2" stroke="#E9AC38" strokeWidth="2.5" strokeLinecap="round" />
    </g>
    <Spark x={75} y={44} size={.75} color="#E8AC42" />
    <Spark x={12} y={60} size={.54} color="#E8AC42" />
  </>,
  sprout: <>
    <path d="M44 51c-3-9-4-19-1-26" fill="none" stroke="#397C53" strokeWidth="5" strokeLinecap="round" />
    <path d="M43 38c-11 1-26-7-27-23 13-3 28 4 29 18q0 4-2 5Z" fill="#68B86C" />
    <path d="M44 35C40 18 57 9 72 11c1 15-10 29-25 27q-2 0-3-3Z" fill="#4B9D60" />
    <path d="M47 32c4-6 9-10 16-13" fill="none" stroke="#80C679" strokeWidth="3.6" strokeLinecap="round" />
    <path d="M25 45h39l-4 24a7 7 0 0 1-7 6H35a7 7 0 0 1-7-6Z" fill="#CA785C" />
    <path d="M27 48h34l-4 19a5 5 0 0 1-5 4H35a5 5 0 0 1-5-4Z" fill="#E59773" />
    <rect x="22" y="42" width="44" height="10" rx="4" fill="#E99773" />
    <path d="M25 45h36" stroke="#F4B68D" strokeWidth="2" strokeLinecap="round" />
    <g fill="#634337"><ellipse cx="37" cy="59" rx="1.8" ry="2.5" /><ellipse cx="51" cy="59" rx="1.8" ry="2.5" /></g>
    <path d="M41 64q3 2.5 6 0" fill="none" stroke="#634337" strokeWidth="2" strokeLinecap="round" />
  </>,
};

export function GardenArt({ name, className }: { name: GardenArtName; className?: string }) {
  return <svg className={className} width="88" height="88" viewBox="0 0 88 88" fill="none" aria-hidden="true" focusable="false">
    {drawings[name]}
  </svg>;
}

export default GardenArt;
