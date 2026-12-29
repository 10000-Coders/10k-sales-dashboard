"use client";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  paymentFollowUpMaxDateTime,
  paymentFollowUpMinDateTime,
} from "@/lib/paymentValidation";

export function PaymentFollowUpField({
  id,
  label = "Next payment follow-up at",
  requiredMark,
  paymentDate,
  min,
  max,
  value,
  onChange,
  error,
  className,
  labelClassName,
}) {
  return (
    <div className={className}>
      <Label htmlFor={id} className={labelClassName}>
        {label} {requiredMark}
      </Label>
      <Input
        type="datetime-local"
        id={id}
        required
        min={min ?? paymentFollowUpMinDateTime(paymentDate)}
        max={max ?? paymentFollowUpMaxDateTime(paymentDate)}
        value={value}
        onChange={onChange}
      />
      {error ? <p className="mt-1 text-sm text-destructive">{error}</p> : null}
    </div>
  );
}
