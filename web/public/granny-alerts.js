// Device alerts triggered by the open demo. A Web Push sender can be added later.
self.addEventListener("notificationclick", event => {
  event.notification.close();
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const demo = !!event.notification.data?.demo;
    const home = windows.find(client => {
      const url = new URL(client.url);
      return url.pathname === "/" && (url.searchParams.get("demo") === "1") === demo;
    });
    if (home) {
      await home.focus();
      home.postMessage({ type: "open-granny-alerts" });
    } else {
      await self.clients.openWindow(demo ? "/?demo=1&view=nudges" : "/?view=nudges");
    }
  })());
});
