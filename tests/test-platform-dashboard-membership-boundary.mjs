import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const cloudSource = readFileSync(new URL('../supabase-client.js', import.meta.url), 'utf8');
const appSource = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
const integrationBaseline = 'cd858dfe3add827b29af7a45be7735f7e150347c';
const baselineCloudSource = execFileSync('git', ['show', `${integrationBaseline}:supabase-client.js`], { encoding: 'utf8' });
const user = { id: 'platform-user', email: 'platform@example.invalid' };

function membership(slug, role = 'manager', is_active = true) {
  return { id: `membership-${slug}`, restaurant_id: `restaurant-${slug}`, role, is_active, display_name: 'Platform operator', restaurants: { id: `restaurant-${slug}`, slug, name: slug, status: 'active' } };
}

function client(memberships, source = cloudSource) {
  const storage = new Map([['aveniq-owner-session', JSON.stringify({ access_token: 'test-token', expires_at: 9999999999, user })]]);
  const window = {
    TABLEORDER_SUPABASE: { url: 'http://127.0.0.1:54321', publishableKey: 'local-anon-key' },
    location: { pathname: '/dashboard/target/dashboard', search: '', hash: '', href: 'http://app.invalid/dashboard/target/dashboard' },
    localStorage: { getItem: key => storage.get(key) || null, setItem: (key, value) => storage.set(key, value), removeItem: key => storage.delete(key) },
    history: { replaceState() {} }
  };
  const fetch = async url => {
    if (url.includes('/auth/v1/user')) return new Response(JSON.stringify(user), { status: 200 });
    if (url.includes('/platform_admins?')) return new Response(JSON.stringify([{ user_id: user.id }]), { status: 200 });
    if (url.includes('/restaurants?') && url.includes('slug=eq.')) return new Response(JSON.stringify([{ id: 'restaurant-target', slug: 'target', name: 'Target', status: 'active' }]), { status: 200 });
    if (url.includes('/restaurants?')) return new Response(JSON.stringify([
      { id: 'restaurant-target', slug: 'target', name: 'Target', status: 'active' },
      { id: 'restaurant-other', slug: 'other', name: 'Other', status: 'active' }
    ]), { status: 200 });
    if (url.includes('/restaurant_staff?')) return new Response(JSON.stringify(memberships), { status: 200 });
    throw new Error(`Unexpected request ${url}`);
  };
  const context = vm.createContext({ window, fetch, URL, URLSearchParams, Date, Map, AbortController, AbortSignal, setTimeout, clearTimeout, TextEncoder, console });
  vm.runInContext(source, context);
  return window.TableOrderCloud;
}

const baselineProfile = await client([], baselineCloudSource).getPlatformDashboardProfile('target');
assert.equal(baselineProfile.role, 'platform_admin', 'exact integration baseline reproduces membership-free dashboard profile assignment');
await assert.rejects(client([]).getPlatformDashboardProfile('target'), error => error.code === 'PLATFORM_RESTAURANT_ACCESS_DENIED');
await assert.rejects(client([membership('other')]).getPlatformDashboardProfile('target'), error => error.code === 'PLATFORM_RESTAURANT_ACCESS_DENIED');
await assert.rejects(client([membership('target', 'owner', false)]).getPlatformDashboardProfile('target'), error => error.code === 'PLATFORM_RESTAURANT_ACCESS_DENIED');

const profile = await client([membership('target', 'cashier')]).getPlatformDashboardProfile('target');
assert.equal(profile.restaurantId, 'restaurant-target');
assert.equal(profile.role, 'cashier', 'workspace authority must come from the matching active database membership');
const portfolio = await client([membership('target', 'cashier')]).loadPlatformRestaurants();
assert.equal(portfolio.find(entry => entry.id === 'restaurant-target').canOpenWorkspace, true);
assert.equal(portfolio.find(entry => entry.id === 'restaurant-other').canOpenWorkspace, false);

const renderPlatformRestaurants = appSource.match(/^function renderPlatformRestaurants\(\) \{[\s\S]*?\n\}/m)?.[0];
assert.ok(renderPlatformRestaurants, 'platform portfolio renderer must remain available');
const portfolioList = { innerHTML: '' };
const uiContext = vm.createContext({
  document: { getElementById: id => id === 'platformRestaurantList' ? portfolioList : null },
  platformRestaurants: [
    { id: 'restaurant-target', slug: 'target', name: 'Target', status: 'active', canOpenWorkspace: true },
    { id: 'restaurant-other', slug: 'other', name: 'Other', status: 'active', canOpenWorkspace: false }
  ],
  escapeHtml: value => String(value), encodeURIComponent
});
vm.runInContext(`${renderPlatformRestaurants}\nrenderPlatformRestaurants();`, uiContext);
assert.equal((portfolioList.innerHTML.match(/>Open dashboard<\/a>/g) || []).length, 1);
assert.match(portfolioList.innerHTML, /No active staff membership\. Request access from a restaurant Owner\./);
console.log('Platform dashboard active-membership authorization: PASS');
