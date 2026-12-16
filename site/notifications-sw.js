self.addEventListener("notificationclick", event => {
  event.notification.close();
  event.waitUntil((async () => {
    const scope = self.registration.scope;
    const tabs = await self.clients.matchAll({type: "window", includeUncontrolled: true});
    const board = tabs.find(tab => tab.url.startsWith(scope));
    return board ? board.focus() : self.clients.openWindow(scope);
  })());
});
