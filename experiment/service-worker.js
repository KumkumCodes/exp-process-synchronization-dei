// Custom service-worker additions for the Process Synchronization lab.
self.skipWaiting();
workbox.core.clientsClaim();

workbox.routing.registerRoute(
    ({request}) => request.destination === 'document' || request.destination === 'script' || request.destination === 'style',
    new workbox.strategies.NetworkFirst({
        cacheName: 'sync-lab-dynamic-cache',
    })
);
