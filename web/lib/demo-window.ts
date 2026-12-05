export const gestures = ["Kitchen motion", "Walk up", "Water plant", "Cool room", "Warm room", "Drink reminder", "Daily chat", "Send hello"] as const;
export type Gesture = typeof gestures[number] | "Start morning" | "Check morning";
export type Entry = { id: number; minute: number; kind: "presence" | "visit" | "watered" | "cold" | "warm" | "chat" | "family_message" | "quiet" | "morning" | "reminder" | "check"; text: string; reply?: string };
export type WindowDay = { events: Entry[]; moisture: number; temp: number; humidity: number };
export const startDay: WindowDay = {
  moisture: 24, temp: 20, humidity: 46,
  events: [
    { id: 3, minute: 486, kind: "family_message", text: "I’m feeling good this morning. The new leaf is opening!" },
    { id: 2, minute: 485, kind: "visit", text: "Someone approached the pot. Sprout greeted Lydia." },
    { id: 1, minute: 480, kind: "presence", text: "The kitchen motion sensor picked up movement." },
  ],
};
export function todaysEvents(day: WindowDay) {
  const date = Math.floor(day.events[0].minute / 1440);
  return day.events.filter(e => Math.floor(e.minute / 1440) === date);
}
export function move(day: WindowDay, gesture: Gesture, note = "", cutoff = 600): WindowDay {
  const next = { ...day, events: [...day.events] };
  const last = day.events[0];
  const midnight = last.minute - last.minute % 1440;
  let minute = last.minute + 1;
  function add(kind: Entry["kind"], text: string, reply?: string) {
    next.events.unshift({ id: next.events[0].id + 1, minute, kind, text, reply });
  }
  switch (gesture) {
    case "Kitchen motion": add("presence", "Movement recorded in the kitchen."); break;
    case "Walk up": add("visit", "Someone approached within 55 cm of the pot.", "Morning, Lydia! Did you sleep okay?"); break;
    case "Water plant":
      next.moisture = Math.min(100, next.moisture + 35);
      add("watered", `Watering check-in: soil moisture is now ${next.moisture}%.`, "Ahh, much better! Thank you for the drink."); break;
    case "Cool room": next.temp = 14; next.humidity = 58; add("cold", "The room sensor recorded 14°C and 58% humidity.", "It’s chilly in here. Would you like a reminder about the heating?"); break;
    case "Warm room": next.temp = 20; next.humidity = 46; add("warm", "The room sensor recorded 20°C and 46% humidity.", "It feels warmer on the windowsill now."); break;
    case "Drink reminder": add("reminder", "Sprout offered Lydia a drink reminder.", "I’ve had my plant check-in. Would you like a glass of water?"); break;
    case "Daily chat":
      add("chat", note.trim() || "I’ve been enjoying the new leaves.", "I’m glad we could chat, Lydia. Shall we send your family a hello?"); break;
    case "Send hello":
      add("chat", "Sprout, pass a message to my family.", "Of course, Lydia.");
      add("family_message", note.trim() || "I’m feeling good today. Sending you a little hello.", "I’ve sent your message to the family."); break;
    case "Start morning":
      minute = midnight + 1440 + 360;
      add("morning", "A new sample morning started. The kitchen sensor is online."); break;
    case "Check morning": {
      minute = Math.max(last.minute, midnight + cutoff);
      const today = todaysEvents(day);
      const seen = today.some(e => ["presence","visit"].includes(e.kind) && e.minute <= minute);
      if (today.some(e => e.kind === "quiet") && !seen) return day;
      if (seen) add("check", "Presence already recorded this morning. No family alert needed.");
      else add("quiet", `No movement recorded in the kitchen by ${clock(minute)}. You might like to check in with Lydia.`);
      break;
    }
  }
  return next;
}
export function clock(minute: number) {
  return [Math.floor(minute / 60) % 24, minute % 60].map(n => String(n).padStart(2, "0")).join(":");
}
export function summary(day: WindowDay) {
  const events = todaysEvents(day);
  const motion = [...events].reverse().find(e => e.kind === "presence" || e.kind === "visit");
  const watered = events.find(e => e.kind === "watered");
  const chats = events.filter(e => e.kind === "chat").length;
  const message = events.find(e => e.kind === "family_message");
  return [
    motion ? `I first noticed someone in the kitchen at ${clock(motion.minute)}.` : "I haven’t picked up kitchen movement this morning.",
    watered ? `My soil got a drink at ${clock(watered.minute)}.` : "",
    chats ? `We had ${chats} ${chats === 1 ? "chat" : "chats"}.` : "",
    `It’s ${day.temp}°C by the window.`,
    message ? `Lydia asked me to share: “${message.text}”` : "",
  ].filter(Boolean).join(" ");
}
