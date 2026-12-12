// Mochi's service worker: shows push reminders and opens Mochi when one is
// tapped. It caches nothing, so private data never sits in a cache.
self.addEventListener("install", () => { self.skipWaiting(); });
self.addEventListener("activate", (event) => { event.waitUntil(self.clients.claim()); });

self.addEventListener("push", (event) => {
  let message = { title: "Mochi", body: "", tag: "mochi", url: "/" };
  try { message = { ...message, ...event.data.json() }; } catch { /* A push without details still shows a gentle nudge. */ }
  event.waitUntil(self.registration.showNotification(message.title, {
    body: message.body, tag: message.tag, icon: "/icons/icon-192.png", badge: "/icons/badge-96.png", data: { url: message.url },
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = new URL(event.notification.data?.url ?? "/", self.location.origin).href;
  event.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((windows) => {
    const open = windows.find((client) => client.url.startsWith(self.location.origin));
    return open ? open.focus() : self.clients.openWindow(target);
  }));
});
