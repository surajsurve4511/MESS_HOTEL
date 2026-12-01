# Restaurant workspace

Orders and KDS use `useRestaurantFeed` with current actor/business/location/grant/credential binding and serial authenticated API polling. Context changes remount their retained local workspace state; failure hides unverifiable data/actions and presents Retry. Raw Supabase row subscriptions, sounds and browser notifications are disabled. Other retained restaurant screens have separate cache/action/financial acceptance work.

See [core authority and coordinated rollout](../../../../../docs/operations/RESTAURANT_CORE_AUTHORITY.md), [API feeds](../../../../../docs/api/restaurant-feeds.openapi.json) and [product scope](../../../../../docs/products/restaurant/README.md). The SQL proposal is locally tested but uninstalled. Node controller tests do not replace manual browser/mobile or hosted realtime acceptance.

Orders creation uses verified `/capabilities` through `useRestaurantCapabilities`. Lifecycle controls require current server action hints; missing evidence is read-only, KDS write buttons use an explicit boolean, and payment dialogs require a current paid action. APIs independently reauthorize submissions. See [mutation permission rollout](../../../../../docs/operations/RESTAURANT_ACTION_AUTHORITY.md).
