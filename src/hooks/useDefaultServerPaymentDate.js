import { useEffect } from "react";
import { useServerDate } from "@/hooks/useServerDate";

/** Fill an empty payment_date from the sales server calendar date. */
export function useDefaultServerPaymentDate(setForm) {
  const serverDate = useServerDate();

  useEffect(() => {
    if (!serverDate) return;
    setForm((current) => (
      current.payment_date ? current : { ...current, payment_date: serverDate }
    ));
  }, [serverDate, setForm]);

  return serverDate;
}
