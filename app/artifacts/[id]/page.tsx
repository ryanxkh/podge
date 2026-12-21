import { PlanView } from "./plan-view";

export const metadata = { title: "Artifact" };

export default async function ArtifactPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <PlanView key={id} id={id} />;
}
