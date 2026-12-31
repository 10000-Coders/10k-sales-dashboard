import { useEffect, useState } from "react";
import { currentServerDate, fetchServerDate } from "@/lib/paymentValidation";

const DATE_CHECK_INTERVAL_MS = 60 * 1000;

/** Sales-server calendar date (YYYY-MM-DD). Moves to the next day while the page stays open. */
export function useServerDate() {
  const [serverDate, setServerDate] = useState("");

  useEffect(() => {
    let cancelled = false;
    fetchServerDate()
      .then((date) => {
        if (!cancelled) setServerDate(date);
      })
      .catch(() => {});
    const timer = setInterval(() => {
      const today = currentServerDate();
      if (today) setServerDate(today);
    }, DATE_CHECK_INTERVAL_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, []);

  return serverDate;
}
