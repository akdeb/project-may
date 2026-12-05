import { Suspense } from "react";
import FamilyPage from "@/components/FamilyPage";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };
async function Entry({ searchParams }: Props) {
  const {demo, view} = await searchParams;
  return <FamilyPage key={demo === "1" ? "sample" : "live"} demo={demo === "1"} startOnNudges={view === "nudges"} />;
}
export default function Home(props: Props) {
  return <Suspense fallback={<main className="gg">Opening Sprout…</main>}><Entry {...props}/></Suspense>;
}
