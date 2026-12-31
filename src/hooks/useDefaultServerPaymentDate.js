import { useEffect, useRef } from "react";
import { useServerDate } from "@/hooks/useServerDate";

/** Default payment_date to the sales server date. Follows the date to the next day unless the user changed it. */
export function useDefaultServerPaymentDate(setForm) {
  const serverDate = useServerDate();
  const lastDefaultRef = useRef("");

  useEffect(() => {
    if (!serverDate) return;
    const previousDefault = lastDefaultRef.current;
    lastDefaultRef.current = serverDate;
    setForm((current) => (
      current.payment_date && current.payment_date !== previousDefault
        ? current
        : { ...current, payment_date: serverDate }
    ));
  }, [serverDate, setForm]);

  return serverDate;
}
