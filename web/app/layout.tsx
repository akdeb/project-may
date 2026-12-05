import type { Metadata } from "next";
import { Nunito } from "next/font/google";
import "./globals.css";

const nunito = Nunito({variable:"--font-garden", subsets:["latin"], display:"swap"});
export const metadata: Metadata = {
  title: "GoGo Granny · The windowsill",
  description: "Send a note to Gran, share a little ritual, and see the windowsill through Sprout’s eyes.",
  icons: {icon:"/sprout-mark.svg"},
};
export default function RootLayout({children}: LayoutProps<"/">) {
  return <html lang="en" className={nunito.variable}><body>{children}</body></html>;
}
