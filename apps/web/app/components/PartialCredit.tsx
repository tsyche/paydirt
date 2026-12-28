import { useState } from "react";
import { assignmentPartialPay, type Assignment, type Chore } from "@paydirt/shared";

/**
 * The percent panel overlays the approval row (absolute, see .partial-credit-panel
 * in globals.css) so opening it never moves the Approve/Reject buttons.
 */
export function PartialCredit({ assignment, chore, currency, maxPercent = 99, onApprove }: {
  assignment?: Assignment; chore: Chore; currency: string; maxPercent?: number; onApprove: (percent: number, photos?: FormData) => void;
}) {
  const [percent, setPercent] = useState(50);
  const [photo, setPhoto] = useState<File>();
  const pay = assignmentPartialPay(assignment, chore, percent);
  const minutes = pay.minutes + pay.bonusMinutes;
  const amount = `${pay.bucks} ${currency} + ${minutes} min${pay.bonusMinutes ? ` (${pay.bonusMinutes} bonus)` : ""}`;
  return <details className="partial-credit">
    <summary><span aria-hidden="true" className="percent-icon">%</span> Partial credit</summary>
    <div className="partial-credit-panel">
      <div className="inline" style={{ gap: 6 }}>
        {[25, 50, 75].filter((n) => n <= maxPercent).map((n) => (
          <button key={n} className={percent === n ? "tonal sm" : "sm"} onClick={() => setPercent(n)}>{n}%</button>
        ))}
        <input
          aria-label="Credit percent"
          type="number"
          min={1}
          max={maxPercent}
          value={percent}
          onChange={(e) => setPercent(Number(e.target.value))}
          style={{ width: 64 }}
        />
      </div>
      <p>{amount}. Closes the chore; no remainder owed.</p>
      <label>Reference photo <input type="file" accept="image/jpeg,image/png,image/webp" capture="environment"
        onChange={(event) => setPhoto(event.target.files?.[0])} /></label>
      <button
        className="primary sm"
        disabled={!Number.isInteger(percent) || percent < 1 || percent > maxPercent || (pay.bucks <= 0 && minutes <= 0)}
        onClick={() => {
          if (window.confirm(`Approve ${percent}%: ${amount}? This closes the chore. Time grants cannot be undone.`)) {
            const photos = photo ? new FormData() : undefined;
            if (photo) photos?.append("photos", photo);
            onApprove(percent, photos);
          }
        }}
      >Approve {percent}%</button>
    </div>
  </details>;
}
