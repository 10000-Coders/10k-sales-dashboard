"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import withPrivateAuth from "@/components/withPrivateAuth";

/** Old route — redirect to Campaigns. */
function AttributionRedirect() {
  const router = useRouter();
  useEffect(() => {
    router.replace("/campaigns");
  }, [router]);
  return null;
}

export default withPrivateAuth(AttributionRedirect);
