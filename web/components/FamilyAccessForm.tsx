"use client";

import { useId, useRef, useState, type FormEvent } from "react";

function readFamilyCode(value: string) {
  const input = value.trim();
  if (/^[a-f0-9]{32}$/i.test(input)) return input.toLowerCase();
  try {
    const url = new URL(input, window.location.origin);
    if (url.origin !== window.location.origin || url.username || url.password) return null;
    return /^\/f\/([a-f0-9]{32})\/?$/i.exec(url.pathname)?.[1].toLowerCase() ?? null;
  } catch {
    return null;
  }
}

export default function FamilyAccessForm({onOpened}: {onOpened: () => void}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const code = readFamilyCode(input.current?.value ?? "");
    if (!code) {
      setFeedback("Paste your GoGo Granny family link or your 32-character family code.");
      return;
    }
    setBusy(true);
    setFeedback("");
    try {
      const response = await fetch("/api/family-link", {
        method: "POST", credentials: "same-origin", cache: "no-store",
        headers: {"Content-Type": "application/json"}, body: JSON.stringify({code}),
      });
      if (response.status === 404) {
        setFeedback("That invitation didn’t open a postbox. Check your family link or ask for a new one.");
        return;
      }
      if (!response.ok) throw Error();
      form.reset();
      setFeedback("Postbox opened.");
      onOpened();
    } catch {
      setFeedback("Sprout couldn’t open the postbox just now. Please try again.");
    } finally {
      setBusy(false);
    }
  }
  return <div className="note-box">
    <form onSubmit={submit} method="post" action="/api/family-link">
      <label htmlFor={id}>Family link or code</label>
      <input ref={input} id={id} type="password" autoComplete="off" autoCapitalize="none"
        spellCheck={false} required maxLength={2048} aria-describedby={id+"-status"}
        placeholder="Paste your invitation" className="postbox-invitation" />
      <div><button className="gg-primary" type="submit" disabled={busy}>{busy ? "Opening…" : "Open postbox"}</button></div>
    </form>
    <p role="status" id={id+"-status"}>{feedback}</p>
  </div>;
}
