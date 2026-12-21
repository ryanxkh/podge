import { ArtifactLibrary } from "../components";

export const metadata = { title: "Artifacts" };

export default function Artifacts() {
  return (
    <div className="library">
      <h1>Artifacts</h1>
      <ArtifactLibrary />
    </div>
  );
}
