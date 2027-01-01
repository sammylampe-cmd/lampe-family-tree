import { FamilyApp } from "@/components/FamilyApp";
import { loadStaticFamily } from "@/lib/static-family";

export default function Home() {
  return <FamilyApp initialData={loadStaticFamily()} />;
}
