import { pageMetadata } from "@/lib/metadata";
import ReviewClient from "./client";

export const metadata = pageMetadata(
  "Review stories — Kinga Binti",
  "Read stories and decide what they are about, before seeing the app's guess.",
);

export default function Review() {
  return <ReviewClient />;
}
