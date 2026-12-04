"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { useSelector } from "react-redux";
import axios from "@/axios";

const SalesNotificationContext = createContext(null);

export const NOTIFICATION_PAGE_SIZE = 10;

export const useSalesNotifications = () => {
  const context = useContext(SalesNotificationContext);
  if (!context) {
    throw new Error("useSalesNotifications must be used within a SalesNotificationProvider");
  }
  return context;
};

export const SalesNotificationProvider = ({ children }) => {
  const user = useSelector((state) => state.userAuth?.user);
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(0);
  const [totalCount, setTotalCount] = useState(0);
  const [search, setSearch] = useState("");
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const fetchUnreadCount = useCallback(async () => {
    if (!user?.id) return;
    try {
      const { data } = await axios.get("/notifications/unread-count/");
      if (!mountedRef.current) return;
      setUnreadCount(Number(data?.unread_count) || 0);
    } catch (error) {
      console.error("Failed to fetch unread notification count:", error);
    }
  }, [user?.id]);

  const fetchNotifications = useCallback(
    async ({
      page: pageNum = 1,
      search: searchText = "",
      unreadOnly = false,
      readOnly = false,
    } = {}) => {
      if (!user?.id) return;
      setLoading(true);
      try {
        const params = new URLSearchParams();
        params.set("page", String(pageNum));
        params.set("page_size", String(NOTIFICATION_PAGE_SIZE));
        const q = String(searchText || "").trim();
        if (q) params.set("search", q);
        if (unreadOnly) params.set("unread_only", "true");
        if (readOnly) params.set("read_only", "true");
        const { data } = await axios.get(`/notifications/?${params.toString()}`);
        if (!mountedRef.current) return;
        const list = Array.isArray(data?.results) ? data.results : [];
        setNotifications(list);
        setUnreadCount(Number(data?.unread_count) || 0);
        const count = Number(data?.count) || list.length;
        const size = Number(data?.page_size) || NOTIFICATION_PAGE_SIZE;
        setTotalCount(count);
        setTotalPages(
          Number(data?.total_pages) || Math.max(0, Math.ceil(count / size))
        );
        setPage(Number(data?.page) || pageNum);
        setSearch(q);
      } catch (error) {
        console.error("Failed to fetch sales notifications:", error);
        if (!mountedRef.current) return;
        setNotifications([]);
        setTotalCount(0);
        setTotalPages(0);
      } finally {
        if (mountedRef.current) setLoading(false);
      }
    },
    [user?.id]
  );

  const refreshNotifications = useCallback(async () => {
    await fetchNotifications({ page, search });
  }, [fetchNotifications, page, search]);

  const markRead = useCallback(
    async ({ ids, all = false } = {}) => {
      if (!user?.id) return 0;
      const body = all ? { all: true } : { ids: ids || [] };
      if (!all && (!body.ids || body.ids.length === 0)) return 0;

      try {
        const { data } = await axios.post("/notifications/mark-read/", body);
        const marked = Number(data?.marked_read_count) || 0;

        if (!mountedRef.current) return marked;

        if (all) {
          setNotifications((prev) =>
            prev.map((n) => ({ ...n, is_read: true, read_at: n.read_at || new Date().toISOString() }))
          );
          setUnreadCount(0);
        } else {
          const idSet = new Set(body.ids);
          setNotifications((prev) =>
            prev.map((n) =>
              idSet.has(n.id)
                ? { ...n, is_read: true, read_at: n.read_at || new Date().toISOString() }
                : n
            )
          );
          setUnreadCount((prev) => Math.max(0, prev - marked));
        }
        return marked;
      } catch (error) {
        console.error("Failed to mark notifications read:", error);
        return 0;
      }
    },
    [user?.id]
  );

  const markOneRead = useCallback(
    async (id) => {
      if (!id) return 0;
      return markRead({ ids: [id] });
    },
    [markRead]
  );

  // Badge only — no continuous polling. Full list loads when bell opens.
  useEffect(() => {
    if (!user?.id) {
      setNotifications([]);
      setUnreadCount(0);
      setPage(1);
      setTotalPages(0);
      setTotalCount(0);
      setSearch("");
      return;
    }
    fetchUnreadCount();
  }, [user?.id, fetchUnreadCount]);

  const value = {
    notifications,
    unreadCount,
    loading,
    page,
    totalPages,
    totalCount,
    search,
    pageSize: NOTIFICATION_PAGE_SIZE,
    fetchNotifications,
    refreshNotifications,
    fetchUnreadCount,
    markRead,
    markOneRead,
  };

  return (
    <SalesNotificationContext.Provider value={value}>
      {children}
    </SalesNotificationContext.Provider>
  );
};
