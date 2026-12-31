import { useEffect, useState } from "react";
import { fetchServerDate } from "@/lib/paymentValidation";

/** Sales-server calendar date (YYYY-MM-DD). */
export function useServerDate() {
  const [serverDate, setServerDate] = useState("");

  useEffect(() => {
    let cancelled = false;
    fetchServerDate()
      .then((date) => {
        if (!cancelled) setServerDate(date);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  return serverDate;
}
