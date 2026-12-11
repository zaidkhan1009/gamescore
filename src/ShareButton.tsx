import { useState } from "react";
import type { Card } from "./cards";
import { cardImage, shareImage } from "./share";

/** `label` names the button; `worded` also writes "Share" beside the icon. Put it in a `.head`, which the toast floats over without moving anything. */
export default function ShareButton({ label, worded, card }: { label: string; worded?: boolean; card: () => Card }) {
  // `leaveIn` is set once the work is over: how long the toast stays before it fades.
  const [toast, setToast] = useState<{ id: number; text: string; leaveIn?: number } | null>(null);

  async function share() {
    const image = cardImage(card());
    const id = Date.now();
    // Long enough for the bar to pass once, even when the work is instant.
    const rest = () => Math.max(0, 1200 - (Date.now() - id));
    setToast({ id, text: "Sharing…" });
    const outcome = await shareImage(image.file);
    if (outcome === "cancelled") return setToast(null);
    if (outcome === "shared") return setToast({ id, text: "Sharing…", leaveIn: rest() });
    // A page cannot open a share menu the browser does not offer, so the picture is saved instead.
    const link = document.createElement("a");
    link.href = image.url;
    link.download = image.file.name;
    link.click();
    setToast({ id, text: "Saving picture…", leaveIn: rest() });
  }

  return (
    <>
      <button type="button" className={worded ? "icon worded" : "icon"} aria-label={label} title={label} onClick={() => void share()}>
        <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 15V3" />
          <path d="M7.5 7.5L12 3l4.5 4.5" />
          <path d="M8 11H6a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-2" />
        </svg>
        {worded && "Share"}
      </button>
      {toast && (
        <span
          key={toast.id}
          className={toast.leaveIn === undefined ? "toast" : "toast leaving"}
          style={{ animationDelay: `${toast.leaveIn ?? 0}ms` }}
          role="status"
          onAnimationEnd={(e) => e.animationName === "toast-out" && setToast(null)}
        >
          {toast.text}
          <span className="track" aria-hidden="true">
            <span />
          </span>
        </span>
      )}
    </>
  );
}
