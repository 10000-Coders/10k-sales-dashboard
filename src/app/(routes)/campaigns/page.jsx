"use client";

import withPrivateAuth from "@/components/withPrivateAuth";
import CampaignsClient from "./CampaignsClient";

function CampaignsPage() {
  return <CampaignsClient />;
}

export default withPrivateAuth(CampaignsPage);
