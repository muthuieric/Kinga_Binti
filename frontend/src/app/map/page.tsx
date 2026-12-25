import { pageMetadata } from "@/lib/metadata";
import SignalsClient from "./client";

export const metadata = pageMetadata(
  "Signals recorded — Kinga Binti",
  "What reviewers found in the stories of the 11 sub-counties of Narok and Kajiado.",
);

export default function Signals() {
  return <SignalsClient />;
}
