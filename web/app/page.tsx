import { Suspense } from "react";
import FamilyPage from "@/components/FamilyPage";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };
async function Entry({ searchParams }: Props) {
  const {demo, view} = await searchParams;
  const sample = demo === "1" && view !== "postbox";
  return <FamilyPage key={sample ? "sample" : "live"} demo={sample}
    initialView={view === "postbox" ? "messages" : view === "nudges" ? "nudges" : "home"}/>;
}
export default function Home(props: Props) {
  return <Suspense fallback={<main className="gg">Opening Sprout…</main>}><Entry {...props}/></Suspense>;
}
