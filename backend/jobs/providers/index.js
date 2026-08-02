/**
 * Provider registry.
 *
 * COMPLIANCE NOTES
 * ----------------
 * LinkedIn Jobs / Naukri / Indeed authenticated pages:
 *   - Explicitly prohibit unauthorized scraping in ToS.
 *   - Require login walls / anti-bot protections.
 *   - We do NOT scrape these.
 *
 * Compliant alternatives used instead:
 *   - Adzuna (official API) → Indeed-like inventory where licensed (set ADZUNA_* for India)
 *   - Arbeitnow (public API)
 *   - RemoteOK / Remotive / WeWorkRemotely (public APIs/RSS)
 *   - Greenhouse / Lever board APIs (official public ATS endpoints)
 *   - Y Combinator public job search JSON
 *   - Hasjob public India board listings
 *
 * Wellfound / Internshala / Unstop / Cutshort / Foundit:
 *   - No stable public API without partnership keys — omitted unless keys provided.
 */

import { RemoteOkProvider } from './remoteok.provider.js';
import { RemotiveProvider } from './remotive.provider.js';
import { WeWorkRemotelyProvider } from './weworkremotely.provider.js';
import { GreenhouseProvider } from './greenhouse.provider.js';
import { LeverProvider } from './lever.provider.js';
import { ArbeitnowProvider } from './arbeitnow.provider.js';
import { AdzunaProvider } from './adzuna.provider.js';
import { YCombinatorProvider } from './ycombinator.provider.js';
import { HasjobProvider } from './hasjob.provider.js';

const providers = [
  new AdzunaProvider(),
  new GreenhouseProvider(),
  new LeverProvider(),
  new YCombinatorProvider(),
  new HasjobProvider(),
  new RemotiveProvider(),
  new RemoteOkProvider(),
  new WeWorkRemotelyProvider(),
  new ArbeitnowProvider(),
];

export function getActiveProviders() {
  return providers.filter((p) => p.enabled !== false);
}

export function getProvider(slug) {
  return providers.find((p) => p.slug === slug) || null;
}

export { providers };
