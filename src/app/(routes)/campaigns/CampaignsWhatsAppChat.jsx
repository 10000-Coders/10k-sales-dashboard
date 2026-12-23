"use client";

import { useEffect, useRef, useState } from "react";
import axios from "@/axios";
import { cn } from "@/lib/utils";
import { ArrowLeft, Loader2, Lock, MessageCircle } from "lucide-react";
import { CHANNEL_LABEL } from "./CampaignsLeadTable";

function formatWhen(value) {
  if (!value) return "";
  const dt = new Date(value);
  if (Number.isNaN(dt.getTime())) return "";
  const now = new Date();
  const isToday = dt.toDateString() === now.toDateString();
  if (isToday) {
    return dt.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });
  }
  return dt.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function CampaignsWhatsAppChat({
  lead,
  counselorId,
  waNumberId,
  counselorName,
  number,
  onClose,
}) {
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const bottomRef = useRef(null);

  useEffect(() => {
    if (messages.length > 0) {
      bottomRef.current?.scrollIntoView({ behavior: "auto" });
    }
  }, [messages.length, lead?.id]);

  useEffect(() => {
    if (!lead?.id) {
      setMessages([]);
      setError(null);
      return;
    }
    let cancelled = false;

    const load = (isInitial) => {
      if (isInitial) {
        setLoading(true);
        setError(null);
      }
      axios
        .get(`/leads/${lead.id}/whatsapp-messages/`, {
          params: waNumberId
            ? { wa_number_id: waNumberId }
            : counselorId
              ? { counselor_id: counselorId }
              : undefined,
        })
        .then(({ data }) => {
          if (cancelled) return;
          setMessages(Array.isArray(data) ? data : []);
          if (isInitial) setError(null);
        })
        .catch((err) => {
          // A background poll failing shouldn't blank an already-loaded thread.
          if (cancelled || !isInitial) return;
          setMessages([]);
          setError(err.response?.data?.detail || "Could not load chat.");
        })
        .finally(() => {
          if (!cancelled && isInitial) setLoading(false);
        });
    };

    load(true);
    const interval = setInterval(() => load(false), 10000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [lead?.id, counselorId, waNumberId]);

  useEffect(() => {
    if (!lead || !onClose) return;
    const onKeyDown = (e) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [lead, onClose]);

  if (!lead) return null;

  const subtitle = [
    counselorName || lead.sales_person_name,
    number,
  ]
    .filter(Boolean)
    .join(" · ");
  const initial = (lead.name || "W").trim().charAt(0).toUpperCase();
  const now = new Date().toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      onClick={onClose}
    >
      {/* Phone bezel */}
      <div
        className="relative flex h-[600px] max-h-[85vh] w-[300px] flex-col rounded-[40px] bg-neutral-900 p-2.5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="absolute top-24 -left-[5px] h-8 w-[2.5px] rounded-l-sm bg-neutral-700" />
        <div className="absolute top-36 -left-[5px] h-10 w-[2.5px] rounded-l-sm bg-neutral-700" />
        <div className="absolute top-32 -right-[5px] h-14 w-[2.5px] rounded-r-sm bg-neutral-700" />

        {/* Screen */}
        <div className="relative isolate flex h-full w-full flex-col overflow-hidden rounded-[30px] bg-[#efeae2] text-neutral-900">
          <div className="flex shrink-0 items-center justify-between bg-[#008069] px-4 pt-2 pb-1 text-[11px] font-semibold text-white">
            <span className="font-bold tracking-tight">{now}</span>
            <span className="flex items-center gap-1 text-[10px] font-medium text-emerald-100">
              <Lock className="h-2.5 w-2.5" /> Read-only
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 bg-[#008069] px-3 py-2 text-white">
            <button
              type="button"
              onClick={onClose}
              className="p-0.5 text-white/90 transition-colors hover:text-white"
            >
              <ArrowLeft className="h-4 w-4" />
              <span className="sr-only">Close chat</span>
            </button>
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-emerald-700 text-[11px] font-bold text-white">
              {initial}
            </div>
            <div className="flex min-w-0 flex-col">
              <span className="max-w-[160px] truncate text-[12px] font-semibold leading-tight">
                {lead.name || "WhatsApp lead"}
              </span>
              <span className="mt-0.5 max-w-[160px] truncate text-[9.5px] font-medium leading-none text-emerald-200">
                {lead.mobile ? `${lead.mobile} · ${subtitle || CHANNEL_LABEL[lead.meta_channel] || "WhatsApp"}` : subtitle}
              </span>
            </div>
          </div>

          <div className="relative min-h-0 flex-1 overflow-y-auto p-2.5">
            <div className="flex min-h-full flex-col justify-end gap-1.5">
            {loading ? (
              <div className="flex flex-1 items-center justify-center text-neutral-500">
                <Loader2 className="h-5 w-5 animate-spin" />
              </div>
            ) : error ? (
              <p className="px-2 py-10 text-center text-xs text-destructive">{error}</p>
            ) : messages.length === 0 ? (
              <div className="px-2 py-10 text-center">
                <MessageCircle className="mx-auto mb-2 h-7 w-7 text-neutral-400" />
                <p className="text-xs font-medium text-neutral-700">No messages stored yet</p>
                <p className="mt-1 text-[10px] text-neutral-500">
                  New inbound and Business-app replies will show here.
                </p>
              </div>
            ) : (
              messages.map((m) => {
                const outbound = m.direction === "outbound";
                return (
                  <div
                    key={m.id || m.wamid}
                    className={cn("flex animate-fade-in-up", outbound ? "justify-end" : "justify-start")}
                  >
                    <div
                      className={cn(
                        "max-w-[85%] rounded-xl px-2.5 py-1.5 text-[12px] shadow-sm",
                        outbound
                          ? "rounded-tr-none bg-[#dcf8c6] text-neutral-900"
                          : "rounded-tl-none bg-white text-neutral-900"
                      )}
                    >
                      <p className="whitespace-pre-wrap break-words leading-relaxed">
                        {m.body || `[${m.message_type || "message"}]`}
                      </p>
                      <p className="mt-0.5 text-right text-[9px] text-neutral-500">
                        {formatWhen(m.occurred_at)}
                        {outbound ? " · Counselor" : " · Lead"}
                      </p>
                    </div>
                  </div>
                );
              })
            )}
            <div ref={bottomRef} />
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 bg-[#f0f2f5] px-3 py-2">
            <div className="flex flex-1 items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-[11px] text-neutral-400">
              <Lock className="h-3 w-3 shrink-0" />
              <span className="truncate">Reply in WhatsApp Business app</span>
            </div>
          </div>

          <div className="flex shrink-0 justify-center bg-[#f0f2f5] pb-1.5 pt-0.5">
            <div className="h-1 w-24 rounded-full bg-neutral-400" />
          </div>
        </div>
      </div>
    </div>
  );
}
