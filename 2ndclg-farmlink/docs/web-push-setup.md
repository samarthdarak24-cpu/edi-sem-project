# I-02: Web Push / FCM setup template

**Status: TEMPLATE ONLY.** No VAPID keys, Firebase project, service account JSON
or FCM credentials are configured in this repository. Nothing in this document
has been wired into `backend/app/main.py` and no push message is currently sent
by the platform. The snippets below are a concrete implementation starting
point for a deployment that supplies its own credentials.

## Option A — Web Push with VAPID (no Firebase account needed)

### 1. Generate keys once, outside the app

```bash
npx web-push generate-vapid-keys
# prints PUBLIC_KEY and PRIVATE_KEY — store them in your secret manager
```

Add to `backend/.env` (**never commit real values**):

```dotenv
VAPID_PUBLIC_KEY=<base64url public key>
VAPID_PRIVATE_KEY=<private key>
VAPID_SUBJECT=mailto:ops@example.invalid
```

Add `pywebpush>=2.0` and `py-vapid>=1.9` to `backend/requirements.txt` when
implementing this. The current backend requirements do not include them.

### 2. Backend subscription + send template (new module, not registered today)

```python
# backend/app/modules/push.py  (illustrative template)
from pywebpush import webpush, WebPushException
from pydantic import BaseModel

class Subscription(BaseModel):
    endpoint: str
    keys: dict  # p256dh, auth

# POST /api/notifications/push/subscribe -> persist Subscription per user_id
# POST /api/notifications/push/test     -> admin-only test event

def send_push(subscription: dict, payload: dict) -> bool:
    try:
        webpush(
            subscription_info=subscription,
            data=json.dumps(payload),
            vapid_private_key=settings.vapid_private_key,
            vapid_claims={"sub": settings.vapid_subject},
        )
        return True
    except WebPushException:
        return False  # log + fall back to the in-app Notification table (I-03 SMS is test-only)
```

Event payload shape for order/quote/price alerts:
`{"title": "Order placed", "body": "Order abc-123 placed", "url": "/orders/abc-123"}`.

### 3. Service worker (`public/sw.js`, template)

```js
self.addEventListener("push", (event) => {
  const data = event.data ? event.data.json() : {};
  event.waitUntil(
    self.registration.showNotification(data.title || "KisanNexus", {
      body: data.body || "",
      icon: "/icon-192.png",
      data: { url: data.url || "/" },
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(clients.openWindow(event.notification.data.url || "/"));
});
```

### 4. Browser subscription (template)

```js
const registration = await navigator.serviceWorker.register("/sw.js");
const subscription = await registration.pushManager.subscribe({
  userVisibleOnly: true,
  applicationServerKey: VAPID_PUBLIC_KEY_FROM_BACKEND, // base64url, fetched at runtime
});
await fetch("/api/notifications/push/subscribe", {
  method: "POST",
  headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
  body: JSON.stringify(subscription),
});
```

### 5. Verification checklist once implemented

- [ ] Keys loaded from secrets, not source control.
- [ ] Permission requested only after an explicit user action.
- [ ] Unsubscribe endpoint removes the stored subscription.
- [ ] Failed push falls back to the existing `/api/notifications` in-app record.
- [ ] Test event visible on a real device; no production credentials in this repo.

## Option B — Firebase Cloud Messaging (alternative)

Requires a Firebase project and a service account JSON supplied by the
operator. Add `firebase-admin>=6` to backend requirements, initialise with
`credentials.Certificate(path)` from a secret mount, then send via
`messaging.send()` using each user's FCM registration token. **No service
account JSON exists in this repository**, so this option is not runnable here.

## Privacy notes

- Store only the push `endpoint` + `p256dh`/`auth` keys, keyed by user id; do not
  put phone numbers or order contents in subscription records.
- Honour `Consent` withdrawals: deleting a user/consent must delete push
  subscriptions as it does in-app notifications.
