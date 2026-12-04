import { PipelineClient } from "@/components/pipeline/pipeline-client";
import { puede } from "@/lib/auth/roles";
import { getSessionOrNull } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export default async function PipelinePage() {
  const session = await getSessionOrNull();
  return (
    <PipelineClient
      canManageStages={
        session ? puede(session, "gestionar_embudo") : false
      }
    />
  );
}
