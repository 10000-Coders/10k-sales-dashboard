"use client";

import { useEffect, useState } from "react";
import { Loader2, X } from "lucide-react";
import { toast } from "react-toastify";
import axios from "@/axios";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";

const SKIP_REASON_LABELS = {
  already_assigned: "Already assigned",
  duplicate_mobile_in_selection: "Same mobile selected twice",
  invalid_mobile: "Mobile number is missing or invalid",
};

/**
 * Assign unassigned website enquiries to a sales person; each becomes a lead.
 * Assignment is one-time: enquiries already in Leads are skipped, not reassigned.
 */
export default function AssignWebsiteLeadsDialog({ students, onClose, onAssigned }) {
  const [persons, setPersons] = useState([]);
  const [personsLoading, setPersonsLoading] = useState(true);
  const [toPersonId, setToPersonId] = useState("");
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);

  useEffect(() => {
    let cancelled = false;
    axios
      .get("/persons/dropdown/")
      .then(({ data }) => {
        if (!cancelled) setPersons(Array.isArray(data) ? data : data?.results || []);
      })
      .catch(() => {
        if (!cancelled) setError("Failed to load sales persons.");
      })
      .finally(() => {
        if (!cancelled) setPersonsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!toPersonId) {
      setError("Select a sales person.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const { data } = await axios.post("/website-leads/assign/", {
        interested_student_ids: students.map((s) => s.id),
        to_sales_person: Number(toPersonId),
        reason: reason.trim(),
      });
      const payload = data?.data || {};
      setResult(payload);
      const created = payload.created_count || 0;
      if (created > 0) toast.success(`${created} lead${created === 1 ? "" : "s"} assigned to ${payload.to_sales_person_name}.`);
      onAssigned?.();
    } catch (err) {
      const body = err.response?.data;
      setError(
        body?.detail ||
          body?.to_sales_person?.[0] ||
          body?.interested_student_ids?.[0] ||
          body?.message ||
          "Failed to assign leads."
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="assign-website-leads-title"
    >
      <div className="relative w-full max-w-lg rounded-xl border bg-background p-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between">
          <h2 id="assign-website-leads-title" className="text-lg font-semibold">
            Assign {students.length} website lead{students.length === 1 ? "" : "s"}
          </h2>
          <Button variant="ghost" size="icon" className="rounded-full" onClick={onClose} aria-label="Close">
            <X className="h-5 w-5" />
          </Button>
        </div>

        {result ? (
          <div className="space-y-3 text-sm">
            <div className="grid grid-cols-2 gap-2 text-center">
              <div className="rounded-lg bg-green-50 p-3">
                <div className="text-xl font-bold text-green-700">{result.created_count}</div>
                <div className="text-xs text-gray-600">Assigned</div>
              </div>
              <div className="rounded-lg bg-amber-50 p-3">
                <div className="text-xl font-bold text-amber-700">{result.skipped_count}</div>
                <div className="text-xs text-gray-600">Skipped</div>
              </div>
            </div>
            {result.skipped?.length > 0 && (
              <ul className="max-h-60 space-y-1 overflow-y-auto rounded-lg border p-2">
                {result.skipped.map((item) => (
                  <li key={`${item.id}-${item.reason}`} className="text-gray-700">
                    <span className="font-medium">{item.name}</span>: {SKIP_REASON_LABELS[item.reason] || item.reason}
                    {item.current_owner ? ` to ${item.current_owner}` : ""}
                  </li>
                ))}
              </ul>
            )}
            {result.invalid_ids?.length > 0 && (
              <p className="text-xs text-gray-500">{result.invalid_ids.length} record(s) no longer exist.</p>
            )}
            <div className="flex justify-end pt-2">
              <Button type="button" onClick={onClose}>
                Done
              </Button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-3">
            <p className="rounded-md bg-amber-50 p-2 text-xs text-amber-800">
              Assignment is final. These leads cannot be reassigned from this page.
            </p>
            {error && <p className="text-sm text-destructive">{error}</p>}
            <div>
              <Label htmlFor="assign-to-person">Assign to *</Label>
              <select
                id="assign-to-person"
                className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                value={toPersonId}
                onChange={(e) => setToPersonId(e.target.value)}
                disabled={personsLoading}
                required
              >
                <option value="">{personsLoading ? "Loading..." : "Select sales person"}</option>
                {persons.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <Label htmlFor="assign-reason">Reason</Label>
              <textarea
                id="assign-reason"
                className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                rows={3}
                maxLength={500}
                placeholder="Optional, e.g. Fresh website enquiry"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </div>
            <div className="flex gap-2 pt-2">
              <Button type="submit" disabled={saving || personsLoading}>
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : "Assign"}
              </Button>
              <Button type="button" variant="outline" onClick={onClose}>
                Cancel
              </Button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
