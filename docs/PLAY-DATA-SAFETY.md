# Google Play — Data safety answers for Sanad Order

Play Console → **Policy and programs → App content → Data safety** (Manage). Keep these in line with
`src/content/legal.json` (privacy policy, published at https://samankhasan.github.io/Sanad-Order/privacy.html).
Last checked: 2026-12-01 (drivers' live location added).

## Data collection and security
| Question | Answer |
|---|---|
| Does your app collect or share any of the required user data types? | **Yes** |
| Is all of the user data collected by your app encrypted in transit? | **Yes** (HTTPS only) |
| Do you provide a way for users to request that their data is deleted? | **Yes** — in the app: Account → Personal information → Delete account. Web link: the privacy policy URL above |

## Data types (all: **Collected = Yes, Shared = No**, processed ephemerally = No)
"Shared" means transfers to a third party. Service providers (Supabase, Firebase) and showing a driver's
location to the customer of that order inside the app are not "sharing" under Google's definition.

| Category → type | Required? | Purposes |
|---|---|---|
| Location → **Precise location** | Required (drivers on a delivery); optional for customers (only when they tap "Use my current location") | App functionality |
| Personal info → **Name** | Required | App functionality, Account management |
| Personal info → **Email address** | Optional (phone sign-in works without it) | App functionality, Account management |
| Personal info → **User IDs** (username) | Optional | App functionality, Account management |
| Personal info → **Address** | Required | App functionality |
| Personal info → **Phone number** | Required | App functionality, Account management |
| Financial info → **Purchase history** (orders, amounts, payment status) | Required | App functionality |
| Photos and videos → **Photos** (profile picture) | Optional | App functionality |
| Messages → **Other in-app messages** (support chat) | Optional | Customer support |
| App activity → **Other user-generated content** (ratings, comments) | Optional | App functionality |
| App activity → **App interactions** (visit statistics) | Required | Analytics |
| App info and performance → **Crash logs / Diagnostics** | Required | Analytics, App functionality |
| Device or other IDs → **Device or other IDs** (anonymous device ID, notification token) | Required | App functionality, Analytics, Fraud prevention, security, and compliance |

Not collected: contacts, calendar, SMS, call logs, files, health, web browsing, audio, financial account /
card numbers (payment providers handle those), approximate location.

## Location permission
- `ACCESS_FINE_LOCATION` / `ACCESS_COARSE_LOCATION`: customers ("Use my current location") and drivers.
- Drivers in the Android app: during an accepted delivery, a **foreground service of type `location`**
  (plugin `@capacitor-community/background-geolocation`, visible notification) keeps sharing the position while
  the app is in the background. It is started from the open app, so there is **no `ACCESS_BACKGROUND_LOCATION`**
  and the Play "background location" answer stays **No**.
- Play Console → App content → **Foreground service permissions**: declare `FOREGROUND_SERVICE_LOCATION` —
  use case "Location sharing / Delivery tracking", with the demo video
  https://samankhasan.github.io/Sanad-Order/videos/location-demo-en.mp4
