// Device alerts triggered by the open demo. A Web Push sender can be added later.
self.addEventListener("notificationclick", event => {
  event.notification.close();
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const home = windows.find(client => new URL(client.url).pathname === "/");
    if (home) {
      await home.focus();
      home.postMessage({ type: "open-granny-alerts" });
    } else {
      await self.clients.openWindow("/?view=alerts");
    }
  })());
});
