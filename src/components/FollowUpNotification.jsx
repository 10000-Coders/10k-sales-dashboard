"use client";

import { useState, useRef, useEffect } from "react";
import { useFollowUp } from "@/context/FollowUpProvider";
import { useSalesNotifications } from "@/context/SalesNotificationProvider";
import {
  Bell,
  Calendar,
  ChevronRight,
  BellRing,
  ArrowRightLeft,
  Search,
  Loader2,
  ChevronLeft,
  ArrowLeft,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useRouter } from "next/navigation";
import { FollowUpTimer } from "./FollowUpTimer";
import { toast } from "react-toastify";
import { cn } from "@/lib/utils";
import {
  formatNotificationTime,
  hrefForTransferNotification,
} from "@/lib/notificationLinks";

/** e.g. plural(1, "lead") -> "1 lead", plural(2, "lead") -> "2 leads" */
const plural = (count, word) => `${count} ${word}${count === 1 ? "" : "s"}`;

export const FollowUpNotification = () => {
  const router = useRouter();
  const { upcomingFollowUps, serverTimeOffset, permission, requestPermission } = useFollowUp();
  const {
    notifications,
    unreadCount,
    loading,
    page,
    totalPages,
    totalCount,
    fetchNotifications,
    markOneRead,
    markRead,
  } = useSalesNotifications();
  const [isOpen, setIsOpen] = useState(false);
  /** Default: follow-ups. Notifications list opens only via footer link. */
  const [panel, setPanel] = useState("followups");
  /** all | lead | student — footer View leads / View students filter this list in place. */
  const [followUpScope, setFollowUpScope] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [searchDebounce, setSearchDebounce] = useState("");
  const dropdownRef = useRef(null);
  const searchInputRef = useRef(null);

  const activeFollowUps = upcomingFollowUps
    .filter((item) => {
      const due = new Date(item.followUpAt).getTime();
      const now = Date.now() - serverTimeOffset;
      return due - now < 3600000;
    })
    .sort((a, b) => new Date(a.followUpAt) - new Date(b.followUpAt));

  const leadCount = activeFollowUps.filter((i) => i.type === "lead").length;
  const studentCount = activeFollowUps.filter((i) => i.type === "student").length;
  const visibleFollowUps =
    followUpScope === "all"
      ? activeFollowUps
      : activeFollowUps.filter((item) => item.type === followUpScope);
  const badgeCount = activeFollowUps.length + unreadCount;
  // Only mention the types that are present, e.g. "1 student" rather than "0 leads, 1 student".
  const typeSummary = [
    leadCount > 0 && plural(leadCount, "lead"),
    studentCount > 0 && plural(studentCount, "student"),
  ]
    .filter(Boolean)
    .join(", ");
  const followUpTitle =
    followUpScope === "lead"
      ? "Lead follow-ups"
      : followUpScope === "student"
        ? "Student follow-ups"
        : "Upcoming Follow-ups";
  const followUpSummary =
    followUpScope === "lead"
      ? plural(visibleFollowUps.length, "lead")
      : followUpScope === "student"
        ? plural(visibleFollowUps.length, "student")
        : `${activeFollowUps.length} active${typeSummary ? ` · ${typeSummary}` : ""}`;
  const emptyFollowUpMessage =
    followUpScope === "lead"
      ? "No urgent lead follow-ups"
      : followUpScope === "student"
        ? "No urgent student follow-ups"
        : "No urgent follow-ups";

  useEffect(() => {
    const t = setTimeout(() => setSearchDebounce(searchQuery.trim()), 700);
    return () => clearTimeout(t);
  }, [searchQuery]);

  useEffect(() => {
    if (!isOpen || panel !== "notifications") return;
    fetchNotifications({
      page: 1,
      search: searchDebounce,
    });
  }, [isOpen, panel, searchDebounce, fetchNotifications]);

  useEffect(() => {
    if (!isOpen) {
      setPanel("followups");
      setFollowUpScope("all");
      setSearchQuery("");
      setSearchDebounce("");
    }
  }, [isOpen]);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const handleEnableAlerts = async (e) => {
    e.stopPropagation();
    const result = await requestPermission();
    if (result === "granted") {
      toast.success(
        "Desktop alerts enabled. Keep one dashboard tab open; reminders appear even on WhatsApp or other sites."
      );
    } else if (result === "denied") {
      toast.warn(
        "Notifications are blocked. Allow them in your browser site settings for this dashboard."
      );
    }
  };

  const navigateTo = (href) => {
    router.push(href);
    setIsOpen(false);
  };

  const goToPage = (nextPage) => {
    fetchNotifications({
      page: nextPage,
      search: searchDebounce,
    });
  };

  const handleTransferClick = async (item) => {
    if (!item.is_read) {
      await markOneRead(item.id);
    }
    navigateTo(hrefForTransferNotification(item));
  };

  const handleMarkAllTransfersRead = async (e) => {
    e.stopPropagation();
    await markRead({ all: true });
    goToPage(1);
  };

  const openNotificationsPanel = (e) => {
    e?.stopPropagation();
    setPanel("notifications");
    setTimeout(() => searchInputRef.current?.focus(), 50);
  };

  const showFollowUps = (scope) => (e) => {
    e?.stopPropagation();
    setPanel("followups");
    setFollowUpScope(scope);
  };

  return (
    <div className="relative" ref={dropdownRef}>
      <Button
        variant="ghost"
        size="icon"
        className="relative"
        onClick={() => setIsOpen(!isOpen)}
        title={
          permission !== "granted"
            ? "Enable desktop alerts for follow-up reminders"
            : "Notifications"
        }
      >
        <Bell className="h-5 w-5" />
        {permission !== "granted" ? (
          <span className="absolute right-0.5 top-0.5 h-2 w-2 rounded-full bg-amber-500 ring-2 ring-background" />
        ) : null}
        {badgeCount > 0 && (
          <span className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-0.5 text-[10px] font-bold text-white">
            {badgeCount > 99 ? "99+" : badgeCount}
          </span>
        )}
      </Button>

      {isOpen && (
        <div className="absolute right-0 top-full z-50 mt-2 w-[22rem] rounded-lg border bg-white shadow-xl dark:bg-slate-900 sm:w-96">
          {permission !== "granted" && (
            <div className="border-b bg-amber-50 px-4 py-3 dark:bg-amber-950/40">
              <p className="text-xs text-amber-950 dark:text-amber-100">
                Click below and allow notifications in your browser. Keep one dashboard tab
                open (can be in the background). Sound plays when you are on the dashboard tab.
              </p>
              <Button
                type="button"
                size="sm"
                className="mt-2 w-full gap-2"
                onClick={handleEnableAlerts}
              >
                <BellRing className="h-4 w-4" />
                Enable desktop alerts
              </Button>
            </div>
          )}

          {panel === "notifications" ? (
            <>
              <div className="flex items-center justify-between gap-2 border-b px-3 py-2.5">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-8 gap-1 px-2 text-xs"
                  onClick={() => setPanel("followups")}
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Back
                </Button>
                <h3 className="text-sm font-semibold">Notifications</h3>
                <span className="min-w-[4rem] text-right text-xs text-muted-foreground">
                  {unreadCount > 0 ? `${unreadCount} unread` : "No unread"}
                </span>
              </div>

              <div className="border-b px-3 py-2">
                <div className="relative">
                  <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    ref={searchInputRef}
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search notification message..."
                    className="h-8 pl-8 text-xs"
                    onClick={(e) => e.stopPropagation()}
                  />
                </div>
              </div>

              <div className="max-h-[280px] overflow-auto py-1">
                {loading ? (
                  <div className="flex items-center justify-center gap-2 px-4 py-8 text-xs text-muted-foreground">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Loading…
                  </div>
                ) : notifications.length === 0 ? (
                  <div className="flex flex-col items-center justify-center px-4 py-8 text-center">
                    <ArrowRightLeft className="h-7 w-7 text-muted-foreground/30" />
                    <p className="mt-2 text-sm text-muted-foreground">
                      {searchDebounce
                        ? "No notifications match your search."
                        : "No notifications yet."}
                    </p>
                  </div>
                ) : (
                  notifications.map((item) => (
                    <button
                      key={`transfer-${item.id}`}
                      className={cn(
                        "flex w-full items-start gap-3 border-b border-muted/30 px-4 py-3 text-left transition-colors hover:bg-muted/50 last:border-0",
                        !item.is_read && "bg-orange-50/70 dark:bg-orange-950/20"
                      )}
                      onClick={() => handleTransferClick(item)}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <p className="truncate text-sm font-medium">{item.title}</p>
                          {!item.is_read ? (
                            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-orange-500" />
                          ) : null}
                        </div>
                        <p className="mt-0.5 whitespace-pre-line line-clamp-3 text-xs text-muted-foreground">
                          {item.message}
                        </p>
                        <div className="mt-1 flex items-center justify-between">
                          <span className="text-[10px] text-muted-foreground">
                            {formatNotificationTime(item.created_at)}
                            {item.payload?.lead_count
                              ? ` · ${plural(item.payload.lead_count, "lead")}`
                              : ""}
                          </span>
                          <ChevronRight className="h-3 w-3 text-muted-foreground" />
                        </div>
                      </div>
                    </button>
                  ))
                )}
              </div>

              <div className="flex items-center justify-between gap-2 border-t px-3 py-2">
                {unreadCount > 0 ? (
                  <Button
                    variant="link"
                    className="h-auto p-0 text-xs text-primary"
                    onClick={handleMarkAllTransfersRead}
                  >
                    Mark all as read
                  </Button>
                ) : (
                  <span className="text-[10px] text-muted-foreground">
                    {totalCount > 0 ? `${totalCount} total` : ""}
                  </span>
                )}
                {totalPages > 1 ? (
                  <div className="flex items-center gap-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7"
                      disabled={loading || page <= 1}
                      onClick={(e) => {
                        e.stopPropagation();
                        goToPage(page - 1);
                      }}
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </Button>
                    <span className="min-w-[3rem] text-center text-[10px] text-muted-foreground">
                      {page}/{totalPages}
                    </span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7"
                      disabled={loading || page >= totalPages}
                      onClick={(e) => {
                        e.stopPropagation();
                        goToPage(page + 1);
                      }}
                    >
                      <ChevronRight className="h-4 w-4" />
                    </Button>
                  </div>
                ) : null}
              </div>
            </>
          ) : (
            <>
              <div className="flex items-center justify-between border-b px-4 py-3">
                <h3 className="text-sm font-semibold">{followUpTitle}</h3>
                <span className="text-xs text-muted-foreground">{followUpSummary}</span>
              </div>
              <div className="max-h-[320px] overflow-auto py-2">
                {visibleFollowUps.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-10 text-center">
                    <Calendar className="h-8 w-8 text-muted-foreground/30" />
                    <p className="mt-2 text-sm text-muted-foreground">{emptyFollowUpMessage}</p>
                    {unreadCount > 0 && followUpScope === "all" ? (
                      <p className="mt-1 text-xs text-muted-foreground">
                        {plural(unreadCount, "unread transfer notification")} — open Notifications below
                      </p>
                    ) : null}
                  </div>
                ) : (
                  visibleFollowUps.map((item) => (
                    <button
                      key={`${item.type}-${item.id}`}
                      className="flex w-full items-start gap-3 border-b border-muted/30 px-4 py-3 text-left transition-colors hover:bg-muted/50 last:border-0"
                      onClick={() => navigateTo(item.href)}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <p className="truncate text-sm font-medium">{item.name}</p>
                          <span
                            className={`shrink-0 rounded px-1.5 py-0.5 text-[9px] font-semibold uppercase ${
                              item.type === "student"
                                ? "bg-violet-100 text-violet-800"
                                : "bg-blue-100 text-blue-800"
                            }`}
                          >
                            {item.type === "student" ? "Student" : "Lead"}
                          </span>
                        </div>
                        <div className="mt-1 flex items-center justify-between">
                          <FollowUpTimer followUpAt={item.followUpAt} className="text-xs" />
                          <ChevronRight className="h-3 w-3 text-muted-foreground" />
                        </div>
                      </div>
                    </button>
                  ))
                )}
              </div>
            </>
          )}

          <div className="flex gap-2 border-t px-4 py-2">
            <Button
              variant="link"
              className={cn(
                "h-auto flex-1 p-0 text-xs text-primary",
                panel === "followups" && followUpScope === "lead" && "font-semibold"
              )}
              onClick={showFollowUps("lead")}
            >
              View leads
            </Button>
            <Button
              variant="link"
              className={cn(
                "h-auto flex-1 p-0 text-xs text-primary",
                panel === "followups" && followUpScope === "student" && "font-semibold"
              )}
              onClick={showFollowUps("student")}
            >
              View students
            </Button>
            <Button
              variant="link"
              className={cn(
                "h-auto flex-1 p-0 text-xs text-primary",
                panel === "notifications" && "font-semibold"
              )}
              onClick={openNotificationsPanel}
            >
              Notifications
              {unreadCount > 0 ? ` (${unreadCount})` : ""}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
};
