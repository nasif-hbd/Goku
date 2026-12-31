// Shows the reminders to drink water, also while the site is closed. The site sends them, see src/reminders.js. This does
// nothing else: the pages of the site don't go through it.

const ICONS = { icon: '/icons/his-her-192.png', badge: '/icons/his-her-badge-96.png' };
const post = (path, body) => fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

addEventListener('install', () => skipWaiting());

addEventListener('push', (event) => {
  const { title, body, who, log } = event.data.json();
  event.waitUntil(registration.showNotification(title, {
    ...ICONS, body, tag: 'water', renotify: true, // the newest takes the place of the one before
    data: { who, id: crypto.randomUUID().replaceAll('-', '').slice(0, 20) },
    actions: log ? [{ action: 'drink', title: 'I drank a glass' }] : [],
  }));
});

/** Opens the page about water, in a window that has it already if there is one. */
async function open() {
  const windows = await clients.matchAll({ type: 'window', includeUncontrolled: true });
  const there = windows.find(({ url }) => new URL(url).pathname === '/water');
  return there ? there.focus() : clients.openWindow('/water');
}

/** Writes a glass down. It has a name of its own, so it counts once. */
async function drink({ who, id }) {
  const answer = await post('/api/water', { who, id, on: true }).catch(() => null);
  if (!answer?.ok) {
    return registration.showNotification('Not written down', { ...ICONS, tag: 'water', body: 'Tap here to open the site and add the glass there.', data: { who } });
  }
  for (const window of await clients.matchAll({ type: 'window', includeUncontrolled: true })) window.postMessage('drunk');
}

addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(event.action === 'drink' ? drink(event.notification.data) : open());
});

// The browser may give this device another address. The site has to hear of that, or reminders would stop.
addEventListener('pushsubscriptionchange', (event) => event.waitUntil((async () => {
  const { oldSubscription: before } = event;
  const now = event.newSubscription ?? (before && await registration.pushManager.subscribe(before.options));
  if (!now) return;
  const { endpoint, keys } = now.toJSON();
  await post('/api/reminders', { endpoint, ...keys, renewed: true });
  if (before) await post('/api/reminders/off', { endpoint: before.endpoint });
})()));
