import type { Metadata } from "next";
import { LaunchesView } from "./LaunchesView";

export const metadata: Metadata = { title: "Lanzamientos" };

export default function LanzamientosPage() {
  return <LaunchesView />;
}
