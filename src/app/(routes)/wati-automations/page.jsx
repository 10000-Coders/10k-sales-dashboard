"use client";

import withPrivateAuth from "@/components/withPrivateAuth";
import WatiAutomationsClient from "@/components/wati/WatiAutomationsClient";

function WatiAutomationsPage() {
  return <WatiAutomationsClient />;
}

export default withPrivateAuth(WatiAutomationsPage);
