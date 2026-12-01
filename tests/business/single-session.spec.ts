// Import order is deliberate: signed-out guards, then one login and all owner journeys.
// maxFailures: 1 stops a failed run before Playwright can restart the worker/browser.
import './auth.spec';
import './navigation.spec';
import './mess.spec';
import './restaurant.spec';
import './inventory.spec';
import './room-service.spec';

import './meals-locations.spec';

import './public-site.spec';

import './team.spec';

import './finance-recovery.spec';

import './menu-reports.spec';

import './staff-access.spec';
import './hosted-lifecycle.spec';
