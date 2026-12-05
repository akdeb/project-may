import { Suspense } from "react";
import FamilyPage from "@/components/FamilyPage";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };
async function Entry({ searchParams }: Props) {
  return <FamilyPage demo={(await searchParams).demo === "1"} />;
}
export default function Home(props: Props) {
  return <Suspense fallback={<main className="gg">Opening Sprout…</main>}><Entry {...props}/></Suspense>;
}
