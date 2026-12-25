// The app that was at this address before had a worker here that shows water
// reminders. A browser that still has it looks here for a newer one, and this one
// removes itself and the reminders.

addEventListener('install', () => skipWaiting());
addEventListener('activate', (event) => event.waitUntil((async () => {
  await registration.pushManager?.getSubscription().then((subscription) => subscription?.unsubscribe()).catch(() => {});
  await registration.unregister();
})()));
