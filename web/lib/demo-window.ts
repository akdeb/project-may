export const gestures = ["Visit", "Water", "Cool room", "Warm room", "Send hello"] as const;
export type Gesture = typeof gestures[number];
export type Entry = { id: number; minute: number; kind: "visit" | "watered" | "cold" | "warm" | "chat" | "family_message"; text: string; reply?: string };
export type WindowDay = { events: Entry[]; moisture: number; temp: number; humidity: number };
export const startDay: WindowDay = {
  moisture: 24, temp: 21, humidity: 46,
  events: [
    { id: 3, minute: 556, kind: "family_message", text: "The new leaf has opened! Come see it when you visit." },
    { id: 2, minute: 555, kind: "chat", text: "Good morning, Sprout.", reply: "Morning, Gran! There’s a lovely patch of sun here." },
    { id: 1, minute: 553, kind: "visit", text: "Gran stopped by the windowsill." },
  ],
};
export function move(day: WindowDay, gesture: Gesture, note = ""): WindowDay {
  const next = { ...day, events: [...day.events] };
  const minute = day.events[0].minute + 1;
  function add(kind: Entry["kind"], text: string, reply?: string) {
    next.events.unshift({ id: next.events[0].id + 1, minute, kind, text, reply });
  }
  switch (gesture) {
    case "Visit": add("visit", "Gran came over to say hello."); break;
    case "Water":
      next.moisture = Math.min(100, next.moisture + 35);
      add("watered", `Gran watered Sprout. Soil moisture rose from ${day.moisture}% to ${next.moisture}%.`); break;
    case "Cool room": next.temp = 15; add("cold", "Sprout noticed a cool room at 15°C."); break;
    case "Warm room": next.temp = 21; add("warm", "The windowsill warmed up to 21°C."); break;
    case "Send hello":
      add("chat", "Sprout, pass a message to my family.", "Of course, Gran. I’ll leave it on the windowsill.");
      add("family_message", note.trim() || "Sending you a little hello from the windowsill."); break;
  }
  return next;
}
export function clock(minute: number) {
  return [Math.floor(minute / 60) % 24, minute % 60].map(n => String(n).padStart(2, "0")).join(":");
}
export function summary(day: WindowDay) {
  const count = (kind: Entry["kind"]) => day.events.filter(e => e.kind === kind).length;
  return `Gran visited me ${count("visit")} ${count("visit") === 1 ? "time" : "times"} and we had ${count("chat")} ${count("chat") === 1 ? "chat" : "chats"}. ${count("watered") ? "She gave me a drink." : "My soil feels a little dry."} It’s ${day.temp}°C on the windowsill.`;
}
