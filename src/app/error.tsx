"use client";

import { Button, Panel } from "@/components/ui/primitives";
export default function WorkspaceError({ reset }: { reset: () => void }) {
  return <Panel title="Workspace unavailable"><div className="panel-content">
    <p>Reload this workspace to continue working with the SafeReach scenario.</p>
    <Button onClick={reset}>Try again</Button>
  </div></Panel>;
}
