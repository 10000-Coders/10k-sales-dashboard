"use client";

import { useCallback, useEffect, useState } from "react";
import { useSelector } from "react-redux";
import { Button } from "@/components/ui/button";
import { canSeeWati } from "@/lib/watiAccess";
import {
  fetchWatiHealth,
  fetchWatiOverview,
  fetchWatiSettings,
} from "@/lib/watiApi";
import WatiHealthStrip from "@/components/wati/WatiHealthStrip";
import WatiOverviewTab from "@/components/wati/WatiOverviewTab";
import WatiResendTab from "@/components/wati/WatiResendTab";
import WatiSettingsTab from "@/components/wati/WatiSettingsTab";

const TABS = [
  { id: "overview", label: "Overview" },
  { id: "resend", label: "Resend & follow-up" },
  { id: "templates", label: "Source & templates" },
];

export default function WatiAutomationsClient() {
  const role = useSelector((state) => state.userAuth?.user?.role);
  const allowed = canSeeWati(role);
  const [tab, setTab] = useState("overview");
  const [health, setHealth] = useState(null);
  const [settings, setSettings] = useState(null);
  const [usage, setUsage] = useState(null);
  const [stripLoading, setStripLoading] = useState(true);
  const [stripError, setStripError] = useState("");
  const [stripKey, setStripKey] = useState(0);

  const loadStrip = useCallback(async () => {
    setStripLoading(true);
    setStripError("");
    try {
      const [healthRes, settingsRes, overviewRes] = await Promise.all([
        fetchWatiHealth(),
        fetchWatiSettings(),
        fetchWatiOverview(),
      ]);
      setHealth(healthRes.data);
      setSettings(settingsRes.data);
      setUsage(overviewRes.data?.api_usage || null);
      setStripKey((value) => value + 1);
    } catch (err) {
      setStripError(err.response?.data?.detail || "Could not load WhatsApp status.");
    } finally {
      setStripLoading(false);
    }
  }, []);

  useEffect(() => {
    if (allowed) loadStrip();
  }, [allowed, loadStrip]);

  if (!allowed) return null;

  return (
    <div className="flex w-full max-w-full flex-1 flex-col gap-4 p-4 sm:p-6">
      <div>
        <h1 className="text-2xl font-semibold">WATI automations</h1>
        <p className="text-sm text-muted-foreground">
          WhatsApp results, sending rules, and follow-up for managers.
        </p>
      </div>

      <WatiHealthStrip
        health={health}
        settings={settings}
        usage={usage}
        loading={stripLoading}
        error={stripError}
        onRetry={loadStrip}
      />

      <div className="flex flex-wrap gap-2">
        {TABS.map((item) => (
          <Button
            key={item.id}
            type="button"
            variant={tab === item.id ? "default" : "outline"}
            className="h-9 px-3 text-sm"
            onClick={() => setTab(item.id)}
          >
            {item.label}
          </Button>
        ))}
      </div>

      {tab === "overview" ? <WatiOverviewTab stripKey={stripKey} settings={settings} /> : null}
      {tab === "resend" ? <WatiResendTab settings={settings} /> : null}
      {tab === "templates" ? (
        <WatiSettingsTab
          settings={settings}
          usage={usage}
          onSettingsSaved={(next) => {
            setSettings(next);
            loadStrip();
          }}
        />
      ) : null}
    </div>
  );
}
