import { CyrexonLoader } from "@/components/ui/cyrexon-loader";

export default function Loading() {
  return (
    <CyrexonLoader
      fullScreen
      label="Loading Cyroxen Console"
      sublabel="Syncing telemetry & security workspace"
    />
  );
}
