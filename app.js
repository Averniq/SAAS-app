const APP_ROUTE = window.TableOrderCloud?.routeContext?.() || { area: "app", restaurantSlug: "", tableRef: "" };
const STORAGE_KEY = `aveniq-restaurant-state:${APP_ROUTE.restaurantSlug || "onboarding"}`;
const PUBLIC_ORDER_DRAFT_STORAGE_PREFIX = "aveniq-public-order:";
const SOUND_STORAGE_KEY = "tableorder-kitchen-sound";
const STYLE_VERSION = "sake-street-brand-assets-v1";
const MENU_VERSION = "aveniq-sample-menu-v1";
function isUnscopedAccountEntry(route = APP_ROUTE) { return ["app", "login"].includes(route.area); }
function isAuthenticatedDashboardRoute() { return ["dashboard", "kitchen", "frontdesk", "reports", "setup"].includes(APP_ROUTE.area); }

const DEFAULT_LOGO_SVG = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 900 520">
  <rect width="900" height="520" fill="transparent"/>
  <path d="M206 305c67-128 221-191 360-150 108 32 174 105 178 184 4 89-83 153-211 160-137 8-281-48-344-134-21-29-15-42 17-60z" fill="#d6d2ca"/>
  <path d="M128 286c118 11 215 34 329 70 94 30 184 55 313 55" fill="none" stroke="#d6d2ca" stroke-width="76" stroke-linecap="round" opacity=".92"/>
  <circle cx="458" cy="266" r="94" fill="#b21f24" opacity=".22"/>
  <circle cx="458" cy="266" r="74" fill="#b21f24" opacity=".18"/>
  <text x="450" y="283" text-anchor="middle" font-size="98" font-family="Georgia, 'Times New Roman', serif" font-weight="800" fill="#fffaf0">鮨</text>
  <text x="450" y="357" text-anchor="middle" font-size="76" font-family="Arial Black, Arial, sans-serif" font-weight="900" letter-spacing="2" fill="#ffffff">SAKE</text>
  <text x="450" y="412" text-anchor="middle" font-size="38" font-family="Arial, sans-serif" font-weight="800" letter-spacing="9" fill="#ffffff">STREET</text>
  <path d="M286 116c82-36 201-44 294-18" fill="none" stroke="#151312" stroke-width="14" stroke-linecap="round" opacity=".8"/>
  <path d="M624 128c44 18 83 45 111 77" fill="none" stroke="#151312" stroke-width="14" stroke-linecap="round" opacity=".8"/>
</svg>`;

const SAKE_STREET_LOGO_MARK = "/assets/brand/sake-street-logo-mark.webp";
const SAKE_STREET_LOGO_ROUND = "/assets/brand/sake-street-logo-round.webp";
const SAKE_STREET_LOGO_FULL = "/assets/brand/sake-street-logo-full.webp";
const DEFAULT_LOGO_DATA = "";
const DEFAULT_LOGO_WATERMARK = "";

const themePresets = {
  japaneseIzakaya: {
    label: "Japanese Izakaya",
    accent: "#b21f24",
    accentDark: "#731216",
    mint: "#516f4b",
    blue: "#243f5a",
    paper: "#f7f1e6",
    panel: "#fffdf8",
    line: "#d8cab6",
    muted: "#766b5d",
    ink: "#211b18",
    headerBg: "#151312",
    headerInk: "#fff8eb"
  },
  classic: {
    label: "Classic",
    accent: "#c7472c",
    accentDark: "#9f301d",
    mint: "#2d8069",
    blue: "#315f92",
    paper: "#fbfcfb",
    panel: "#ffffff",
    line: "#dde4e8",
    muted: "#66727a",
    headerBg: "#ffffff",
    headerInk: "#1d2428",
    ink: "#1d2428"
  },
  asian: {
    label: "Modern Asian",
    accent: "#b42318",
    accentDark: "#7f1d1d",
    mint: "#26735d",
    blue: "#37546d",
    paper: "#fffaf2",
    panel: "#fffdf8",
    line: "#e0d3c4",
    muted: "#75685d",
    headerBg: "#241d1a",
    headerInk: "#fffaf2",
    ink: "#241d1a"
  },
  cafe: {
    label: "Cafe",
    accent: "#7b4b2a",
    accentDark: "#57341d",
    mint: "#3f7568",
    blue: "#446170",
    paper: "#f8f5ef",
    panel: "#ffffff",
    line: "#ded4c7",
    muted: "#6d6258",
    headerBg: "#25221e",
    headerInk: "#f8f5ef",
    ink: "#25221e"
  },
  fresh: {
    label: "Fresh Casual",
    accent: "#1f8a70",
    accentDark: "#176653",
    mint: "#3f7f3a",
    blue: "#2f638f",
    paper: "#f7fbf8",
    panel: "#ffffff",
    line: "#dce7df",
    muted: "#63736b",
    headerBg: "#1f2926",
    headerInk: "#f7fbf8",
    ink: "#1f2926"
  },
  bistro: {
    label: "Bistro",
    accent: "#8b3f5f",
    accentDark: "#672b45",
    mint: "#34776d",
    blue: "#334f7c",
    paper: "#fbf9fb",
    panel: "#ffffff",
    line: "#e2dce2",
    muted: "#706774",
    headerBg: "#242229",
    headerInk: "#fbf9fb",
    ink: "#242229"
  }
};

const defaultRestaurant = {
  name: "Aveniq Demo Restaurant",
  subtitle: "QR table ordering",
  address: "",
  phone: "",
  taxId: "",
  taxRate: 10,
  isOpen: true,
  logoData: DEFAULT_LOGO_DATA,
  logoMarkData: "",
  logoRoundData: "",
  logoFullData: "",
  faviconData: "",
  headerBackgroundColor: "",
  logoWatermarkData: DEFAULT_LOGO_WATERMARK,
  themePreset: "classic",
  primaryColor: "#c7472c",
  menuLayout: "grid",
  showPhotos: true,
  styleVersion: STYLE_VERSION
};

const defaultTables = [
  { id: "t1", name: "Table 1", token: "tk_1H8KQ" },
  { id: "t2", name: "Table 2", token: "tk_2V7MA" },
  { id: "t6", name: "Table 6", token: "tk_6P4NZ" },
  { id: "t8", name: "Patio 8", token: "tk_8W2CY" }
];

const optionTemplates = {
  none: { label: "No options", groups: [] },
  spiceAddons: {
    label: "Spice + add-ons",
    groups: [
      {
        id: "spice",
        name: "Spice level",
        choices: [
          { id: "mild", name: "Mild", price: 0 },
          { id: "medium", name: "Medium", price: 0 },
          { id: "hot", name: "Hot", price: 0 }
        ]
      },
      {
        id: "addon",
        name: "Add-on",
        choices: [
          { id: "none", name: "No add-on", price: 0 },
          { id: "rice", name: "Add steamed rice", price: 3 },
          { id: "egg", name: "Add fried egg", price: 2.5 }
        ]
      }
    ]
  },
  size: {
    label: "Size",
    groups: [
      {
        id: "size",
        name: "Size",
        choices: [
          { id: "regular", name: "Regular", price: 0 },
          { id: "large", name: "Large", price: 3.5 }
        ]
      }
    ]
  },
  drink: {
    label: "Drink ice + sugar",
    groups: [
      {
        id: "ice",
        name: "Ice",
        choices: [
          { id: "regular", name: "Regular ice", price: 0 },
          { id: "less", name: "Less ice", price: 0 },
          { id: "none", name: "No ice", price: 0 }
        ]
      },
      {
        id: "sugar",
        name: "Sugar",
        choices: [
          { id: "full", name: "100%", price: 0 },
          { id: "half", name: "50%", price: 0 },
          { id: "zero", name: "0%", price: 0 }
        ]
      }
    ]
  }
};

function optionConfigForTemplate(templateId) {
  const groups = optionTemplates[templateId || "none"]?.groups || [];
  return groups.map((group) => ({
    id: group.id,
    name: group.name,
    choices: group.choices.map((choice) => ({ ...choice }))
  }));
}

function defaultMenuItem(id, category, name, price, description = "", tags = [], photoIndex = 1) {
  return {
    id: `item_${id}`,
    category,
    name,
    price,
    tags,
    description: description || "Menu item.",
    photo: `photo-${photoIndex}`,
    optionTemplate: "none",
    soldOut: false
  };
}

const defaultMenuItems = [
  defaultMenuItem("miso_soup", "Soups", "Miso soup", 4, "", [], 4),
  defaultMenuItem("kimchi", "Salads", "Kimchi", 7, "", ["Vegetarian"], 3),
  defaultMenuItem("seaweed_salad", "Salads", "Seaweed salad", 8, "", ["Vegetarian"], 3),
  defaultMenuItem("wakame_salad", "Salads", "Wakame salad", 8, "Shiso dressing.", ["Vegetarian"], 3),
  defaultMenuItem("tofu_avocado_salad", "Salads", "Tofu & avocado salad", 14, "Sesame dressing.", ["Vegetarian"], 3),
  defaultMenuItem("salmon_salad", "Salads", "Salmon salad", 19, "With avocado and cucumber.", [], 1),
  defaultMenuItem("kingfish_carpaccio", "Cold Plates", "Kingfish carpaccio", 21, "", [], 1),
  defaultMenuItem("salmon_carpaccio", "Cold Plates", "Salmon carpaccio", 19, "", [], 1),
  defaultMenuItem("scallop_carpaccio", "Cold Plates", "Scallop carpaccio", 24, "", [], 1),
  defaultMenuItem("tuna_tataki", "Cold Plates", "Tuna tataki", 24, "Spicy, shiso, ponzu dressing.", [], 1),
  defaultMenuItem("edamame_salty", "Hot Plates", "Edamame - salty", 6, "", ["Vegetarian"], 3),
  defaultMenuItem("edamame_spicy", "Hot Plates", "Edamame - spicy or garlic & cheese", 8, "", ["Vegetarian"], 3),
  defaultMenuItem("agedashi_tofu", "Hot Plates", "Agedashi tofu (8p)", 13, "", ["Vegetarian"], 3),
  defaultMenuItem("sweet_potato_tempura", "Hot Plates", "Sweet potato tempura fries", 13, "", ["Vegetarian"], 3),
  defaultMenuItem("karaage_chicken", "Hot Plates", "Karaage chicken", 22, "Marinated, crispy fried.", [], 2),
  defaultMenuItem("katsu_chicken", "Hot Plates", "Katsu chicken", 22, "Panko, crispy fried.", [], 2),
  defaultMenuItem("spicy_soft_shell_crab_hot", "Hot Plates", "Spicy soft shell crab", 24, "", ["Spicy"], 2),
  defaultMenuItem("pork_gyoza", "Hot Plates", "Pork gyoza (6p)", 17, "", [], 2),
  defaultMenuItem("popcorn_prawn", "Hot Plates", "Popcorn prawn (5p)", 22, "", [], 2),
  defaultMenuItem("miso_eggplant", "Hot Plates", "Miso eggplant", 17, "", ["Vegetarian"], 3),
  defaultMenuItem("salmon_rice_bowl", "Hot Plates", "Salmon rice bowl", 21, "Aburi + $1.", [], 1),
  defaultMenuItem("dynamite_scallops", "Hot Plates", "Dynamite scallops (5p)", 29, "", [], 2),
  defaultMenuItem("tempura_white_fish", "Hot Plates", "Tempura white fish (6p)", 28, "", [], 2),
  defaultMenuItem("tempura_veggies", "Hot Plates", "Tempura veggies", 22, "5 types, chef's choice.", ["Vegetarian"], 3),
  defaultMenuItem("seared_salmon_belly", "Sashimi", "Seared salmon belly 6p", 20, "", [], 1),
  defaultMenuItem("seared_kingfish", "Sashimi", "Seared King fish 6p", 21, "", [], 1),
  defaultMenuItem("kingfish_sashimi", "Sashimi", "Kingfish sashimi 7p", 23, "", [], 1),
  defaultMenuItem("salmon_ocean", "Sashimi", "Salmon ocean 7p", 21, "", [], 1),
  defaultMenuItem("tuna_salmon_sashimi", "Sashimi", "Tuna & salmon sashimi 7p", 23, "", [], 1),
  defaultMenuItem("tuna_sashimi", "Sashimi", "Tuna sashimi 7p", 25, "", [], 1),
  defaultMenuItem("sashimi_ocean", "Sashimi", "Sashimi ocean 9p", 27, "Salmon, tuna, kingfish.", [], 1),
  defaultMenuItem("mixed_sashimi", "Sashimi", "Mixed sashimi 16p", 43, "Salmon, tuna, kingfish, scallops.", [], 1),
  defaultMenuItem("salmon_nigiri", "Nigiri", "Salmon nigiri (4p)", 15, "No wasabi.", [], 1),
  defaultMenuItem("kingfish_nigiri", "Nigiri", "Kingfish nigiri (4p)", 16, "No wasabi.", [], 1),
  defaultMenuItem("tuna_nigiri", "Nigiri", "Tuna nigiri (4p)", 16, "No wasabi.", [], 1),
  defaultMenuItem("aburi_salmon_nigiri", "Nigiri", "Aburi salmon nigiri (4p)", 17, "No wasabi.", [], 1),
  defaultMenuItem("aburi_kingfish_nigiri", "Nigiri", "Aburi King fish (4p)", 18, "No wasabi.", [], 1),
  defaultMenuItem("aburi_scallop_nigiri", "Nigiri", "Aburi scallop nigiri (4p)", 24, "No wasabi.", [], 1),
  defaultMenuItem("nigiri_platter", "Nigiri", "Nigiri platter assorted (8p)", 30, "No wasabi.", [], 1),
  defaultMenuItem("nigiri_sashimi_combo", "Nigiri & Sashimi combo", "Assorted sashimi & nigiri combo (10p)", 32, "6p sashimi, 4p nigiri.", [], 1),
  defaultMenuItem("maki_cucumber", "Maki", "Cucumber maki (6p)", 6, "Baby sushi roll, one ingredient only.", ["Vegetarian"], 3),
  defaultMenuItem("maki_avocado", "Maki", "Avocado maki (6p)", 6, "Baby sushi roll, one ingredient only.", ["Vegetarian"], 3),
  defaultMenuItem("maki_teriyaki_chicken", "Maki", "Teriyaki Chicken maki (6p)", 7, "Baby sushi roll, one ingredient only.", [], 2),
  defaultMenuItem("maki_salmon", "Maki", "Salmon maki (6p)", 7, "Baby sushi roll, one ingredient only.", [], 1),
  defaultMenuItem("maki_cooked_tuna", "Maki", "Cooked tuna maki (6p)", 6, "Baby sushi roll, one ingredient only.", [], 1),
  defaultMenuItem("maki_fresh_tuna", "Maki", "Fresh tuna maki (6p)", 8, "Baby sushi roll, one ingredient only.", [], 1),
  defaultMenuItem("maki_egg", "Maki", "Egg (Tamago) maki (6p)", 6, "Baby sushi roll, one ingredient only.", ["Vegetarian"], 3),
  defaultMenuItem("roll_vegetarian", "Sushi rolls", "Vegetarian sushi roll (8p)", 16.5, "Salad, avocado, cucumber, seaweed, sesame, no mayo.", ["Vegetarian"], 3),
  defaultMenuItem("roll_cooked_tuna", "Sushi rolls", "Cooked tuna sushi roll (8p)", 17.5, "With avocado, sesame, topped with mayo.", [], 1),
  defaultMenuItem("roll_chicken_schnitzel", "Sushi rolls", "Chicken schnitzel sushi roll (8p)", 17.5, "With avocado, sesame, topped with mayo.", [], 2),
  defaultMenuItem("roll_teriyaki_chicken", "Sushi rolls", "Teriyaki chicken sushi roll (8p)", 19, "With avocado, sesame, topped with mayo.", [], 2),
  defaultMenuItem("roll_fresh_salmon_deluxe", "Sushi rolls", "Fresh salmon deluxe sushi roll (8p)", 21, "With avocado, tobiko, topped with mayo.", [], 1),
  defaultMenuItem("roll_seared_salmon", "Sushi rolls", "Seared salmon sushi roll (8p)", 22, "With avocado, cream cheese, topped with mayo.", [], 1),
  defaultMenuItem("roll_fried_prawn", "Sushi rolls", "Fried prawn sushi roll (8p)", 17.5, "With avocado, cucumber, sesame, topped with mayo.", [], 2),
  defaultMenuItem("roll_spicy_soft_shell_crab", "Sushi rolls", "Spicy soft shell crab sushi roll (8p)", 19.5, "Avocado, cucumber, sesame, topped with mayo.", ["Spicy"], 2),
  defaultMenuItem("roll_fresh_tuna", "Sushi rolls", "Fresh tuna sushi roll (8p)", 19, "With cucumber, sesame, topped with mayo.", [], 1),
  defaultMenuItem("roll_spicy_fresh_tuna_deluxe", "Sushi rolls", "Spicy fresh tuna deluxe sushi roll (8p)", 21, "Cucumber, chilli mayo, topped with mayo.", ["Spicy"], 1),
  defaultMenuItem("roll_california", "Sushi rolls", "California sushi roll (8p)", 17.5, "Crab, avocado, cucumber, egg, tobiko.", [], 1),
  defaultMenuItem("ramen_vegetable", "Ramen", "Vegetable ramen", 18, "Noodle soup with wakame, nori, sesame. Udon + $1.", ["Vegetarian"], 2),
  defaultMenuItem("ramen_karaage_chicken", "Ramen", "Karaage chicken ramen", 22, "Noodle soup with wakame, nori, sesame. Udon + $1.", [], 2),
  defaultMenuItem("ramen_pork_belly", "Ramen", "Pork-belly ramen", 24, "Noodle soup with wakame, nori, sesame. Udon + $1.", [], 2),
  defaultMenuItem("ramen_seafood", "Ramen", "Seafood ramen", 29, "Whitefish, scallop, prawn. Udon + $1.", [], 2),
  defaultMenuItem("stir_fried_vegetables", "Mains", "Stir fried vegetables", 18, "Seasonal vegetable, chef recommend.", ["Vegetarian"], 3),
  defaultMenuItem("teriyaki_chicken", "Mains", "Teriyaki chicken", 28, "With salad.", [], 2),
  defaultMenuItem("teriyaki_tasmanian_salmon", "Mains", "Teriyaki Tasmanian salmon", 29, "With salad.", [], 1),
  defaultMenuItem("teriyaki_kingfish", "Mains", "Teriyaki King fish", 32, "With salad.", [], 1),
  defaultMenuItem("aburi_pork_belly", "Mains", "Aburi Pork Belly (4p)", 16, "", [], 2),
  defaultMenuItem("pork_bun", "Mains", "Pork bun", 8, "Japanese hamburger. Price per each.", [], 2),
  defaultMenuItem("white_rice", "Sides", "White rice", 3, "", ["Vegetarian"], 4)
];

defaultMenuItems.splice(
  0,
  defaultMenuItems.length,
  defaultMenuItem("vegetable_dumplings", "Starters", "Crispy vegetable dumplings", 9.5, "Five pieces with house dipping sauce.", ["Vegetarian"], 3),
  defaultMenuItem("chicken_rice_bowl", "Mains", "Grilled chicken rice bowl", 18, "Chicken, greens, rice and sesame dressing.", [], 2),
  defaultMenuItem("market_noodles", "Mains", "Market vegetable noodles", 16.5, "Wok-tossed vegetables and noodles.", ["Vegetarian"], 3),
  defaultMenuItem("sparkling_water", "Drinks", "Sparkling water", 4, "Chilled 330ml bottle.", [], 4),
  defaultMenuItem("vanilla_mochi", "Dessert", "Vanilla mochi", 7, "Two pieces.", [], 1)
);

let state = ["order", "legacy-order"].includes(APP_ROUTE.area) || isAuthenticatedDashboardRoute() ? { selectedTableId: "", cart: [], orders: [], soldOutIds: [], menuItems: [], menuVersion: MENU_VERSION, restaurant: { ...defaultRestaurant, name: "Loading…", isOpen: false }, tables: [] } : loadState();
let dashboardCatalogueState = isAuthenticatedDashboardRoute() ? "loading" : "ready";
let activeView = "customer";
let activeCategory = "All";
let lockedTableToken = tableTokenFromUrl();
let selectedTableId = tableIdFromUrl() || (lockedTableToken ? "" : state.selectedTableId) || "t6";
let publicOrderIdempotencyKey = "";
let publicOrderDraftRestored = false;
let publicOrderSubmissionInProgress = false;
let selectedFrontTableId = selectedTableId;
let soundEnabled = loadSoundPreference();
let kitchenAudioContext = null;
let optionItemId = "";
let importPreviewItems = [];
let staffUser = null;
let publicQrTokenMetadataAvailability = "unavailable";
let pendingStaffView = "";
let staffLogoutPending = false;
let cloudSyncTimer = null;
let cloudSyncBusy = false;
let cloudSyncInitialized = false;
let knownCloudOrderIds = new Set();
let lastCloudSyncAt = null;
let orderToastTimer = null;
let lastConfirmedOrderId = "";
let kitchenAlertTimer = null;
let highlightedKitchenOrderIds = new Set();
let kitchenStatusUpdateIds = new Set();
let customerStatusTimer = null;
let customerStatusBusy = false;
let customerStatusError = "";
let activeReportTab = "sales";
let reportRangePreset = "today";
let reportRange = null;
let reportDashboard = null;
let reportData = {};
let reportLoading = false;
let reportError = "";
let reportRequestId = 0;
let paymentSubmissionInProgress = false;
let paymentSubmissionGeneration = 0;
let paymentFinancialContext = null;

const CUSTOMER_ORDER_STEPS = [
  { status: "New", label: "Received" },
  { status: "Preparing", label: "Preparing" },
  { status: "Ready", label: "Ready" },
  { status: "Served", label: "Served" }
];

const STAFF_VIEW_ROLES = {
  kitchen: ["owner", "manager", "staff", "kitchen", "platform_admin"],
  frontdesk: ["owner", "manager", "staff", "cashier", "platform_admin"],
  reports: ["owner", "manager", "platform_admin"],
  setup: ["owner", "manager", "platform_admin"]
};

const STAFF_ROLE_LABELS = {
  owner: "Owner",
  manager: "Manager",
  staff: "All-round Staff",
  kitchen: "Kitchen",
  cashier: "Cashier",
  platform_admin: "Platform admin"
};

const samplePhotoUrls = {
  Sushi: "https://images.unsplash.com/photo-1553621042-f6e147245754?auto=format&fit=crop&w=900&q=80",
  Ramen: "https://images.unsplash.com/photo-1569718212165-3a8278d5f624?auto=format&fit=crop&w=900&q=80",
  Salad: "https://images.unsplash.com/photo-1546069901-ba9599a7e63c?auto=format&fit=crop&w=900&q=80",
  Tempura: "https://images.unsplash.com/photo-1617196034796-73dfa7b1fd56?auto=format&fit=crop&w=900&q=80"
};

function loadState() {
  const fallback = {
    selectedTableId: "t6",
    cart: [],
    orders: [],
    soldOutIds: [],
    menuItems: defaultMenuItems,
    menuVersion: MENU_VERSION,
    restaurant: defaultRestaurant,
    tables: defaultTables
  };

  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
    const savedRestaurant = { ...defaultRestaurant, ...(saved.restaurant || {}) };
    if (savedRestaurant.styleVersion !== STYLE_VERSION) {
      savedRestaurant.themePreset = defaultRestaurant.themePreset;
      savedRestaurant.primaryColor = defaultRestaurant.primaryColor;
      savedRestaurant.menuLayout = defaultRestaurant.menuLayout;
      savedRestaurant.showPhotos = savedRestaurant.showPhotos !== false;
      savedRestaurant.logoData = DEFAULT_LOGO_DATA;
      savedRestaurant.logoWatermarkData = DEFAULT_LOGO_WATERMARK;
      savedRestaurant.styleVersion = STYLE_VERSION;
    }

    const savedMenuItems = saved.menuItems || [];
    const customMenuItems = savedMenuItems.filter((item) => !/^m[1-5]$/.test(item.id) && !String(item.id).startsWith("sake_"));
    const menuItems = saved.menuVersion === MENU_VERSION ? savedMenuItems || defaultMenuItems : [...defaultMenuItems, ...customMenuItems];

    return {
      ...fallback,
      ...saved,
      menuItems,
      menuVersion: MENU_VERSION,
      restaurant: savedRestaurant,
      tables: saved.tables?.length ? saved.tables : defaultTables
    };
  } catch {
    return fallback;
  }
}

function saveState() {
  if (isCanonicalPublicOrderRoute()) {
    persistPublicOrderDraft();
    return;
  }
  if (["order", "legacy-order"].includes(APP_ROUTE.area)) return;
  persistPaymentFinancialState();
  state.selectedTableId = selectedTableId;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function money(value) {
  return new Intl.NumberFormat("en-AU", {
    style: "currency",
    currency: "AUD"
  }).format(value);
}

function nowLabel() {
  return new Intl.DateTimeFormat("en-AU", {
    hour: "2-digit",
    minute: "2-digit",
    day: "2-digit",
    month: "short"
  }).format(new Date());
}

function timeLabel(value) {
  return new Intl.DateTimeFormat("en-AU", {
    hour: "2-digit",
    minute: "2-digit"
  }).format(new Date(value));
}

function dateLabel(value) {
  return new Intl.DateTimeFormat("en-AU", {
    hour: "2-digit",
    minute: "2-digit",
    day: "2-digit",
    month: "short"
  }).format(new Date(value));
}

function isToday(value) {
  const date = new Date(value);
  const today = new Date();
  return date.getFullYear() === today.getFullYear() && date.getMonth() === today.getMonth() && date.getDate() === today.getDate();
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function normalizePhotoUrl(value) {
  const url = String(value || "").trim();
  if (!url) return "";
  if (url.startsWith("data:image/")) return url;
  if (url.startsWith("/assets/")) return url;
  try {
    const parsed = new URL(url);
    return ["http:", "https:"].includes(parsed.protocol) ? parsed.toString() : "";
  } catch {
    return "";
  }
}

function sakeStreetMenuPhotoUrl(name) {
  const key = String(name || "")
    .toLowerCase()
    .replace(/\(?\d+p\)?/g, "")
    .replace(/sushi\s+/g, "")
    .replace(/\s+/g, " ")
    .trim();
  const file = {
    "miso soup": "Miso soup.webp", kimchi: "Kimchi.webp", "kimchi chicken": "Kimchi chicken.webp", "seaweed salad": "Seaweed salad.webp",
    "tofu & avocado salad": "Tofu & avocado salad.webp", "salmon salad": "Salmon salad.webp",
    "kingfish carpaccio": "Kingfish carpaccio.webp", "salmon carpaccio": "Salmon carpaccio.webp",
    "scallop carpaccio": "Scallop carpaccio.webp", "tuna tataki": "Tuna tataki.webp",
    "agedashi tofu": "Agedashi tofu (8p).webp", "karaage chicken": "Karaage chicken.webp",
    "katsu chicken": "Katsu chicken.webp", "spicy soft shell crab": "Spicy soft shell crab.webp",
    "pork gyoza": "Pork gyoza (6p).webp", "popcorn prawn": "Popcorn prawn (5p).webp",
    "miso eggplant": "Miso eggplant.webp", "salmon rice bowl": "Salmon rice bowl.webp",
    "dynamite scallops": "Dynamite scallops (5p).webp", "tempura white fish": "Tempura White fish (6p).webp",
    "tempura veggies": "Tempura Veggies - 5 types.webp", "seared salmon belly": "Seared salmon belly (6p).webp",
    "seared king fish": "Seared King fish (6p).webp", "kingfish sashimi": "Kingfish sashimi (7p).webp",
    "salmon ocean": "Salmon ocean (7p).webp", "tuna & salmon sashimi": "Tuna & salmon sashimi (7p).webp",
    "mixed sashimi": "Mixed sashimi (16p).webp", "salmon diamond": "Salmon Diamond.webp", "salmon nigiri": "Salmon nigiri (4p).webp",
    "kingfish nigiri": "Kingfish nigiri (4p).webp", "tuna nigiri": "Tuna nigiri (4p).webp",
    "aburi salmon nigiri": "Aburi salmon nigiri (4p).webp", "aburi king fish": "Aburi King fish (4p).webp",
    "aburi scallop nigiri": "Aburi scallop nigiri (4p).webp", "nigiri platter assorted": "Nigiri platter assorted (8p).webp",
    "assorted sashimi & nigiri combo": "Nigiri & Sashimi combo (10p).webp", "cucumber maki": "Cucumber Maki.webp",
    "avocado maki": "Avocado Maki.webp", "teriyaki chicken maki": "Teriyaki Chicken Maki.webp",
    "salmon maki": "Salmon Maki.webp", "cooked tuna maki": "Cooked tuna Maki.webp",
    "fresh tuna maki": "Fresh tuna Maki.webp", "egg (tamago) maki": "Egg (Tamago) Maki.webp",
    "vegetarian roll": "Vegetarian Salad roll.webp", "cooked tuna roll": "Cooked tuna roll.webp",
    "chicken schnitzel roll": "Chicken schnitzel roll.webp", "teriyaki chicken roll": "Teriyaki chicken roll.webp",
    "fresh salmon deluxe roll": "Fresh salmon deluxe.webp", "seared salmon roll": "Seared salmon roll.webp",
    "fried prawn roll": "Fried prawn roll.webp", "spicy soft shell crab roll": "Spicy soft shell crab roll.webp",
    "fresh tuna roll": "Fresh tuna roll.webp", "spicy fresh tuna deluxe roll": "Spicy fresh tuna deluxe.webp",
    "california roll": "California roll.webp", "vegetable ramen": "Vegetable ramen.webp",
    "karaage chicken ramen": "Karaage chicken ramen.webp", "pork-belly ramen": "Pork-belly ramen.webp",
    "seafood ramen": "Seafood ramen.webp", "stir fried vegetables": "Stir fried vegetables.webp",
    "teriyaki chicken": "Teriyaki chicken with salad.webp", "teriyaki tasmanian salmon": "Teriyaki Tasmanian salmon with salad.webp",
    "teriyaki king fish": "Teriyaki King fish with salad.webp", "aburi pork belly": "Aburi Pork Belly (4p).webp",
    "pork bun": "Pork bun.webp"
  }[key];
  return file ? `/assets/sake-street/menu/${encodeURIComponent(file)}` : "";
}

function allMenuItems() {
  return state.menuItems || defaultMenuItems;
}

function allTables() {
  return Array.isArray(state.tables) ? state.tables : defaultTables;
}

function restaurant() {
  return { ...defaultRestaurant, ...(state.restaurant || {}) };
}

function isSakeStreetBrand(profile) {
  return profile.slug === "sake-street" || profile.logoData === SAKE_STREET_LOGO_MARK;
}

function headerLogoFor(profile) {
  if (profile.logoData === SAKE_STREET_LOGO_MARK) return SAKE_STREET_LOGO_ROUND;
  return profile.logoRoundData || profile.logo_round_url || profile.logoData || "";
}

function fullLogoFor(profile) {
  if (profile.logoFullData || profile.logo_full_url) return profile.logoFullData || profile.logo_full_url;
  return isSakeStreetBrand(profile) ? SAKE_STREET_LOGO_FULL : profile.logoData || "";
}

function applyBrandDocumentAssets(profile) {
  const favicon = profile.faviconData || profile.favicon_url || profile.logoMarkData || profile.logo_mark_url || (isSakeStreetBrand(profile) ? SAKE_STREET_LOGO_MARK : profile.logoData);
  if (!favicon) return;
  document.getElementById("tenantFavicon")?.setAttribute("href", favicon);
  document.getElementById("tenantAppleTouchIcon")?.setAttribute("href", favicon);
}

function currentTheme() {
  const profile = restaurant();
  return themePresets[profile.themePreset] || themePresets.classic;
}

function applyTheme() {
  const profile = restaurant();
  const theme = currentTheme();
  const root = document.documentElement;
  const accent = profile.primaryColor || theme.accent;

  root.style.setProperty("--accent", accent);
  root.style.setProperty("--accent-dark", theme.accentDark);
  root.style.setProperty("--mint", theme.mint);
  root.style.setProperty("--blue", theme.blue);
  root.style.setProperty("--paper", theme.paper);
  root.style.setProperty("--panel", theme.panel || "#ffffff");
  root.style.setProperty("--line", theme.line || "#dde4e8");
  root.style.setProperty("--muted", theme.muted || "#66727a");
  root.style.setProperty("--ink", theme.ink);
  root.style.setProperty("--header-bg", profile.headerBackgroundColor || profile.header_background_color || theme.headerBg || "#ffffff");
  root.style.setProperty("--header-ink", theme.headerInk || theme.ink);
  const watermark = profile.logoWatermarkData || profile.logoData;
  root.style.setProperty("--logo-watermark", watermark ? `url("${watermark}")` : "none");

  document.body.dataset.themePreset = profile.themePreset || "classic";
  applyBrandDocumentAssets(profile);
  document.body.dataset.menuLayout = profile.menuLayout || "grid";
  document.body.classList.toggle("hide-menu-photos", !profile.showPhotos);
}

function taxRate() {
  return Math.max(0, Number(restaurant().taxRate) || 0) / 100;
}

function currencyAmount(value) {
  return Math.round((Number(value) || 0) * 100) / 100;
}

function taxIncludedIn(grossAmount) {
  const rate = taxRate();
  if (!rate) return 0;
  return currencyAmount(grossAmount * rate / (1 + rate));
}

function subtotalBeforeTax(grossAmount) {
  return currencyAmount(grossAmount - taxIncludedIn(grossAmount));
}

function menuCategories() {
  return ["All", ...new Set(allMenuItems().map((item) => item.category).filter(Boolean))];
}

function currentTable() {
  return allTables().find((table) => table.id === selectedTableId) || allTables()[0];
}

function lockedTableFromCurrentData() {
  if (!lockedTableToken) return null;
  if (APP_ROUTE.area === "order") return allTables()[0] || null;
  return allTables().find((table) => table.token === lockedTableToken || table.id === lockedTableToken) || null;
}

function applyLockedTableSelection() {
  const table = lockedTableFromCurrentData();
  if (!table) return null;
  selectedTableId = table.id;
  selectedFrontTableId = table.id;
  return table;
}

function itemById(id) {
  return allMenuItems().find((item) => item.id === id);
}

function itemSoldOut(item) {
  return state.soldOutIds.includes(item.id);
}

function modifierGroupsForItem(item) {
  return Array.isArray(item.optionConfig) ? item.optionConfig : optionTemplates[item.optionTemplate || "none"]?.groups || [];
}

function optionTemplateLabel(templateId) {
  return optionTemplates[templateId || "none"]?.label || optionTemplates.none.label;
}

function normalizeOptionTemplate(value) {
  const raw = String(value || "none").trim();
  if (optionTemplates[raw]) return raw;
  const match = Object.entries(optionTemplates).find(([, template]) => template.label.toLowerCase() === raw.toLowerCase());
  return match?.[0] || "none";
}

function optionExtraTotal(options = []) {
  return options.reduce((sum, option) => sum + (Number(option.price) || 0), 0);
}

function optionSummary(options = []) {
  return options.map((option) => `${option.groupName}: ${option.choiceName}${option.price ? ` +${money(option.price)}` : ""}`).join(", ");
}

function optionSignature(itemId, options = []) {
  return `${itemId}:${JSON.stringify(options.map((option) => [option.groupId, option.choiceId, option.price]))}`;
}

function normalizeCart() {
  if (Array.isArray(state.cart)) return;

  state.cart = Object.entries(state.cart || {})
    .filter(([, quantity]) => quantity > 0)
    .map(([itemId, quantity], index) => ({
      id: `line_${Date.now()}_${index}`,
      itemId,
      quantity,
      options: []
    }));
}

function cartEntries() {
  if (isCanonicalPublicOrderRoute() && state.publicOrderPendingSubmission) {
    return state.publicOrderPendingSubmission.items.map((item, index) => ({
      lineId: `pending-${index}`, item: { id: item.itemId, name: item.name, price: item.basePrice },
      quantity: item.quantity, options: item.options || [], unitPrice: item.price
    }));
  }
  normalizeCart();
  return state.cart
    .map((line) => {
      const item = itemById(line.itemId);
      return {
        line,
        lineId: line.id,
        item,
        quantity: line.quantity,
        options: line.options || [],
        unitPrice: item ? item.price + optionExtraTotal(line.options || []) : 0
      };
    })
    .filter((entry) => entry.item && entry.quantity > 0);
}

function cartSubtotal() {
  return cartEntries().reduce((sum, entry) => sum + entry.unitPrice * entry.quantity, 0);
}

function cartTax() {
  if (isCanonicalPublicOrderRoute() && state.publicOrderPendingSubmission) return state.publicOrderPendingSubmission.tax;
  return taxIncludedIn(cartSubtotal());
}

function cartTotal() {
  return cartSubtotal();
}

function addToCart(itemId, options = []) {
  if (isCanonicalPublicOrderRoute() && !publicOrderDraftRestored) {
    if (!restorePublicOrderDraft()) return;
    renderCart();
  }
  if (isCanonicalPublicOrderRoute() && (state.publicOrderPendingSubmission || publicOrderSubmissionInProgress)) return;
  normalizeCart();
  lastConfirmedOrderId = "";
  const signature = optionSignature(itemId, options);
  const existing = state.cart.find((line) => optionSignature(line.itemId, line.options || []) === signature);

  if (existing) {
    existing.quantity += 1;
  } else {
    state.cart.push({
      id: `line_${Date.now()}_${Math.random().toString(16).slice(2)}`,
      itemId,
      quantity: 1,
      options
    });
  }

  if (isCanonicalPublicOrderRoute() && !isValidPublicOrderIdempotencyKey(publicOrderIdempotencyKey)) publicOrderIdempotencyKey = createPublicOrderIdempotencyKey();

  saveState();
  renderCart();
}

function openOrdersForTable(tableId) {
  return state.orders.filter((order) => order.tableId === tableId
    && order.status !== "Cancelled"
    && (order.confirmedPayment?.paymentStatus !== "paid" || order.paymentAttempt));
}

function tableTotal(tableId) {
  return openOrdersForTable(tableId).reduce((sum, order) => sum + (order.authoritativePaymentSummary && !order.financialSyncUnavailable
    ? order.authoritativePaymentSummary.totalCents / 100 : orderTotal(order)), 0);
}

function orderLineTotal(order) {
  return (order.items || []).reduce((sum, item) => sum + item.price * item.quantity, 0);
}

function orderSubtotal(order) {
  return subtotalBeforeTax(orderTotal(order));
}

function orderTax(order) {
  return taxIncludedIn(orderTotal(order));
}

function orderTotal(order) {
  return order.items?.length ? orderLineTotal(order) : Number(order.total) || 0;
}

function paymentAmountCents(order) {
  if (order.financialSyncUnavailable) throw new Error("Authoritative payment balance is unavailable. Refresh before recording payment.");
  const amountCents = order.authoritativePaymentSummary ? order.authoritativePaymentSummary.remainingCents : order.confirmedPayment
    ? order.confirmedPayment.remainingCents
    : Math.round(((Number.isFinite(Number(order.total)) && Number(order.total) > 0 ? Number(order.total) : orderTotal(order)) + Number.EPSILON) * 100);
  if (!Number.isSafeInteger(amountCents) || amountCents <= 0) throw new Error("The order total is not a valid payment amount.");
  return amountCents;
}

function canRecordAuthoritativePayment() {
  return ["owner", "manager", "cashier"].includes(staffUser?.role);
}

function kitchenActionsFor(status, role) {
  const canProgress = ["owner", "manager", "staff", "kitchen"].includes(role);
  const canCancel = ["owner", "manager"].includes(role);
  if (status === "New" && canProgress) return [{ status: "Preparing", label: "Start Preparing", primary: true }, ...(canCancel ? [{ status: "Cancelled", label: "Cancel", danger: true }] : [])];
  if (status === "Preparing" && canProgress) return [{ status: "Ready", label: "Mark Ready", primary: true }, ...(canCancel ? [{ status: "Cancelled", label: "Cancel", danger: true }] : [])];
  if (status === "Ready" && canProgress) return [{ status: "Served", label: "Mark Served", primary: true }];
  return [];
}

function createPaymentAttempt(order, payment) {
  const existing = order.paymentAttempt;
  if (existing?.idempotencyKey && Number.isSafeInteger(existing.amountCents)) return existing;
  return {
    idempotencyKey: createPublicOrderIdempotencyKey(),
    amountCents: paymentAmountCents(order),
    method: payment.method,
    reference: payment.reference,
    note: payment.note
  };
}

function paymentContextIsCurrent(context) {
  return Boolean(context && paymentFinancialContext === context && staffUser === context.profile
    && staffUser.restaurantId === context.restaurantId);
}

function preservedCustomerOrders() {
  if (isAuthenticatedDashboardRoute()) return [];
  return state.orders.filter((order) => !order.paymentAttempt && !order.confirmedPayment
    && (!order.cloudId || order.cloudStatus === "local" || order.customerTracked));
}

function beginPaymentFinancialSession(profile) {
  if (paymentContextIsCurrent(paymentFinancialContext)) return;
  paymentFinancialContext = null;
  paymentSubmissionInProgress = false;
  paymentSubmissionGeneration++;
  cloudSyncBusy = false;
  state.orders = preservedCustomerOrders();
  const key = `aveniq-payment-financial-v1:${profile.restaurantId}`;
  // Hydrate only financial state. The dashboard catalogue/order list stays blank
  // until authorized cloud rows arrive; legacy unscoped storage is not imported.
  const records = readPaymentFinancialRecords(key, profile.restaurantId);
  paymentFinancialContext = { profile, restaurantId: profile.restaurantId, key, records, persisted: {} };
}

function readPaymentFinancialRecords(key, restaurantId) {
  const saved = JSON.parse(localStorage.getItem(key) || "null");
  if (saved === null) return {};
  if (saved.restaurantId !== restaurantId || !saved.records || typeof saved.records !== "object" || Array.isArray(saved.records)) {
    throw new Error("Stored payment state is invalid. Payment is unavailable until the stored state is reviewed.");
  }
  return saved.records;
}

function persistPaymentFinancialState() {
  const context = paymentFinancialContext;
  if (!paymentContextIsCurrent(context)) return;
  const records = readPaymentFinancialRecords(context.key, context.restaurantId);
  const fingerprints = { ...context.persisted };
  for (const order of state.orders) {
    if (!order.cloudId || order.paymentRestaurantId !== context.restaurantId) continue;
    if (order.paymentAttempt || order.confirmedPayment) {
      const record = { paymentAttempt: order.paymentAttempt, confirmedPayment: order.confirmedPayment };
      const serialized = JSON.stringify(record);
      if (context.persisted[order.cloudId] === serialized) continue;
      const stored = records[order.cloudId];
      // A paid aggregate with an existing ambiguous UUID still permits that
      // exact replay. A new UUID against paid proof remains blocked.
      if (order.paymentAttempt && ((stored?.paymentAttempt && stored.paymentAttempt.idempotencyKey !== order.paymentAttempt.idempotencyKey)
        || (stored?.confirmedPayment?.paymentStatus === "paid" && !stored?.paymentAttempt))) {
        throw new Error("Another payment attempt or confirmed payment exists for this order. Reload before continuing.");
      }
      records[order.cloudId] = record;
      fingerprints[order.cloudId] = serialized;
    }
  }
  localStorage.setItem(context.key, JSON.stringify({ restaurantId: context.restaurantId, records }));
  context.records = records;
  context.persisted = fingerprints;
}

function restoreOrderFinancialState(order, context) {
  order.paymentRestaurantId = context.restaurantId;
  const record = context.records[order.cloudId];
  if (!record) return;
  context.persisted[order.cloudId] = JSON.stringify(record);
  if (record.paymentAttempt) order.paymentAttempt = record.paymentAttempt;
}

function applyAuthoritativePaymentSummaries(cloudOrders, summaries, context) {
  const byOrder = new Map(summaries.map((summary) => [summary.orderId, summary]));
  cloudOrders.forEach((order) => {
    const summary = byOrder.get(order.cloudId);
    if (!summary || summary.restaurantId !== context.restaurantId) throw new Error("Authoritative payment summary is missing.");
    order.authoritativePaymentSummary = summary;
    // Aggregate balances cannot identify or retire an ambiguous payment UUID.
    if (summary.paidCents > 0) {
      order.confirmedPayment = { paidCents: summary.paidCents, remainingCents: summary.remainingCents,
        paymentStatus: summary.paymentStatus };
    } else {
      delete order.confirmedPayment;
      order.payment = null;
      const record = context.records[order.cloudId];
      if (record?.confirmedPayment) {
        delete record.confirmedPayment;
        if (Object.keys(record).length) context.persisted[order.cloudId] = JSON.stringify(record);
        else { delete context.records[order.cloudId]; delete context.persisted[order.cloudId]; }
      }
    }
  });
}

function applyAuthoritativePaymentOperations(cloudOrders, operations, context) {
  const operationsByOrder = new Map();
  operations.forEach((operation) => operationsByOrder.set(operation.orderId, [...(operationsByOrder.get(operation.orderId) || []), operation]));
  cloudOrders.forEach((order) => {
    const orderOperations = operationsByOrder.get(order.cloudId) || [];
    const record = context.records[order.cloudId];
    if (!orderOperations.length) {
      order.payment = null;
      if (record?.confirmedPayment) {
        delete record.confirmedPayment;
        if (Object.keys(record).length) context.persisted[order.cloudId] = JSON.stringify(record);
        else { delete context.records[order.cloudId]; delete context.persisted[order.cloudId]; }
      }
      return;
    }
    const paidCents = orderOperations.reduce((sum, operation) => sum + operation.amountCents, 0);
    const totalCents = Math.round(((Number.isFinite(Number(order.total)) && Number(order.total) > 0 ? Number(order.total) : orderTotal(order)) + Number.EPSILON) * 100);
    if (!Number.isSafeInteger(paidCents) || paidCents <= 0 || paidCents > totalCents) {
      throw new Error("Payment ledger state could not be reconciled. Payment is unavailable until it can be refreshed.");
    }
    const latest = [...orderOperations].sort((left, right) => Date.parse(right.recordedAt) - Date.parse(left.recordedAt) || right.id.localeCompare(left.id))[0];
    const remainingCents = totalCents - paidCents;
    const paymentStatus = remainingCents === 0 ? "paid" : "partial";
    order.confirmedPayment = { paymentId: latest.id, amountCents: latest.amountCents, paidCents, remainingCents, paymentStatus,
      idempotencyKey: record?.confirmedPayment?.idempotencyKey || "", method: latest.paymentMethod, confirmedAt: latest.recordedAt };
    order.payment = { method: latest.paymentMethod, paidAt: paymentStatus === "paid" ? latest.recordedAt : null, id: latest.id, amountCents: latest.amountCents };
    if (paymentStatus === "paid") order.closedAt = latest.recordedAt;
  });
}

function tableTokenFromUrl() {
  return window.TableOrderCloud?.routeContext?.().token || "";
}

function isCanonicalPublicOrderRoute() {
  return APP_ROUTE.area === "order" && Boolean(lockedTableToken);
}

function publicOrderDraftStorageKey() {
  return `${PUBLIC_ORDER_DRAFT_STORAGE_PREFIX}${lockedTableToken}`;
}

function publicOrderTrackingStorageKey() {
  return `${PUBLIC_ORDER_DRAFT_STORAGE_PREFIX}tracking:${lockedTableToken}`;
}

function persistPublicOrderTracking(trackedOrders = state.orders) {
  if (!isCanonicalPublicOrderRoute()) return;
  const recent = trackedOrders.filter(order => order.customerTracked && order.cloudId &&
    Date.parse(order.createdAt) > Date.now() - 86400000);
  const orders = currentDiningOrders(recent).map((order) => ({
    id: order.id, cloudId: order.cloudId, number: order.number, tableId: order.tableId,
    status: order.status, createdAt: order.createdAt, createdLabel: order.createdLabel,
    visitEnd: order.receipt?.settledAt || order.visitEnd,
    idempotencyKey: order.idempotencyKey, customerHidden: order.customerHidden,
    total: order.total, items: order.items, customerAmountsPending: order.customerAmountsPending, cloudStatus: "synced", customerTracked: true
  }));
  if (orders.length) sessionStorage.setItem(publicOrderTrackingStorageKey(), JSON.stringify(orders));
  else sessionStorage.removeItem(publicOrderTrackingStorageKey());
}

function restorePublicOrderTracking() {
  if (!isCanonicalPublicOrderRoute()) return;
  const raw = sessionStorage.getItem(publicOrderTrackingStorageKey());
  try {
    const orders = JSON.parse(raw || "[]");
    if (!Array.isArray(orders)) return;
    state.orders = orders.filter((order) => order && order.cloudId && order.customerTracked).map((order) => ({ ...order, receipt: null, restoring: true, items: order.items || [], customerAmountsPending: true }));
  } catch { /* A malformed tracking list must not hide a separate, valid pending draft. */ }
}

function createPublicOrderIdempotencyKey() {
  const randomUuid = crypto.randomUUID?.();
  if (randomUuid) return randomUuid;
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  return [...bytes].map((byte, index) => `${[4, 6, 8, 10].includes(index) ? "-" : ""}${byte.toString(16).padStart(2, "0")}`).join("");
}

function isValidPublicOrderIdempotencyKey(value) {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function publicOrderDraftNote() {
  return document.getElementById("orderNote")?.value || "";
}

function persistPublicOrderDraft() {
  if (!isCanonicalPublicOrderRoute() || !publicOrderDraftRestored) return;
  if (!state.cart.length) {
    sessionStorage.removeItem(publicOrderDraftStorageKey());
    return;
  }
  if (!isValidPublicOrderIdempotencyKey(publicOrderIdempotencyKey)) publicOrderIdempotencyKey = createPublicOrderIdempotencyKey();
  sessionStorage.setItem(publicOrderDraftStorageKey(), JSON.stringify({ cart: state.cart, note: publicOrderDraftNote(), idempotencyKey: publicOrderIdempotencyKey,
    pendingSubmission: state.publicOrderPendingSubmission }));
}

function restorePublicOrderDraft() {
  if (!isCanonicalPublicOrderRoute() || publicOrderDraftRestored) return true;
  let raw;
  try {
    raw = sessionStorage.getItem(publicOrderDraftStorageKey());
    restorePublicOrderTracking();
  } catch {
    showOrderToast("This browser could not read your saved order. Allow storage and reload this tab before placing another order.", "warning");
    return false;
  }
  let draft;
  try {
    draft = JSON.parse(raw);
  } catch { /* Handle malformed and unsupported drafts below. */ }
  const pending = draft?.pendingSubmission;
  const validCart = Array.isArray(draft?.cart) && draft.cart.every(line => line && typeof line === "object");
  if ((raw !== null && !validCart) || (pending && (!draft.cart.length || !isValidPublicOrderIdempotencyKey(pending.idempotencyKey)
      || pending.idempotencyKey !== draft.idempotencyKey || !Array.isArray(pending.items) || !pending.items.length
      || !pending.items.every(item => item && typeof item === "object")))) {
    showOrderToast("This browser could not recover the original order request. Ask staff to check whether it arrived before ordering again.", "warning");
    return false;
  }
  publicOrderDraftRestored = true;
  if (raw === null) return true;
  state.cart = draft.cart;
  const noteInput = document.getElementById("orderNote");
  if (noteInput) noteInput.value = String(draft.note || "");
  publicOrderIdempotencyKey = draft.idempotencyKey;
  if (pending) {
    state.publicOrderPendingSubmission = pending;
    if (noteInput) noteInput.value = String(pending.note || "");
  }
  if (state.cart.length && !isValidPublicOrderIdempotencyKey(publicOrderIdempotencyKey)) {
    publicOrderIdempotencyKey = createPublicOrderIdempotencyKey();
    // Submission verifies persistence again before it sends this legacy draft.
    try { persistPublicOrderDraft(); } catch { /* Keep the cart and its key in memory. */ }
  }
  return true;
}

function clearPublicOrderDraft() {
  if (!isCanonicalPublicOrderRoute()) return;
  sessionStorage.removeItem(publicOrderDraftStorageKey());
}

function tableIdFromUrl() {
  const token = tableTokenFromUrl();
  if (!token) return "";
  const match = (state?.tables || defaultTables).find((table) => table.token === token || table.id === token);
  return match?.id || "";
}

const issuedQrUrls = new Map();
let pendingQrExport = false;
let qrIssuanceBusy = false;
let qrSessionGeneration = 0;

function clearIssuedQrSessionState() {
  issuedQrUrls.clear();
  qrSessionGeneration += 1;
  if (typeof resetStaffManagementState === "function") resetStaffManagementState();
  pendingQrExport = false;
  if (typeof document !== "undefined") document.getElementById("qrExportDialog")?.close();
  publicQrTokenMetadataAvailability = "unavailable";
}

function orderingTokenUrl(token) {
  const url = new URL(window.location.href);
  url.pathname = `/order/${encodeURIComponent(token)}`;
  url.search = "";
  url.hash = "";
  return url.toString();
}

function issuedQrUrl(table) { return issuedQrUrls.get(table.id) || ""; }

function hasUnrecoverablePublicQrToken(table) {
  return Boolean(table?.hasActivePublicQrToken && !issuedQrUrl(table));
}

function canManagePublicQrTokens() {
  return publicQrTokenMetadataAvailability === "available" && ["owner", "manager"].includes(staffUser?.role);
}

function qrCardStatus(table) {
  if (!canManagePublicQrTokens()) {
    return ["owner", "manager"].includes(staffUser?.role)
      ? "QR token status is unavailable. Restore QR metadata before generating or rotating links."
      : "QR administration is available to owners and managers only.";
  }
  if (issuedQrUrl(table)) return "QR ready for this session.";
  if (hasUnrecoverablePublicQrToken(table)) return "An active QR exists. Reprint from your saved QR package. If it is missing, contact your administrator before rotating.";
  return "Generate a customer QR when you are ready.";
}

function qrCardActionLabel(table) {
  return issuedQrUrl(table) || hasUnrecoverablePublicQrToken(table) ? "Regenerate / Rotate QR" : "Generate QR / Ordering Link";
}

async function issueQrForTable(table, { rotate = false } = {}) {
  if (pendingQrExport || qrIssuanceBusy) throw new Error("Save the pending QR package before issuing another code.");
  if (!canManagePublicQrTokens()) throw new Error("QR token management is unavailable for this role or while QR metadata is unavailable.");
  if (!table?.cloudId || !staffUser?.id || !staffUser?.restaurantId || !window.TableOrderCloud?.issuePublicQrTableToken) throw new Error("A cloud-connected owner or manager session is required to generate a QR code.");
  if (rotate && !window.confirm("Regenerate this QR? The previous customer QR/link will stop working.")) return "";
  qrIssuanceBusy = true;
  const generation = qrSessionGeneration;
  const restaurantId = staffUser.restaurantId;
  const userId = staffUser.id;
  const tableId = table.cloudId;
  const localTableId = table.id;
  try {
    const result = await window.TableOrderCloud.issuePublicQrTableToken(restaurantId, tableId, null);
    // Metadata gates starting issuance, not retaining its successful response.
    if (generation !== qrSessionGeneration || userId !== staffUser?.id
        || restaurantId !== staffUser?.restaurantId || !canExportIssuedQr()) {
      throw new Error("The QR issuance session changed. Check table status before issuing another code.");
    }
    if (result?.restaurant_id !== restaurantId || result?.table_id !== tableId
        || typeof result?.token !== "string" || !result.token) {
      throw new Error("The QR issuance response did not match this request. Check table status before issuing another code.");
    }
    const url = orderingTokenUrl(result.token);
    issuedQrUrls.set(localTableId, url);
    pendingQrExport = true;
    const dialog = document.getElementById("qrExportDialog");
    document.getElementById("confirmQrSaved").disabled = true;
    document.getElementById("qrExportSummary").textContent = `${issuedQrUrls.size} of ${allTables().length} tables are available in this session. This package contains only those available codes.`;
    dialog.showModal();
    document.getElementById("saveQrPackage").focus();
    return url;
  } finally { qrIssuanceBusy = false; }
}

function canExportIssuedQr() {
  return Boolean(staffUser?.restaurantId && ["owner", "manager"].includes(staffUser.role));
}

function qrTablesForExport(allowPartial = false) {
  if (!canExportIssuedQr()) throw new Error("QR export is available to an authorized owner or manager only.");
  const tables = allTables();
  const available = tables.filter(table => issuedQrUrl(table));
  if (!available.length || (!allowPartial && available.length !== tables.length)) {
    throw new Error("Use your saved QR package to reprint. All table links must be available for a complete export; existing codes have not been changed.");
  }
  return available;
}

function qrCanvasForTable(table) {
  if (!issuedQrUrl(table)) throw new Error("The original QR link is unavailable. Use your saved QR package.");
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 640;
  drawQrCanvas(canvas, issuedQrUrl(table));
  return canvas;
}

function downloadQrPackage({ allowPartial = false } = {}) {
  try {
    const tables = qrTablesForExport(allowPartial);
    const cards = tables.map(table => {
      const canvas = qrCanvasForTable(table);
      return `<article><h2>${escapeHtml(table.name)}</h2><img src="${canvas.toDataURL("image/png")}" alt="QR for ${escapeHtml(table.name)}"><p><a href="${escapeHtml(issuedQrUrl(table))}">${escapeHtml(issuedQrUrl(table))}</a></p></article>`;
    }).join("");
    const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'"><title>${escapeHtml(restaurant().name)} - QR package</title><style>body{font:16px system-ui;max-width:1000px;margin:24px auto;padding:20px}article{break-inside:avoid;border:1px solid #ddd;padding:24px;margin:20px 0;text-align:center}img{width:220px;height:220px}a{overflow-wrap:anywhere}@media print{article{page-break-inside:avoid}}</style></head><body><h1>${escapeHtml(restaurant().name)} - QR package</h1><p>${tables.length} of ${allTables().length} table codes. ${tables.length === allTables().length ? "Complete package." : "Partial package: other tables are not included."}</p><p>Keep this file securely. Open it offline and use your browser Print to reprint these QR cards. Links stay valid until explicitly rotated or revoked.</p>${cards}</body></html>`;
    const href = URL.createObjectURL(new Blob([html], { type: "text/html;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = href;
    link.download = `${(restaurant().slug || "restaurant").replace(/[^a-z0-9-]/gi, "-")}-qr-package-${tables.length}-tables.html`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(href), 10000);
    return true;
  } catch (error) { showOrderToast(error.message, "warning"); return false; }
}

const qrMath = (() => {
  const exp = new Array(512);
  const log = new Array(256);
  let value = 1;
  for (let index = 0; index < 255; index += 1) {
    exp[index] = value;
    log[value] = index;
    value <<= 1;
    if (value & 0x100) value ^= 0x11d;
  }
  for (let index = 255; index < 512; index += 1) exp[index] = exp[index - 255];
  return {
    mul(left, right) {
      if (!left || !right) return 0;
      return exp[log[left] + log[right]];
    },
    exp(index) {
      return exp[index];
    }
  };
})();

function qrBch(value, poly) {
  let shift = bitLength(value) - bitLength(poly);
  while (shift >= 0) {
    value ^= poly << shift;
    shift = bitLength(value) - bitLength(poly);
  }
  return value;
}

function bitLength(value) {
  let length = 0;
  while (value) {
    length += 1;
    value >>>= 1;
  }
  return length;
}

function qrGeneratorPolynomial(degree) {
  let poly = [1];
  for (let index = 0; index < degree; index += 1) {
    const next = new Array(poly.length + 1).fill(0);
    for (let pIndex = 0; pIndex < poly.length; pIndex += 1) {
      next[pIndex] ^= poly[pIndex];
      next[pIndex + 1] ^= qrMath.mul(poly[pIndex], qrMath.exp(index));
    }
    poly = next;
  }
  return poly;
}

function qrErrorCorrection(data, ecCount) {
  const generator = qrGeneratorPolynomial(ecCount);
  const result = [...data, ...new Array(ecCount).fill(0)];
  for (let index = 0; index < data.length; index += 1) {
    const factor = result[index];
    if (!factor) continue;
    for (let gIndex = 0; gIndex < generator.length; gIndex += 1) {
      result[index + gIndex] ^= qrMath.mul(generator[gIndex], factor);
    }
  }
  return result.slice(result.length - ecCount);
}

function qrBytes(text) {
  return [...new TextEncoder().encode(text)];
}

function pushBits(target, value, length) {
  for (let index = length - 1; index >= 0; index -= 1) {
    target.push((value >>> index) & 1);
  }
}

function createQrCode(text) {
  const version = 10;
  const size = version * 4 + 17;
  const dataCodewords = 274;
  const ecCodewords = 18;
  const blocks = [
    { count: 2, data: 68, total: 86 },
    { count: 2, data: 69, total: 87 }
  ];
  const modules = Array.from({ length: size }, () => new Array(size).fill(false));
  const reserved = Array.from({ length: size }, () => new Array(size).fill(false));
  const set = (row, col, dark = false) => {
    if (row < 0 || col < 0 || row >= size || col >= size) return;
    modules[row][col] = dark;
    reserved[row][col] = true;
  };

  drawQrFinder(modules, reserved, 0, 0);
  drawQrFinder(modules, reserved, size - 7, 0);
  drawQrFinder(modules, reserved, 0, size - 7);
  [6, 28, 50].forEach((row) => {
    [6, 28, 50].forEach((col) => {
      if (reserved[row]?.[col]) return;
      drawQrAlignment(modules, reserved, row, col);
    });
  });
  for (let index = 8; index < size - 8; index += 1) {
    set(6, index, index % 2 === 0);
    set(index, 6, index % 2 === 0);
  }
  set(size - 8, 8, true);
  reserveQrFormatAreas(reserved, size);
  reserveQrVersionAreas(reserved, size);

  const data = buildQrData(text, dataCodewords);
  const dataBlocks = [];
  let offset = 0;
  blocks.forEach((block) => {
    for (let index = 0; index < block.count; index += 1) {
      const chunk = data.slice(offset, offset + block.data);
      offset += block.data;
      dataBlocks.push({
        data: chunk,
        ec: qrErrorCorrection(chunk, block.total - block.data)
      });
    }
  });

  const codewords = [];
  for (let index = 0; index < 69; index += 1) {
    dataBlocks.forEach((block) => {
      if (index < block.data.length) codewords.push(block.data[index]);
    });
  }
  for (let index = 0; index < ecCodewords; index += 1) {
    dataBlocks.forEach((block) => codewords.push(block.ec[index]));
  }

  placeQrData(modules, reserved, codewords, 0);
  drawQrFormat(modules, reserved, size, 0);
  drawQrVersion(modules, reserved, size, version);
  return modules;
}

function buildQrData(text, dataCodewords) {
  const bytes = qrBytes(text);
  const bits = [];
  pushBits(bits, 0b0100, 4);
  pushBits(bits, bytes.length, 16);
  bytes.forEach((byte) => pushBits(bits, byte, 8));
  const maxBits = dataCodewords * 8;
  pushBits(bits, 0, Math.min(4, maxBits - bits.length));
  while (bits.length % 8) bits.push(0);
  const words = [];
  for (let index = 0; index < bits.length; index += 8) {
    words.push(bits.slice(index, index + 8).reduce((value, bit) => (value << 1) | bit, 0));
  }
  const pads = [0xec, 0x11];
  let padIndex = 0;
  while (words.length < dataCodewords) {
    words.push(pads[padIndex % 2]);
    padIndex += 1;
  }
  return words;
}

function drawQrFinder(modules, reserved, row, col) {
  for (let y = -1; y <= 7; y += 1) {
    for (let x = -1; x <= 7; x += 1) {
      const r = row + y;
      const c = col + x;
      if (!modules[r] || modules[r][c] === undefined) continue;
      const dark = y >= 0 && y <= 6 && x >= 0 && x <= 6 && (y === 0 || y === 6 || x === 0 || x === 6 || (y >= 2 && y <= 4 && x >= 2 && x <= 4));
      modules[r][c] = dark;
      reserved[r][c] = true;
    }
  }
}

function drawQrAlignment(modules, reserved, row, col) {
  for (let y = -2; y <= 2; y += 1) {
    for (let x = -2; x <= 2; x += 1) {
      const dark = Math.max(Math.abs(x), Math.abs(y)) !== 1;
      modules[row + y][col + x] = dark;
      reserved[row + y][col + x] = true;
    }
  }
}

function reserveQrFormatAreas(reserved, size) {
  for (let index = 0; index < 9; index += 1) {
    reserved[8][index] = true;
    reserved[index][8] = true;
    reserved[8][size - 1 - index] = true;
    reserved[size - 1 - index][8] = true;
  }
}

function reserveQrVersionAreas(reserved, size) {
  for (let row = 0; row < 6; row += 1) {
    for (let col = size - 11; col < size - 8; col += 1) reserved[row][col] = true;
  }
  for (let row = size - 11; row < size - 8; row += 1) {
    for (let col = 0; col < 6; col += 1) reserved[row][col] = true;
  }
}

function placeQrData(modules, reserved, codewords, mask) {
  const size = modules.length;
  const bits = codewords.flatMap((word) => Array.from({ length: 8 }, (_, index) => (word >>> (7 - index)) & 1));
  let bitIndex = 0;
  let upward = true;

  for (let col = size - 1; col > 0; col -= 2) {
    if (col === 6) col -= 1;
    for (let rowIndex = 0; rowIndex < size; rowIndex += 1) {
      const row = upward ? size - 1 - rowIndex : rowIndex;
      for (let offset = 0; offset < 2; offset += 1) {
        const c = col - offset;
        if (reserved[row][c]) continue;
        const maskBit = qrMask(mask, row, c);
        modules[row][c] = Boolean((bits[bitIndex] || 0) ^ maskBit);
        bitIndex += 1;
      }
    }
    upward = !upward;
  }
}

function qrMask(mask, row, col) {
  if (mask === 0) return (row + col) % 2 === 0 ? 1 : 0;
  return 0;
}

function drawQrFormat(modules, reserved, size, mask) {
  const ecLevel = 1;
  const data = (ecLevel << 3) | mask;
  const bits = ((data << 10) | qrBch(data << 10, 0x537)) ^ 0x5412;
  const set = (row, col, index) => {
    modules[row][col] = Boolean((bits >>> index) & 1);
    reserved[row][col] = true;
  };
  for (let index = 0; index < 15; index += 1) {
    if (index < 6) set(index, 8, index);
    else if (index < 8) set(index + 1, 8, index);
    else set(size - 15 + index, 8, index);

    if (index < 8) set(8, size - index - 1, index);
    else if (index < 9) set(8, 7, index);
    else set(8, 15 - index - 1, index);
  }
  modules[size - 8][8] = true;
  reserved[size - 8][8] = true;
}

function drawQrVersion(modules, reserved, size, version) {
  const bits = (version << 12) | qrBch(version << 12, 0x1f25);
  for (let index = 0; index < 18; index += 1) {
    const dark = Boolean((bits >>> index) & 1);
    const rowA = Math.floor(index / 3);
    const colA = (index % 3) + size - 11;
    const rowB = (index % 3) + size - 11;
    const colB = Math.floor(index / 3);
    modules[rowA][colA] = dark;
    reserved[rowA][colA] = true;
    modules[rowB][colB] = dark;
    reserved[rowB][colB] = true;
  }
}

function drawQrCanvas(canvas, text) {
  if (typeof window.qrcode !== "function") {
    throw new Error("QR generator failed to load. Please refresh and try again.");
  }

  // qrcode-generator selects the smallest valid QR version automatically.
  // Level M plus a four-module quiet zone is reliable for screen, PNG and print.
  const qr = window.qrcode(0, "M");
  qr.addData(text, "Byte");
  qr.make();

  const size = qr.getModuleCount();
  const quietZone = 4;
  const scale = Math.max(1, Math.floor(canvas.width / (size + quietZone * 2)));
  const qrSize = scale * (size + quietZone * 2);
  const offset = Math.floor((canvas.width - qrSize) / 2) + scale * quietZone;
  const context = canvas.getContext("2d");
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = "#111111";
  for (let row = 0; row < size; row += 1) {
    for (let col = 0; col < size; col += 1) {
      if (qr.isDark(row, col)) context.fillRect(offset + col * scale, offset + row * scale, scale, scale);
    }
  }
}

function staffCanAccess(view) {
  const allowedRoles = STAFF_VIEW_ROLES[view];
  return !allowedRoles || Boolean(staffUser && allowedRoles.includes(staffUser.role));
}

function setStaffAuthError(message = "") {
  const error = document.getElementById("staffAuthError");
  error.textContent = message;
  error.classList.toggle("hidden", !message);
}

function openStaffLogin(view = "") {
  pendingStaffView = view || pendingStaffView;
  setStaffAuthError("");
  document.getElementById("staffAuthModal").classList.remove("hidden");
  window.setTimeout(() => document.getElementById("staffEmail").focus(), 0);
}

function closeStaffLogin() {
  document.getElementById("staffAuthModal").classList.add("hidden");
  document.getElementById("staffPassword").value = "";
  setStaffAuthError("");
}

function renderStaffSession() {
  const loginButton = document.getElementById("staffLoginButton");
  const identity = document.getElementById("staffIdentity");
  const tabs = document.querySelector(".tabs");
  loginButton.classList.toggle("hidden", Boolean(staffUser));
  document.getElementById("ownerSignupButton")?.classList.toggle("hidden", Boolean(staffUser));
  identity.classList.toggle("hidden", !staffUser);
  document.getElementById("soundToggle").classList.toggle("hidden", !staffUser);
  document.getElementById("printBillTop").classList.toggle("hidden", !staffUser);
  document.getElementById("cloudSyncCluster").classList.toggle("hidden", !staffUser);
  renderSoundToggle();
  document.body.dataset.staffRole = staffUser?.role || "customer";
  tabs.classList.toggle("customer-tabs-only", !staffUser);

  if (staffUser) {
    document.getElementById("staffName").textContent = staffUser.displayName || staffUser.email.split("@")[0];
    document.getElementById("staffRole").textContent = STAFF_ROLE_LABELS[staffUser.role] || staffUser.role;
  }

  document.querySelectorAll(".tab[data-view]").forEach((tab) => {
    const view = tab.dataset.view;
    const protectedView = Boolean(STAFF_VIEW_ROLES[view]);
    const hiddenForSession = protectedView && (!staffUser || !staffCanAccess(view));
    tab.classList.toggle("hidden", hiddenForSession);
    tab.disabled = false;
    tab.title = "";
  });
}

function cloudSyncSummary() {
  const cloudOrders = state.orders.filter((order) => order.cloudId);
  const time = lastCloudSyncAt ? timeLabel(lastCloudSyncAt) : "never";
  const prefix = `Last sync ${time}`;
  if (!canRecordAuthoritativePayment() || (typeof activeView !== "undefined" && activeView === "kitchen")) {
    const active = cloudOrders.filter(order => ["New", "Preparing", "Ready"].includes(order.status));
    return `${prefix} · ${active.length} active · ${cloudOrders.length} total`;
  }
  // Other tables may not have hydrated balances. Never count an unverified
  // Served order as an open bill just because service has ended.
  const scoped = cloudOrders.some(order => order.status !== "Cancelled" && order.financialSyncUnavailable);
  const orders = scoped ? cloudOrders.filter(order => order.tableId === selectedFrontTableId) : cloudOrders;
  if (orders.some(order => order.status !== "Cancelled" && order.financialSyncUnavailable)) return prefix;
  const open = orders.filter(order => order.status !== "Cancelled"
    && (order.confirmedPayment?.paymentStatus !== "paid" || order.paymentAttempt));
  return `${prefix} · ${open.length} open${scoped ? " at selected table" : ""} · ${cloudOrders.length} total`;
}

function setCloudSyncStatus(kind, label, detail = "") {
  const status = document.getElementById("cloudSyncStatus");
  const cluster = document.getElementById("cloudSyncCluster");
  const detailNode = document.getElementById("cloudSyncDetail");
  status.textContent = label;
  status.className = `status-pill sync-status ${kind}`;
  if (detailNode) detailNode.textContent = detail || cloudSyncSummary();
  if (cluster) cluster.classList.toggle("hidden", !staffUser);
}

function showOrderToast(message, kind = "success") {
  let toast = document.getElementById("orderToast");
  if (!toast) {
    toast = document.createElement("div");
    toast.id = "orderToast";
    toast.setAttribute("role", "status");
    toast.setAttribute("aria-live", "polite");
    document.body.appendChild(toast);
  }
  window.clearTimeout(orderToastTimer);
  toast.textContent = message;
  toast.className = `order-toast ${kind}`;
  orderToastTimer = window.setTimeout(() => toast.classList.add("hidden"), 4500);
}

function closeOrderSuccessModal() {
  document.getElementById("orderSuccessModal")?.remove();
}

function showOrderSuccessModal(order) {
  const table = allTables().find((entry) => entry.id === order.tableId);
  const itemCount = order.items.reduce((sum, item) => sum + item.quantity, 0);
  closeOrderSuccessModal();

  const modal = document.createElement("div");
  modal.id = "orderSuccessModal";
  modal.className = "modal-backdrop";
  modal.setAttribute("role", "dialog");
  modal.setAttribute("aria-modal", "true");
  modal.innerHTML = `
    <section class="order-success-dialog" aria-labelledby="orderSuccessTitle">
      <div class="success-mark">OK</div>
      <p class="eyebrow">Sent to kitchen</p>
      <h2 id="orderSuccessTitle">Order #${escapeHtml(order.number)}</h2>
      <p class="muted">${escapeHtml(table?.name || "Table")} - ${itemCount} item${itemCount === 1 ? "" : "s"} - ${customerOrderAmount(order)}</p>
      <div class="order-success-actions">
        <button class="submit-button" id="viewOrderStatus" type="button">View order status</button>
        <button class="ghost-button" id="orderSuccessOk" type="button">Continue ordering</button>
      </div>
    </section>
  `;

  document.body.appendChild(modal);
  document.getElementById("viewOrderStatus").focus();
  document.getElementById("viewOrderStatus").addEventListener("click", () => {
    closeOrderSuccessModal();
    scrollToCustomerOrderStatus();
  });
  document.getElementById("orderSuccessOk").addEventListener("click", closeOrderSuccessModal);
  modal.addEventListener("click", (event) => {
    if (event.target.id === "orderSuccessModal") closeOrderSuccessModal();
  });
}

function kitchenOrderAlertKey(order) {
  return order.cloudId || order.id;
}

function clearKitchenNewOrderAlert() {
  window.clearTimeout(kitchenAlertTimer);
  kitchenAlertTimer = null;
  highlightedKitchenOrderIds = new Set();
  const alert = document.getElementById("kitchenAlert");
  if (alert) {
    alert.classList.add("hidden");
    alert.innerHTML = "";
  }
  renderKitchen();
}

function showKitchenNewOrderAlert(orders) {
  if (!orders.length) return;
  const alert = document.getElementById("kitchenAlert");
  const tableNames = orders
    .map((order) => allTables().find((table) => table.id === order.tableId)?.name || "Table")
    .filter(Boolean);
  const summary = [...new Set(tableNames)].slice(0, 3).join(", ");

  orders.forEach((order) => highlightedKitchenOrderIds.add(kitchenOrderAlertKey(order)));
  if (alert) {
    alert.classList.remove("hidden");
    alert.innerHTML = `
      <div>
        <strong>New order just arrived</strong>
        <p>${orders.length} new order${orders.length === 1 ? "" : "s"}${summary ? ` - ${escapeHtml(summary)}` : ""}</p>
      </div>
      <button class="ghost-button" id="dismissKitchenAlert" type="button">Dismiss</button>
    `;
    document.getElementById("dismissKitchenAlert").addEventListener("click", clearKitchenNewOrderAlert);
  }

  window.clearTimeout(kitchenAlertTimer);
  kitchenAlertTimer = window.setTimeout(clearKitchenNewOrderAlert, 12000);
  renderKitchen();
}

function cloudOrderToLocal(row) {
  const relatedTable = Array.isArray(row.tables) ? row.tables[0] : row.tables;
  const table = allTables().find((entry) => entry.cloudId === row.table_id || entry.id === relatedTable?.local_id);
  const statusFromDatabase = { new: "New", preparing: "Preparing", ready: "Ready", completed: "Served", cancelled: "Cancelled" };
  return {
    id: row.local_id || `cloud_${row.id}`,
    cloudId: row.id,
    number: row.order_number,
    tableId: relatedTable?.local_id || table?.id || row.table_id,
    // Legacy timestamps are not proof of an authoritative ledger payment.
    status: statusFromDatabase[row.status] || row.status,
    customerName: row.customer_name || "",
    note: row.note || "",
    createdAt: row.created_at,
    createdLabel: dateLabel(row.created_at),
    servedAt: row.served_at || null,
    closedAt: row.closed_at || null,
    subtotal: Number(row.subtotal) || 0,
    tax: Number(row.tax) || 0,
    total: Number(row.total) || 0,
    payment: row.payment_method ? { method: row.payment_method, paidAt: row.paid_at || row.closed_at || null } : null,
    cloudStatus: "synced",
    items: (row.order_items || []).map((item) => ({
      itemId: item.menu_item_id || "",
      menuItemCloudId: item.menu_item_id || null,
      name: item.item_name || item.name_snapshot,
      price: Number(item.price ?? item.unit_price) || 0,
      basePrice: Number(item.price ?? item.base_price) || 0,
      quantity: Number(item.quantity) || 0,
      options: Array.isArray(item.options) ? item.options : []
    }))
  };
}

async function syncCloudOrders({ notify = true, allowDuringPayment = false, paymentOrderIds = null } = {}) {
  if (!staffUser?.restaurantId || cloudSyncBusy || (paymentSubmissionInProgress && !allowDuringPayment)) return false;
  const paymentContext = paymentFinancialContext;
  if (!paymentContextIsCurrent(paymentContext)) return false;
  const paymentGeneration = paymentSubmissionGeneration;
  const syncRevision = paymentContext.syncRevision = (paymentContext.syncRevision || 0) + 1;
  cloudSyncBusy = true;
  setCloudSyncStatus("syncing", "Syncing");

  try {
    const rows = await window.TableOrderCloud.loadOrders(paymentContext.restaurantId, { kitchenOnly: staffUser.role === "kitchen" });
    // Discard reads started before a payment; they may contain pre-payment state.
    if (!paymentContextIsCurrent(paymentContext) || (!allowDuringPayment && paymentSubmissionInProgress) || paymentGeneration !== paymentSubmissionGeneration) return false;
    // Operational rows alone never prove a current balance, including on a
    // table rendered before its first financial refresh completes.
    const cloudOrders = rows.map((row) => ({ ...cloudOrderToLocal(row), financialSyncUnavailable: true }));
    // Hydrate the active Front Desk table, unresolved retries, and explicit
    // payment targets. Failed summaries must block payment without discarding
    // independently verified Kitchen and Front Desk operational updates.
    const requestedPaymentOrderIds = paymentOrderIds instanceof Set
      ? paymentOrderIds
      : new Set(Array.isArray(paymentOrderIds) ? paymentOrderIds : []);
    const paymentOrders = canRecordAuthoritativePayment()
      ? cloudOrders.filter((order) => requestedPaymentOrderIds.has(order.cloudId)
        || order.tableId === selectedFrontTableId
        || paymentContext.records[order.cloudId]?.paymentAttempt)
      : [];
    const paymentBatches = [];
    for (let offset = 0; offset < paymentOrders.length; offset += 100) paymentBatches.push(paymentOrders.slice(offset, offset + 100));
    const previousByCloudId = new Map(state.orders.filter((order) => order.cloudId).map((order) => [order.cloudId, order]));
    const trackedByCloudId = new Set(state.orders.filter((order) => order.customerTracked && order.cloudId).map((order) => order.cloudId));
    cloudOrders.forEach((order) => {
      restoreOrderFinancialState(order, paymentContext);
      if (trackedByCloudId.has(order.cloudId)) order.customerTracked = true;
      const previous = previousByCloudId.get(order.cloudId);
      if (previous?.paymentAttempt) {
        order.paymentAttempt = previous.paymentAttempt;
        // A method/timestamp projection does not confirm this UUID. Allow replay.
        if (order.status === "Paid") order.status = previous.status;
      }
      if (previous?.confirmedPayment) {
        // A failed persistence write may leave the just-confirmed UUID on disk.
        // Do not remove a distinct newer partial-payment attempt.
        if (!previous.paymentAttempt && order.paymentAttempt?.idempotencyKey === previous.confirmedPayment.idempotencyKey) {
          delete order.paymentAttempt;
        }
      }
    });
    const cloudIds = new Set(cloudOrders.map((order) => order.cloudId));
    const localOnlyOrders = state.orders.filter((order) => {
      if (order.paymentAttempt || order.confirmedPayment) {
        return order.paymentRestaurantId === paymentContext.restaurantId && !cloudIds.has(order.cloudId);
      }
      return !order.cloudId || (!cloudIds.has(order.cloudId)
        && (order.cloudStatus === "local" || (!isAuthenticatedDashboardRoute() && order.customerTracked)));
    });
    const newOrders = cloudSyncInitialized
      ? cloudOrders.filter((order) => order.status === "New" && !knownCloudOrderIds.has(order.cloudId))
      : [];

    state.orders = [...cloudOrders, ...localOnlyOrders].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    knownCloudOrderIds = cloudIds;
    cloudSyncInitialized = true;
    lastCloudSyncAt = new Date();
    saveState();
    renderKitchen();
    renderFrontDesk();
    renderReports();
    setCloudSyncStatus(paymentBatches.length ? "warning" : "live",
      paymentBatches.length ? "Orders live · verifying payments" : "Live",
      paymentBatches.length ? "Orders updated. Payment actions remain blocked until balances can be verified." : cloudSyncSummary());

    if (notify && newOrders.length) {
      showKitchenNewOrderAlert(newOrders);
      if (soundEnabled) {
        playKitchenChime().catch(() => setSoundEnabled(false));
      }
    }
    // Financial transport must never hold the operational polling fence.
    // Share pending batch reads across polls instead of issuing duplicates.
    cloudSyncBusy = false;
    const summaryRequests = paymentContext.summaryRequests ||= new Map();
    const summaryGroups = await Promise.allSettled(paymentBatches.map((batch) => {
      const ids = batch.map((order) => order.cloudId).sort();
      const key = `${paymentGeneration}:${ids.join(",")}`;
      if (!summaryRequests.has(key)) {
        const pending = Promise.resolve().then(() =>
          window.TableOrderCloud.getAuthoritativeOrderPaymentSummaries(ids, paymentContext.restaurantId))
          .finally(() => { summaryRequests.delete(key); });
        summaryRequests.set(key, pending);
      }
      return summaryRequests.get(key);
    }));
    // A newer operational poll, payment or session owns the state now.
    if (!paymentContextIsCurrent(paymentContext) || paymentContext.syncRevision !== syncRevision
        || (!allowDuringPayment && paymentSubmissionInProgress) || paymentGeneration !== paymentSubmissionGeneration) return false;
    let financialSyncFailed = false;
    paymentBatches.forEach((batch, index) => {
      const result = summaryGroups[index];
      try {
        if (result.status === "rejected") throw result.reason;
        applyAuthoritativePaymentSummaries(batch, result.value, paymentContext);
        batch.forEach((order) => { order.financialSyncUnavailable = false; });
      } catch (error) {
        financialSyncFailed = true;
        batch.forEach((order) => {
          order.financialSyncUnavailable = true;
          order.payment = null;
          delete order.confirmedPayment;
          delete order.authoritativePaymentSummary;
        });
        console.warn("Payment balance refresh paused:", error.message);
      }
    });
    saveState();
    renderFrontDesk();
    setCloudSyncStatus(financialSyncFailed ? "warning" : "live",
      financialSyncFailed ? "Orders live · payment sync unavailable" : "Live",
      financialSyncFailed ? "Orders updated. Payment actions remain blocked until balances can be verified." : cloudSyncSummary());
    return !financialSyncFailed;
  } catch (error) {
    if (!paymentContextIsCurrent(paymentContext)) return false;
    setCloudSyncStatus("offline", "Offline", `Sync failed · ${error.message}`);
    console.warn("Cloud order sync paused:", error.message);
    return false;
  } finally {
    if (paymentContextIsCurrent(paymentContext) && paymentContext.syncRevision === syncRevision) cloudSyncBusy = false;
  }
}

function startCloudOrderSync() {
  beginPaymentFinancialSession(staffUser);
  window.clearInterval(cloudSyncTimer);
  cloudSyncInitialized = false;
  knownCloudOrderIds = new Set();
  syncCloudOrders({ notify: false });
  cloudSyncTimer = window.setInterval(syncCloudOrders, 3000);
}

function stopCloudOrderSync() {
  window.clearInterval(cloudSyncTimer);
  cloudSyncTimer = null;
  cloudSyncBusy = false;
  cloudSyncInitialized = false;
  knownCloudOrderIds = new Set();
  lastCloudSyncAt = null;
  paymentFinancialContext = null;
  paymentSubmissionInProgress = false;
  paymentSubmissionGeneration++;
  state.orders = preservedCustomerOrders();
  setCloudSyncStatus("offline", "Offline", "Not syncing");
}

async function handleStaffLogin(event) {
  event.preventDefault();
  const submit = document.getElementById("staffLoginSubmit");
  const username = document.getElementById("staffEmail").value.trim();
  const password = document.getElementById("staffPassword").value;
  submit.disabled = true;
  submit.textContent = "Logging in...";
  setStaffAuthError("");
  clearIssuedQrSessionState();

  try {
    await window.TableOrderCloud.signInWithPassword(username, password);
    staffUser = await window.TableOrderCloud.getStaffProfile();
    const destination = pendingStaffView && staffCanAccess(pendingStaffView) ? pendingStaffView : "customer";
    pendingStaffView = "";
    closeStaffLogin();
    renderStaffSession();
    startCloudOrderSync();
    setView(destination);
  } catch (error) {
    staffUser = null;
    await window.TableOrderCloud.signOut().catch(() => {});
    const message = /invalid login credentials|username or password/i.test(error.message)
      ? "Username or password is incorrect."
      : error.message;
    setStaffAuthError(message);
  } finally {
    submit.disabled = false;
    submit.textContent = "Log In";
  }
}

async function handleStaffLogout() {
  if (staffLogoutPending) return;
  if ((pendingQrExport || qrIssuanceBusy) && !window.confirm("Leave before saving your QR package? Unsaved original links cannot be retrieved after leaving this session.")) return;
  const dashboardLogout = isAuthenticatedDashboardRoute();
  stopCloudOrderSync();
  clearIssuedQrSessionState();
  staffUser = null;
  platformUser = null;
  platformRestaurants = [];
  onboardingRestaurant = null;
  onboardingMenuItems = [];
  pendingStaffView = "";
  renderStaffSession();
  setView("customer");
  staffLogoutPending = true;
  let generation;
  try {
    const logout = window.TableOrderCloud.signOut().catch(() => {});
    generation = qrSessionGeneration;
    await logout;
  } finally { staffLogoutPending = false; }
  if (!dashboardLogout || generation !== qrSessionGeneration) return;
  const session = await window.TableOrderCloud.getSession().catch(() => undefined);
  if (session === null && generation === qrSessionGeneration) window.location.replace("/login");
}

async function initializeStaffAuth() {
  if (!window.TableOrderCloud?.getStaffProfile) return;
  const generation = qrSessionGeneration;
  const initialPath = window.location?.pathname;
  try {
    const profile = await window.TableOrderCloud.getStaffProfile();
    if (generation !== qrSessionGeneration) return;
    staffUser = profile;
  } catch (error) {
    if (generation !== qrSessionGeneration) return;
    staffUser = null;
    console.warn("Staff access could not be initialized:", error.message);
  }
  renderStaffSession();
  if (staffUser) {
    startCloudOrderSync();
    if (window.location?.pathname !== initialPath) return;
    if (APP_ROUTE.area === "kitchen") setView("kitchen", { updateUrl: false });
    else if (["dashboard", "frontdesk", "reports", "setup"].includes(APP_ROUTE.area)) setView(APP_ROUTE.area === "dashboard" ? "setup" : APP_ROUTE.area, { updateUrl: false });
  }
}

function setView(view, options = {}) {
  if (!staffCanAccess(view)) {
    if (!staffUser) openStaffLogin(view);
    return false;
  }
  clearPrintContent();
  activeView = view;
  document.querySelectorAll(".tab").forEach((tab) => {
    tab.classList.toggle("active", tab.dataset.view === view);
  });
  document.querySelectorAll(".view").forEach((panel) => {
    panel.classList.toggle("active-view", panel.id === view);
  });
  render();
  if (view === "setup" && staffUser && ["owner", "manager", "platform_admin"].includes(staffUser.role)) {
    loadRestaurantTeam();
  }
  if (view === "reports" && staffUser && ["owner", "manager", "platform_admin"].includes(staffUser.role)) {
    window.setTimeout(() => loadReports({ refreshDashboard: true }), 0);
  }
  if (staffUser && options.updateUrl !== false && STAFF_VIEW_ROLES[view]) {
    const routeName = view === "setup" ? "dashboard" : view;
    window.history.pushState({}, "", `/dashboard/${encodeURIComponent(staffUser.restaurantSlug || restaurant().slug)}/${routeName}`);
  }
  return true;
}

function renderTabs() {
  document.querySelectorAll(".tab").forEach((tab) => {
    tab.addEventListener("click", () => setView(tab.dataset.view));
  });
}

function renderTablePicker() {
  const picker = document.getElementById("tablePicker");
  picker.innerHTML = allTables().map((table) => `<option value="${table.id}">${escapeHtml(table.name)}</option>`).join("");

  if (lockedTableToken) {
    const lockedTable = applyLockedTableSelection();
    picker.classList.add("hidden");
    picker.disabled = true;
    document.getElementById("customerTableName").textContent = lockedTable ? lockedTable.name : (state.tableLoadError || "Loading table...");
    return;
  }

  picker.classList.remove("hidden");
  picker.disabled = false;
  if (!allTables().some((table) => table.id === selectedTableId)) selectedTableId = allTables()[0]?.id || "";
  picker.value = selectedTableId;
  picker.onchange = (event) => {
    selectedTableId = event.target.value;
    selectedFrontTableId = selectedTableId;
    saveState();
    render();
  };
  document.getElementById("customerTableName").textContent = currentTable()?.name || "Link unavailable";
}

function renderCategories() {
  const row = document.getElementById("categoryRow");
  const categories = menuCategories();
  if (!categories.includes(activeCategory)) activeCategory = "All";
  row.innerHTML = categories
    .map(
      (category) =>
        `<button class="category-button ${category === activeCategory ? "active" : ""}" data-category="${escapeHtml(category)}">${escapeHtml(category)}</button>`
    )
    .join("");

  row.querySelectorAll("button").forEach((button) => {
    button.addEventListener("click", () => {
      activeCategory = button.dataset.category;
      row.querySelectorAll("button").forEach((categoryButton) => {
        categoryButton.classList.toggle("active", categoryButton.dataset.category === activeCategory);
      });
      renderMenu();
    });
  });
}

function renderMenu() {
  const grid = document.getElementById("menuGrid");
  if (isAuthenticatedDashboardRoute() && dashboardCatalogueState !== "ready") {
    grid.innerHTML = `<div class="empty-state">${dashboardCatalogueState === "loading" ? "Dashboard catalogue loading…" : "Dashboard catalogue unavailable. Reload to try the authenticated restaurant catalogue again."}</div>`;
    return;
  }
  const profile = restaurant();
  const items = allMenuItems().filter((item) => activeCategory === "All" || item.category === activeCategory);
  grid.innerHTML = items
    .map((item) => {
      const soldOut = itemSoldOut(item);
      const tags = item.tags
        .map((tag) => `<span class="tag ${tag === "Hot" ? "hot" : tag === "Chef" ? "soft" : ""}">${escapeHtml(tag)}</span>`)
        .join("");
      const optionLabel = item.optionTemplate && item.optionTemplate !== "none" ? `<span class="tag soft">${escapeHtml(optionTemplateLabel(item.optionTemplate))}</span>` : "";
      const photoUrl = normalizePhotoUrl(item.photoData || (profile.slug === "sake-street" ? sakeStreetMenuPhotoUrl(item.name) : ""));
      const photo = photoUrl
        ? `<div class="food-photo custom-photo" style="background-image: url('${escapeHtml(photoUrl)}')" role="img" aria-label="${escapeHtml(item.name)}"></div>`
        : `<div class="food-photo ${item.photo}" role="img" aria-label="${escapeHtml(item.name)}"></div>`;
      return `
        <article class="menu-card ${soldOut ? "soldout" : ""}">
          ${photo}
          <div class="menu-body">
            <div class="menu-meta">
              <h3>${escapeHtml(item.name)}</h3>
            </div>
            <p class="menu-category">${escapeHtml(item.category)}</p>
            <p class="menu-desc">${escapeHtml(item.description)}</p>
            <div class="tag-row">${tags}${optionLabel}</div>
          </div>
          <div class="menu-buy"><strong>${money(item.price)}</strong><button aria-label="Add ${escapeHtml(item.name)}" data-add="${item.id}" ${soldOut || !profile.isOpen ? "disabled" : ""}>${soldOut ? "×" : profile.isOpen ? "+" : "—"}</button></div>
        </article>
      `;
    })
    .join("");

  grid.querySelectorAll("[data-add]").forEach((button) => {
    button.addEventListener("click", () => {
      const id = button.dataset.add;
      const item = itemById(id);
      if (modifierGroupsForItem(item).length) {
        openOptionModal(id);
      } else {
        addToCart(id);
      }
    });
  });
}

function renderAlsoOrdered() {
  const panel = document.getElementById("alsoOrdered");
  if (!panel) return;
  const orderedCounts = new Map();
  state.orders.forEach((order) => (order.items || []).forEach((line) => {
    orderedCounts.set(line.itemId, (orderedCounts.get(line.itemId) || 0) + Number(line.quantity || 0));
  }));
  const picks = allMenuItems()
    .filter((item) => !itemSoldOut(item))
    .sort((left, right) => (orderedCounts.get(right.id) || 0) - (orderedCounts.get(left.id) || 0) || left.name.localeCompare(right.name))
    .slice(0, 3);
  if (!picks.length) {
    panel.innerHTML = "";
    return;
  }
  panel.innerHTML = `<div class="also-ordered-heading"><div><p class="eyebrow">A little extra</p><h2>Customers also ordered</h2></div></div><div class="also-ordered-list">${picks.map((item) => `<button class="also-ordered-item" type="button" data-recommendation="${escapeHtml(item.id)}"><span><strong>${escapeHtml(item.name)}</strong><small>${escapeHtml(item.category)}</small></span><b>${money(item.price)} +</b></button>`).join("")}</div>`;
  panel.querySelectorAll("[data-recommendation]").forEach((button) => {
    button.addEventListener("click", () => {
      const item = itemById(button.dataset.recommendation);
      if (!item) return;
      if (modifierGroupsForItem(item).length) openOptionModal(item.id);
      else addToCart(item.id);
    });
  });
}

function renderCart() {
  const list = document.getElementById("cartList");
  const profile = restaurant();
  const entries = cartEntries();
  const awaitingDraft = isCanonicalPublicOrderRoute() && !publicOrderDraftRestored;
  const cartLocked = awaitingDraft || (isCanonicalPublicOrderRoute() && Boolean(state.publicOrderPendingSubmission || publicOrderSubmissionInProgress));
  const pendingMessage = state.publicOrderPendingSubmission
    ? '<p class="muted" role="status">Waiting to confirm your original order. Retry confirmation before changing the cart or placing another order.</p>' : '';
  if (awaitingDraft && profile.cloudId) {
    list.innerHTML = '<p class="empty-state" role="status">Your saved cart is unavailable. Allow browser storage and reload this tab. Ask staff if you already tried to order.</p>';
  } else if (!entries.length) {
    list.innerHTML = `<div class="empty-state">Cart is empty.</div>`;
  } else {
    list.innerHTML = entries
      .map(
        ({ item, quantity, lineId, options, unitPrice }) => `
          <div class="cart-item">
            <div>
              <strong>${escapeHtml(item.name)}</strong>
              <p class="muted">${optionSummary(options) || "No options"}</p>
              <p class="muted">${money(unitPrice)} each</p>
            </div>
            <div class="qty-controls" aria-label="Quantity controls">
              <button data-dec="${lineId}" ${cartLocked ? "disabled" : ""}>-</button>
              <span>${quantity}</span>
              <button data-inc="${lineId}" ${cartLocked ? "disabled" : ""}>+</button>
            </div>
          </div>
        `
      )
      .join("");
  }
  if (pendingMessage) list.innerHTML = pendingMessage + list.innerHTML;

  document.getElementById("cartSubtotal").textContent = money(cartSubtotal());
  document.getElementById("cartGst").textContent = money(cartTax());
  document.getElementById("cartTotal").textContent = money(cartTotal());
  document.getElementById("clearCart").disabled = cartLocked;
  document.getElementById("orderNote").readOnly = cartLocked;
  document.getElementById("submitOrder").disabled = awaitingDraft || publicOrderSubmissionInProgress || (!profile.isOpen && !state.publicOrderPendingSubmission) || !entries.length;
  document.getElementById("submitOrder").textContent = state.publicOrderPendingSubmission ? "Retry order confirmation" : state.tableLoadError ? "Ordering unavailable" : profile.isOpen ? "Review Order" : "Ordering Closed";
  renderMobileCustomerControls(entries);
  renderOrderConfirmation();
  list.querySelectorAll("[data-inc]").forEach((button) => {
    button.addEventListener("click", () => {
      if (isCanonicalPublicOrderRoute() && (state.publicOrderPendingSubmission || publicOrderSubmissionInProgress)) return;
      normalizeCart();
      lastConfirmedOrderId = "";
      const line = state.cart.find((entry) => entry.id === button.dataset.inc);
      if (line) line.quantity += 1;
      saveState();
      renderCart();
    });
  });
  list.querySelectorAll("[data-dec]").forEach((button) => {
    button.addEventListener("click", () => {
      if (isCanonicalPublicOrderRoute() && (state.publicOrderPendingSubmission || publicOrderSubmissionInProgress)) return;
      normalizeCart();
      lastConfirmedOrderId = "";
      const line = state.cart.find((entry) => entry.id === button.dataset.dec);
      if (line) line.quantity -= 1;
      state.cart = state.cart.filter((entry) => entry.quantity > 0);
      saveState();
      renderCart();
    });
  });
}

function renderOrderConfirmation() {
  const panel = document.getElementById("orderConfirmation");
  const order = state.orders.find((entry) => entry.id === lastConfirmedOrderId);
  if (!order || order.cloudStatus !== "synced") {
    panel.classList.add("hidden");
    panel.innerHTML = "";
    return;
  }

  const table = allTables().find((entry) => entry.id === order.tableId);
  const itemCount = order.items.reduce((sum, item) => sum + item.quantity, 0);
  panel.classList.remove("hidden");
  panel.innerHTML = `
    <div class="confirmation-mark">Sent</div>
    <div>
      <p class="eyebrow">Order confirmed</p>
      <h3>Order #${escapeHtml(order.number)}</h3>
      <p class="muted">${escapeHtml(table?.name || "Table")} - ${itemCount} item${itemCount === 1 ? "" : "s"} - ${customerOrderAmount(order)}</p>
    </div>
    <button class="primary-button" id="trackConfirmedOrder" type="button">View order status</button>
    <button class="ghost-button" id="continueOrdering" type="button">OK / Continue ordering</button>
  `;

  document.getElementById("trackConfirmedOrder").addEventListener("click", scrollToCustomerOrderStatus);
  document.getElementById("continueOrdering").addEventListener("click", () => {
    lastConfirmedOrderId = "";
    renderCart();
    document.getElementById("categoryRow").scrollIntoView({ behavior: "smooth", block: "start" });
  });
}

function closeReviewOrder() {
  const dialog = document.getElementById("reviewOrderModal");
  dialog.close();
  dialog.classList.add("hidden");
}

function renderReviewOrder(entries, note) {
  document.getElementById("reviewOrderItems").innerHTML = entries
    .map(({ item, quantity, options, unitPrice }) => `
      <div class="cart-item">
        <div>
          <strong>${escapeHtml(item.name)}</strong>
          <p class="muted">${escapeHtml(optionSummary(options) || "No options")}</p>
          <p class="muted">${quantity} × ${money(unitPrice)}</p>
        </div>
        <strong>${money(unitPrice * quantity)}</strong>
      </div>
    `)
    .join("");
  document.getElementById("reviewOrderNote").textContent = note ? `Order note: ${note}` : "No order note.";
  document.getElementById("reviewOrderSubtotal").textContent = money(cartSubtotal());
  document.getElementById("reviewOrderGst").textContent = money(cartTax());
  document.getElementById("reviewOrderTotal").textContent = money(cartTotal());
}

function openReviewOrder() {
  if (!isCanonicalPublicOrderRoute()) {
    showOrderToast("Scan the current table QR code to order. Ask staff for a valid QR code; your cart has been kept.", "warning");
    return;
  }
  if (!restaurant().isOpen && !state.publicOrderPendingSubmission) return;
  const entries = cartEntries();
  if (!entries.length) return;
  const note = state.publicOrderPendingSubmission?.note ?? document.getElementById("orderNote").value.trim();
  renderReviewOrder(entries, note);
  const dialog = document.getElementById("reviewOrderModal");
  dialog.classList.remove("hidden");
  dialog.showModal();
}

function trackedCustomerOrders() {
  const cutoff = Date.now() - 24 * 60 * 60 * 1000;
  const orders = state.orders
    .filter(
      (order) =>
        order.customerTracked &&
        order.tableId === selectedTableId &&
        new Date(order.createdAt).getTime() > cutoff
    );
  return currentDiningOrders(orders);
}

// Only include this tab's tracked orders. A new round after the entire
// preceding bill was settled starts a new visit, even after a page reload.
function currentDiningOrders(orders) {
  // Older clients did not persist proof of submission. Their kitchen cards
  // must never enter the totals of a new, verifiable visit.
  const scoped = orders.some(o => o.idempotencyKey) ? orders.filter(o => o.idempotencyKey) : orders;
  const unique = [...new Map(scoped.map(o => [o.cloudId || o.id, o])).values()];
  const visit = [];
  let closedAt = 0;
  for (const order of unique.sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt))) {
    if (closedAt && Date.parse(order.createdAt) > closedAt) {
      visit.length = 0;
      closedAt = 0;
    }
    visit.push(order);
    if (order.status === "Cancelled") continue;
    // A stored timestamp can separate visits but can never certify payment.
    const end = order.receipt?.settledAt || order.visitEnd;
    closedAt = end ? Math.max(closedAt, end) : Infinity;
  }
  return visit.reverse();
}

function customerSessionSummary(orders) {
  const bill = orders.filter(order => order.status !== "Cancelled");
  if (!bill.length) return "";
  const reliable = bill.every(o => !o.customerAmountsPending && !o.customerStatusError);
  const verified = reliable && bill.every(o => o.receipt);
  const cents = bill.reduce((sum, o) => sum + Math.round(orderTotal(o) * 100), 0);
  const paid = verified ? bill.reduce((sum, o) => sum + o.receipt.paid, 0) : 0;
  const label = !verified ? "Check with staff" : paid === cents && cents > 0 ? "Paid" : paid ? "Partially paid" : "Unpaid";
  return `<section class="customer-session-summary" aria-label="Your orders on this device">
    <div><span>Your orders on this device</span><strong>${reliable ? money(cents / 100) : "Updating…"}</strong></div>
    <div><span>Payment status</span><strong>${label}</strong></div>
    ${verified ? `<div><span>Remaining for these orders</span><strong>${money((cents - paid) / 100)}</strong></div>` : ""}
  </section>`;
}

function customerStatusIndex(status) {
  if (["Served", "Paid"].includes(status)) return CUSTOMER_ORDER_STEPS.length - 1;
  return Math.max(0, CUSTOMER_ORDER_STEPS.findIndex((step) => step.status === status));
}

function customerStatusLabel(status) {
  if (status === "New") return "Received";
  if (status === "Paid") return "Served";
  return status || "Received";
}

function scrollToCustomerOrderStatus() {
  renderCustomerOrderStatus();
  document.getElementById("customerOrderStatus")?.scrollIntoView({ behavior: "smooth", block: "start" });
}

function dismissTrackedCustomerOrder(orderId) {
  const order = state.orders.find((entry) => entry.id === orderId);
  if (!order) return;
  // Hiding the progress card must not remove a charge from the visit.
  order.customerHidden = true;
  persistPublicOrderTracking();
  saveState();
  renderCustomerOrderStatus();
}

function renderCustomerOrderStatus() {
  const panel = document.getElementById("customerOrderStatus");
  const tracked = trackedCustomerOrders();
  const orders = tracked.filter(order => !order.restoring);
  if (!orders.length) {
    panel.classList.add("hidden");
    panel.innerHTML = "";
    return;
  }

  const table = currentTable();
  panel.classList.remove("hidden");
  panel.innerHTML = `
    <div class="customer-status-header">
      <div>
        <p class="eyebrow">${escapeHtml(table?.name || "Your table")}</p>
        <h2>Order status</h2>
      </div>
      <span class="customer-status-live">${customerStatusError ? "Reconnecting to kitchen..." : "Updates automatically every 5 seconds"}</span>
    </div>
    ${customerSessionSummary(tracked)}
    <div class="customer-status-list">
      ${orders.filter(order => !order.customerHidden)
        .map((order) => {
          const cancelled = order.status === "Cancelled";
          const currentIndex = customerStatusIndex(order.status);
          const progress = (currentIndex / (CUSTOMER_ORDER_STEPS.length - 1)) * 75;
          const finalStatus = ["Served", "Paid", "Cancelled"].includes(order.status);
          return `
            <article class="customer-status-card ${String(order.status || "").toLowerCase()}">
              <div class="customer-status-top">
                <div>
                  <p class="eyebrow">Order #${escapeHtml(order.number)}</p>
                  <h3>${escapeHtml(customerStatusLabel(order.status))}</h3>
                  <p class="customer-status-meta">${escapeHtml(order.createdLabel || dateLabel(order.createdAt))} - ${customerOrderAmount(order)}</p>
                </div>
                <span class="status-pill ${String(order.status || "").toLowerCase()}">${escapeHtml(customerStatusLabel(order.status))}</span>
              </div>
              ${
                cancelled
                  ? `<p class="customer-status-warning">This order was cancelled. Please ask a staff member if you need help.</p>`
                  : `
                    <div class="customer-status-progress" style="--status-progress:${progress}%">
                      ${CUSTOMER_ORDER_STEPS.map(
                        (step, index) => `
                          <div class="customer-status-step ${index <= currentIndex ? "complete" : ""} ${index === currentIndex ? "current" : ""}">
                            <span class="customer-status-dot"></span>
                            <span>${step.label}</span>
                          </div>
                        `
                      ).join("")}
                    </div>
                  `
              }
              ${order.status === "Ready" ? `<p class="customer-status-callout">Your order is ready.</p>` : ""}
              ${order.cloudStatus !== "synced" ? `<p class="customer-status-warning">Live status is unavailable while this order is offline.</p>` : ""}
              <div class="customer-status-footer">
                <span>${order.customerStatusError && order.cloudId ? "Waiting for connection" : finalStatus ? (cancelled ? "Order cancelled" : "Service complete") : "Kitchen is updating this order"}</span>
                ${finalStatus ? `<button class="ghost-button" type="button" data-dismiss-customer-order="${escapeHtml(order.id)}">Hide</button>` : ""}
              </div>
            </article>
          `;
        })
        .join("")}
    </div>
  `;

  panel.querySelectorAll("[data-dismiss-customer-order]").forEach((button) => {
    button.addEventListener("click", () => dismissTrackedCustomerOrder(button.dataset.dismissCustomerOrder));
  });
}

function reconcileCustomerOrder(order, status) {
  if (!status || status.id !== order.cloudId || !Array.isArray(status.items) || !status.items.length) return false;
  if (status.items.some((item) => !item || item.unit_price == null || item.base_price == null)) return false;
  const items = status.items.map((item) => ({
    itemId: item.menu_item_id, menuItemCloudId: item.menu_item_id, name: item.name,
    price: Number(item.unit_price), basePrice: Number(item.base_price),
    quantity: Number(item.quantity), options: item.options || []
  }));
  if (items.some((item) => !Number.isFinite(item.price) || item.price < 0
      || !Number.isInteger(item.quantity) || item.quantity < 1)) return false;
  order.items = items;
  order.total = Math.round(items.reduce((sum, item) => sum + Math.round(item.price * 100) * item.quantity, 0)) / 100;
  order.receipt = null;
  const paid = status.paid_cents;
  if (Number.isSafeInteger(paid) && paid >= 0 && paid <= status.total_cents &&
      status.total_cents === Math.round(order.total * 100)) {
    order.receipt = { paid, settledAt: paid === status.total_cents ? Date.parse(status.settled_at) || null : null };
    if (Number.isFinite(Date.parse(status.created_at))) order.createdAt = status.created_at;
  }
  order.customerAmountsPending = false;
  return true;
}

function customerOrderAmount(order) {
  return order.customerAmountsPending ? "Amount updating…" : money(orderTotal(order));
}

async function syncCustomerOrderStatuses() {
  if (customerStatusBusy || document.hidden || activeView !== "customer" || staffUser) return;
  const orders = trackedCustomerOrders().filter((order) => order.cloudId
    && (order.customerAmountsPending || !["Served", "Paid", "Cancelled"].includes(order.status)
      || (order.status === "Served" && order.idempotencyKey && !order.receipt?.settledAt)));
  if (!orders.length || !window.TableOrderCloud?.loadCustomerOrderStatus) return;
  const tableId = selectedTableId, token = lockedTableToken, generation = qrSessionGeneration;
  const isCurrent = () => activeView === "customer" && !staffUser && selectedTableId === tableId
    && lockedTableToken === token && qrSessionGeneration === generation;
  customerStatusBusy = true;
  try {
    const results = await Promise.allSettled(orders.map(async (order) => {
      try {
        const status = await window.TableOrderCloud.loadCustomerOrderStatus(order.cloudId, order.idempotencyKey);
        if (!isCurrent() || !state.orders.includes(order) || !order.customerTracked) return;
        if (!status || status.id !== order.cloudId) throw new Error("Order status could not be verified.");
        order.restoring = false;
        order.number = Number(status.order_number) || order.number;
        order.status = ({ new: "New", preparing: "Preparing", ready: "Ready", completed: "Served", cancelled: "Cancelled" })[status.status] || status.status || order.status;
        if (!reconcileCustomerOrder(order, status)) order.customerAmountsPending = true;
        order.servedAt = status.served_at || order.servedAt || null;
        order.closedAt = status.closed_at || order.closedAt || null;
        order.cloudStatus = "synced";
        order.customerStatusError = "";
      } catch (error) {
        if (isCurrent() && state.orders.includes(order)) order.customerStatusError = error.message;
        throw error;
      } finally {
        if (isCurrent()) {
          renderCustomerOrderStatus();
          renderOrderConfirmation();
        }
      }
    }));
    if (!isCurrent()) return;
    persistPublicOrderTracking();
    customerStatusError = results.find((result) => result.status === "rejected")?.reason?.message || "";
    renderCustomerOrderStatus();
  } finally {
    customerStatusBusy = false;
  }
}

function startCustomerOrderStatusSync() {
  window.clearInterval(customerStatusTimer);
  syncCustomerOrderStatuses();
  customerStatusTimer = window.setInterval(syncCustomerOrderStatuses, 5000);
}

async function submitOrder() {
  const isPublicOrder = isCanonicalPublicOrderRoute();
  if (isPublicOrder && publicOrderSubmissionInProgress) return;
  // The shared Customer view is also reachable from staff dashboards and the
  // APK shell. Those entrypoints do not authorize public order creation.
  if (!isPublicOrder) {
    showOrderToast("Scan the current table QR code to order. Ask staff for a valid QR code; your cart has been kept.", "warning");
    return;
  }
  if (!restorePublicOrderDraft()) return;
  if (!restaurant().isOpen && !state.publicOrderPendingSubmission) return;
  const entries = cartEntries();
  if (isPublicOrder && entries.length > 50) {
    // Such a payload cannot have committed: the canonical RPC rejects its line
    // count before writes. Also recover oversized attempts saved by older UI.
    if (state.publicOrderPendingSubmission) {
      delete state.publicOrderPendingSubmission;
      try { saveState(); } catch { /* No request was sent; keep local editing available. */ }
    }
    renderCart();
    showOrderToast("Orders can contain at most 50 item lines. Remove a line before sending.", "warning");
    return;
  }
  if (!entries.length) return;
  if (isPublicOrder) publicOrderSubmissionInProgress = true;
  closeReviewOrder();
  if (lockedTableToken && !applyLockedTableSelection()) {
    try {
      await loadCloudDataIntoApp({ silent: true });
    } catch (error) {
      if (isPublicOrder) publicOrderSubmissionInProgress = false;
      console.error("Cloud table refresh failed:", error);
      showOrderToast(`Cloud delivery failed: ${error.message}`, "warning");
      return;
    }
    if (!applyLockedTableSelection()) {
      if (isPublicOrder) publicOrderSubmissionInProgress = false;
      showOrderToast("This table link is not available. Please ask staff for a new QR code.", "warning");
      return;
    }
  }
  lastConfirmedOrderId = "";

  const total = cartTotal();
  const tax = cartTax();
  const subtotal = subtotalBeforeTax(total);
  if (isPublicOrder && !isValidPublicOrderIdempotencyKey(publicOrderIdempotencyKey)) publicOrderIdempotencyKey = createPublicOrderIdempotencyKey();
  const order = isPublicOrder && state.publicOrderPendingSubmission
    ? JSON.parse(JSON.stringify(state.publicOrderPendingSubmission)) : {
    id: `ord_${Date.now()}`,
    idempotencyKey: publicOrderIdempotencyKey,
    number: state.orders.length + 1001,
    tableId: selectedTableId,
    status: "New",
    note: document.getElementById("orderNote").value.trim(),
    createdAt: new Date().toISOString(),
    createdLabel: nowLabel(),
    subtotal,
    tax,
    taxRate: restaurant().taxRate,
    total,
    cloudStatus: "syncing",
    customerTracked: true,
    items: entries.map(({ item, quantity, options, unitPrice }) => ({
      itemId: item.id,
      menuItemCloudId: item.cloudId || null,
      name: item.name,
      price: unitPrice,
      basePrice: item.price,
      options,
      quantity
    }))
  };

  try {
    if (isPublicOrder && !state.publicOrderPendingSubmission) {
      // Save the exact request before dispatch: an uncertain result must only
      // replay this payload/UUID, even after menu changes or a page reload.
      state.publicOrderPendingSubmission = JSON.parse(JSON.stringify(order));
      try { persistPublicOrderDraft(); }
      catch {
        delete state.publicOrderPendingSubmission;
        showOrderToast("This browser could not save your order for safe retry. Free browser storage and try again.", "warning");
        return;
      }
    }
    if (isPublicOrder) renderCart();
    if (!restaurant().cloudId || !allTables().find((entry) => entry.id === selectedTableId)?.cloudId) {
      await loadCloudDataIntoApp({ silent: true });
    }
    const profile = restaurant();
    const table = allTables().find((entry) => entry.id === selectedTableId);
    const cloudOrder = await window.TableOrderCloud.submitOrder(order, profile.cloudId, table?.cloudId);
    if (typeof cloudOrder?.id !== "string" || !cloudOrder.id.trim()) {
      throw new Error("The server did not acknowledge the order. Retry this cart to confirm delivery.");
    }
    order.cloudId = cloudOrder.id;
    order.customerAmountsPending = !reconcileCustomerOrder(order, cloudOrder.snapshot);
    if (cloudOrder.number) order.number = cloudOrder.number;
    order.cloudStatus = "synced";
    order.cloudError = "";
    if (isCanonicalPublicOrderRoute()) {
      // Reload can restore both records if interrupted between these storage operations.
      const trackedOrders = [order, ...state.orders.filter((entry) => entry.cloudId !== order.cloudId)];
      try {
        persistPublicOrderTracking(trackedOrders);
        clearPublicOrderDraft();
      } catch {
        showOrderToast("Your order was received. This device could not finish saving tracking. Retry confirmation with this cart or ask staff for the order status.", "warning");
        return;
      }
      state.orders = trackedOrders;
      state.cart = [];
      document.getElementById("orderNote").value = "";
      delete state.publicOrderPendingSubmission;
      publicOrderIdempotencyKey = "";
    }
    lastConfirmedOrderId = order.id;
    showOrderSuccessModal(order);
    showOrderToast("Order sent to the kitchen.", "success");
  } catch (error) {
    // These canonical SQL errors occur only after checking for an existing
    // operation. They prove this request was rejected, rather than committed
    // with a lost response. Token/key errors remain unresolved and locked.
    const rejected = isPublicOrder && error.status === 400 && error.code === "P0001"
      && ["INVALID_ORDER_ITEM", "INVALID_ORDER_OPTIONS", "PUBLIC_ORDERING_UNAVAILABLE"].includes(error.message);
    if (rejected) {
      delete state.publicOrderPendingSubmission;
      publicOrderIdempotencyKey = createPublicOrderIdempotencyKey();
    }
    console.error("Cloud order delivery failed:", error);
    const tokenRejected = error.code === "P0001" && error.message === "PUBLIC_TOKEN_NOT_FOUND";
    const keyReused = error.code === "P0001" && error.message === "IDEMPOTENCY_KEY_REUSED";
    showOrderToast(tokenRejected
      ? "This QR code is invalid or no longer active. Your cart has been kept. Ask staff to check whether the order arrived and provide a current QR code before placing another order."
      : keyReused
      ? "This order retry could not be verified. Your cart has been kept. Ask staff to check the existing order before placing another order."
      : rejected
      ? "Your order was not accepted. Review the items and options, or ask staff if ordering is closed."
      : "We could not confirm delivery. Your order may have reached the kitchen. Keep this cart unchanged and retry, or ask staff before creating a new order. Check your connection before retrying.", "warning");
  } finally {
    if (isPublicOrder) publicOrderSubmissionInProgress = false;
    renderCart();
  }

  saveState();
  renderCustomerOrderStatus();
  syncCustomerOrderStatuses();
}

async function updateOrderStatus(orderId, status) {
  if (String(status).trim().toLowerCase() === "paid") {
    showOrderToast("Payments require confirmed authoritative payment state.", "warning");
    return;
  }
  const order = state.orders.find((entry) => entry.id === orderId);
  if (!order) return;
  if (order.cloudId && kitchenStatusUpdateIds.has(orderId)) return;
  let cancellationReason;
  if (status === "Cancelled") {
    const reason = window.prompt("Reason for cancelling this order (1-500 characters):");
    if (reason === null) return;
    cancellationReason = reason.trim();
    if (!cancellationReason || cancellationReason.length > 500) {
      showOrderToast("Enter a cancellation reason of 1-500 characters.", "warning");
      return;
    }
  }
  const previousStatus = order.status;
  const previousServedAt = order.servedAt;
  order.status = status;
  if (status === "Served") order.servedAt = new Date().toISOString();
  if (order.cloudId) kitchenStatusUpdateIds.add(orderId);
  try {
    saveState();
    render();
    if (!order.cloudId) return;
    await window.TableOrderCloud.updateOrderStatus(order.cloudId, status, undefined, cancellationReason);
    lastCloudSyncAt = new Date();
    setCloudSyncStatus("live", "Live", cloudSyncSummary());
    syncCloudOrders({ notify: false });
  } catch (error) {
    order.status = previousStatus;
    order.servedAt = previousServedAt;
    saveState();
    render();
    setCloudSyncStatus("offline", "Offline");
    showOrderToast(`Status was not updated: ${error.message}`, "warning");
    await syncCloudOrders({ notify: false });
  } finally {
    if (kitchenStatusUpdateIds.delete(orderId)) renderKitchen();
  }
}

async function markOrdersPaid(orders, method = "Card") {
  if (!orders.length || paymentSubmissionInProgress) return;
  if (!canRecordAuthoritativePayment()) {
    showOrderToast("Payment permission is not available for your role.", "warning");
    return;
  }
  const paymentContext = paymentFinancialContext;
  if (!paymentContextIsCurrent(paymentContext) || orders.some((order) => order.paymentRestaurantId !== paymentContext.restaurantId)) {
    showOrderToast("Payment restaurant context is unavailable. Reload the authorized order list.", "warning");
    return;
  }
  const requestedCloudOrderIds = orders.map((order) => order.cloudId).filter(Boolean);
  if (!requestedCloudOrderIds.length) {
    showOrderToast("Payments require a live order.", "warning");
    return;
  }
  const hydrated = await syncCloudOrders({ notify: false, paymentOrderIds: requestedCloudOrderIds });
  if (!hydrated || !paymentContextIsCurrent(paymentContext)) {
    showOrderToast("The authoritative payment state could not be refreshed. Retry with the same payment attempt.", "warning");
    return;
  }
  orders = requestedCloudOrderIds.map((cloudId) => state.orders.find((order) => order.cloudId === cloudId)).filter(Boolean);
  if (orders.length !== requestedCloudOrderIds.length) {
    showOrderToast("The requested order is no longer available. Refresh the Front Desk list before recording payment.", "warning");
    return;
  }
  if (orders.some((order) => order.confirmedPayment?.paymentStatus === "paid" && !order.paymentAttempt)) {
    showOrderToast("This order is already paid according to the authoritative ledger.", "warning");
    return;
  }
  const reference = document.getElementById("paymentReference")?.value.trim() || "";
  const note = document.getElementById("paymentNote")?.value.trim() || "";
  if (method === "Other" && !note && orders.some((order) => !order.paymentAttempt)) {
    showOrderToast("A payment note is required when the payment method is Other.", "warning");
    return;
  }
  const cloudOrders = orders;
  const payment = { method, reference, note };
  paymentSubmissionInProgress = true;
  paymentSubmissionGeneration++;
  let confirmedCount = 0;
  const failures = [];
  const balanceConflictOrderIds = new Set();

  try {
    cloudOrders.forEach((order) => { order.paymentAttempt = createPaymentAttempt(order, payment); });
    saveState();
    render();
    const results = await Promise.allSettled(cloudOrders.map((order) =>
      window.TableOrderCloud.recordAuthoritativePayment(order.cloudId, order.paymentAttempt, paymentContext.restaurantId)));
    if (!paymentContextIsCurrent(paymentContext)) return;
    const paidAt = new Date().toISOString();
    results.forEach((outcome, index) => {
      if (outcome.status === "rejected") {
        failures.push(outcome.reason);
        if (outcome.reason?.code === "PAYMENT_EXCEEDS_REMAINING_BALANCE" || /PAYMENT_EXCEEDS_REMAINING_BALANCE/i.test(outcome.reason?.message || "")) {
          balanceConflictOrderIds.add(cloudOrders[index].cloudId);
        }
        return;
      }
      const result = outcome.value;
      if (result.paymentStatus !== "paid" && result.paymentStatus !== "partial") { failures.push(new Error("The authoritative payment result could not be confirmed.")); return; }
      const original = cloudOrders[index];
      const order = state.orders.find((entry) => entry.cloudId === original.cloudId) || original;
      order.confirmedPayment = { ...result, idempotencyKey: original.paymentAttempt.idempotencyKey, method: original.paymentAttempt.method, confirmedAt: paidAt };
      if (result.paymentStatus === "paid") order.closedAt = paidAt;
      order.payment = { method: original.paymentAttempt.method, paidAt: result.paymentStatus === "paid" ? paidAt : null, id: result.paymentId, amountCents: result.amountCents };
      delete order.paymentAttempt;
      confirmedCount++;
    });
    saveState();
    render();
    if (failures.length) throw failures[0];
    lastCloudSyncAt = new Date();
    setCloudSyncStatus("live", "Live", cloudSyncSummary());
  } catch (error) {
    if (!paymentContextIsCurrent(paymentContext)) return;
    const exceedsRemainingBalance = balanceConflictOrderIds.size > 0
      || error?.code === "PAYMENT_EXCEEDS_REMAINING_BALANCE"
      || /PAYMENT_EXCEEDS_REMAINING_BALANCE/i.test(error?.message || "");
    const reconciled = exceedsRemainingBalance
      ? await syncCloudOrders({ notify: false, allowDuringPayment: true, paymentOrderIds: balanceConflictOrderIds })
      : false;
    if (reconciled) {
      cloudOrders.filter((original) => balanceConflictOrderIds.has(original.cloudId)).forEach((original) => {
        const order = state.orders.find((entry) => entry.cloudId === original.cloudId);
        if (order?.paymentAttempt?.idempotencyKey === original.paymentAttempt?.idempotencyKey) delete order.paymentAttempt;
      });
    }
    // Rendering/storage errors must not turn a confirmed operation into a retry.
    try { saveState(); render(); } catch (uiError) { console.warn("Payment UI refresh failed:", uiError.message); }
    setCloudSyncStatus("offline", "Offline");
    showOrderToast(exceedsRemainingBalance && reconciled
      ? "Payment balance changed. The authoritative remaining balance has been refreshed; review it before recording payment."
      : exceedsRemainingBalance
      ? "Payment balance may have changed, but the authoritative state could not be refreshed. Retry with the same payment attempt."
      : confirmedCount && !failures.length
      ? `Payment was recorded, but the display could not refresh: ${error.message}. Do not submit it again.`
      : `Payment was not confirmed for ${failures.length || "the pending"} order(s): ${error.message}. Retry will use the same payment attempt.`, "warning");
  } finally {
    if (paymentContextIsCurrent(paymentContext)) {
      paymentSubmissionInProgress = false;
      syncCloudOrders({ notify: false });
    }
  }
}

function renderKitchen() {
  const board = document.getElementById("kitchenBoard");
  const activeOrders = state.orders.filter((order) => !["Served", "Paid", "Cancelled"].includes(order.status));

  if (!activeOrders.length) {
    board.innerHTML = `<div class="empty-state">No active kitchen orders.</div>`;
    return;
  }

  board.innerHTML = activeOrders
    .map((order) => {
      const table = allTables().find((entry) => entry.id === order.tableId);
      const highlighted = highlightedKitchenOrderIds.has(kitchenOrderAlertKey(order));
      const lines = order.items
        .map(
          (item) => `
            <div class="line-row">
              <span>${item.quantity} x ${escapeHtml(item.name)}<p class="muted">${optionSummary(item.options) || "No options"}</p></span>
              <strong>${money(item.price * item.quantity)}</strong>
            </div>
          `
        )
        .join("");
      return `
        <article class="order-card ${highlighted ? "new-order-highlight" : ""}">
          <div class="order-card-header">
            <div>
              <p class="eyebrow">Order #${order.number}</p>
              <h3>${escapeHtml(table?.name || "Table")}</h3>
              <p class="muted">${order.createdLabel}</p>
              <p class="cloud-order-state ${order.cloudStatus || "local"}">${order.cloudStatus === "synced" ? "Cloud synced" : order.cloudStatus === "syncing" ? "Cloud syncing" : "Local only"}</p>
            </div>
            <span class="status-pill ${order.status.toLowerCase()}">${order.status}</span>
          </div>
          <div>${lines}</div>
          ${order.note ? `<p class="muted"><strong>Note:</strong> ${escapeHtml(order.note)}</p>` : ""}
          <div class="status-actions">${kitchenActionsFor(order.status, staffUser?.role).map((action) => `<button class="${action.primary ? "primary-button" : ""} ${action.danger ? "danger-action" : ""}" data-status="${order.id}:${action.status}" ${kitchenStatusUpdateIds.has(order.id) ? "disabled" : ""}>${action.label}</button>`).join("")}</div>
        </article>
      `;
    })
    .join("");

  board.querySelectorAll("[data-status]").forEach((button) => {
    button.addEventListener("click", () => {
      const [orderId, status] = button.dataset.status.split(":");
      if (status === "Cancelled" && !window.confirm("Cancel this order?")) return;
      updateOrderStatus(orderId, status);
    });
  });
}

function renderFrontDesk() {
  const tableList = document.getElementById("frontTableList");
  tableList.innerHTML = allTables()
    .map((table) => {
      const orders = openOrdersForTable(table.id);
      const count = orders.length;
      const cashier = canRecordAuthoritativePayment();
      const verify = cashier && orders.some(order => order.financialSyncUnavailable || order.paymentAttempt);
      const balance = cashier && !verify
        ? orders.reduce((sum, order) => sum + (order.authoritativePaymentSummary?.remainingCents ?? paymentAmountCents(order)), 0) / 100
        : tableTotal(table.id);
      return `
        <button class="table-button ${table.id === selectedFrontTableId ? "active" : ""}" data-front-table="${table.id}">
          ${escapeHtml(table.name)}
          <p class="muted">${verify ? "Check payment status" : `${count} open order${count === 1 ? "" : "s"} - ${money(balance)}${cashier && count ? " due" : ""}`}</p>
        </button>
      `;
    })
    .join("");

  tableList.querySelectorAll("[data-front-table]").forEach((button) => {
    button.addEventListener("click", () => {
      selectedFrontTableId = button.dataset.frontTable;
      renderFrontDesk();
      // Render immediately for responsiveness, then replace any stale local
      // payment projection with the complete ledger state for this table.
      syncCloudOrders({ notify: false });
    });
  });

  renderInvoice();
}

function renderInvoice() {
  const panel = document.getElementById("invoicePanel");
  const profile = restaurant();
  const tables = allTables();
  if (!tables.length) {
    panel.paymentFormContext = "";
    panel.innerHTML = `
      <div class="invoice-header">
        <div>
          <p class="eyebrow">Front Desk</p>
          <h3>No active tables are available</h3>
        </div>
      </div>
    `;
    return;
  }
  if (!tables.some((table) => table.id === selectedFrontTableId)) selectedFrontTableId = tables[0].id;
  const table = tables.find((entry) => entry.id === selectedFrontTableId) || tables[0];
  const orders = openOrdersForTable(table.id);
  const lines = orders.flatMap((order) => order.items.map((item) => ({ ...item, orderNumber: order.number, orderStatus: order.status })));
  // Keep the displayed amount consistent with payment preflight even when
  // operational item snapshots precede the authoritative financial snapshot.
  const financialOrders = orders.map((order) => order.authoritativePaymentSummary && !order.financialSyncUnavailable
    ? { ...order, total: order.authoritativePaymentSummary.totalCents / 100, items: [] } : order);
  const subtotal = financialOrders.reduce((sum, order) => sum + orderSubtotal(order), 0);
  const tax = financialOrders.reduce((sum, order) => sum + orderTax(order), 0);
  const total = orders.reduce((sum, order) => sum + (order.authoritativePaymentSummary && !order.financialSyncUnavailable
    ? order.authoritativePaymentSummary.totalCents / 100 : orderTotal(order)), 0);
  const formContext = `${staffUser?.restaurantId || ""}:${table.id}`;
  const paymentForm = panel.paymentFormContext === formContext ? {
    method: document.getElementById("paymentMethod")?.value || "Card",
    reference: document.getElementById("paymentReference")?.value || "",
    note: document.getElementById("paymentNote")?.value || ""
  } : { method: "Card", reference: "", note: "" };
  panel.paymentFormContext = orders.length ? formContext : "";
  const financialUnavailable = orders.some((order) => order.financialSyncUnavailable);
  const hasPendingPayment = orders.some((order) => order.paymentAttempt);
  const remainingCents = !financialUnavailable && !hasPendingPayment && canRecordAuthoritativePayment()
    ? orders.reduce((sum, order) => sum + (order.authoritativePaymentSummary?.remainingCents ?? paymentAmountCents(order)), 0)
    : null;

  if (!orders.length) {
    panel.innerHTML = `
      <div class="invoice-header">
        <div>
          <p class="eyebrow">Invoice</p>
          <h2>${escapeHtml(table.name)}</h2>
        </div>
      </div>
      <div class="empty-state">No open orders for this table.</div>
    `;
    return;
  }

  panel.innerHTML = `
    <div class="invoice-header">
      <div>
        <p class="eyebrow">Invoice</p>
        <h2>${escapeHtml(table.name)}</h2>
        <p class="muted">${escapeHtml(profile.name)} - ABN ${escapeHtml(profile.taxId || "N/A")}</p>
        <p class="muted">${escapeHtml(profile.address || "")}</p>
      </div>
      <span class="status-pill">Open</span>
    </div>
    <div>
      ${lines
        .map(
          (item) => `
            <div class="line-row">
              <span>${item.quantity} x ${escapeHtml(item.name)}<p class="muted">${optionSummary(item.options) || "No options"} - Order #${item.orderNumber} · ${escapeHtml(item.orderStatus || "New")}</p></span>
              <strong>${money(item.price * item.quantity)}</strong>
            </div>
          `
        )
        .join("")}
    </div>
    <div class="line-row"><span>Subtotal ex. GST</span><strong>${money(subtotal)}</strong></div>
    <div class="line-row"><span>GST included</span><strong>${money(tax)}</strong></div>
    <div class="line-row"><span>Total</span><strong>${money(total)}</strong></div>
    ${financialUnavailable ? '<p class="muted" role="alert">Payment balance unavailable. Orders are up to date; payment is blocked until balances can be verified.</p>' : ""}
    ${hasPendingPayment ? '<p class="muted" role="status">A payment attempt is awaiting confirmation. Retry uses the original payment details.</p>' : ""}
    ${remainingCents !== null ? `
      <div class="line-row invoice-paid"><span>Already paid</span><strong>${money((Math.round(total * 100) - remainingCents) / 100)}</strong></div>
      <div class="line-row invoice-amount-due"><span>Amount due</span><strong>${money(remainingCents / 100)}</strong></div>` : ""}
    <div class="invoice-actions">
      <select id="paymentMethod" aria-label="Payment method"><option>Card</option><option>Cash</option><option>EFTPOS</option><option>Other</option></select>
      <input id="paymentReference" type="text" maxlength="80" placeholder="Reference (optional)" aria-label="Payment reference">
      <input id="paymentNote" type="text" maxlength="200" placeholder="Note (required for Other)" aria-label="Payment note">
      <button class="ghost-button" id="printInvoice">Print Invoice</button>
      <button class="primary-button" id="markPaid">${hasPendingPayment ? "Retry payment confirmation" : remainingCents === null ? "Record payment" : `Record payment of ${money(remainingCents / 100)}`}</button>
    </div>
  `;

  document.getElementById("paymentMethod").value = paymentForm.method;
  document.getElementById("paymentReference").value = paymentForm.reference;
  document.getElementById("paymentNote").value = paymentForm.note;
  document.getElementById("markPaid").disabled = financialUnavailable;
  document.getElementById("printInvoice").disabled = remainingCents === null;
  document.getElementById("printInvoice").addEventListener("click", () => printInvoice(table.id));
  document.getElementById("markPaid").addEventListener("click", () => markOrdersPaid(orders, document.getElementById("paymentMethod").value));
}

const REPORT_TAB_LABELS = { sales: "Sales", menu: "Menu", tables: "Tables", hourly: "Hourly", orders: "Orders" };
const REPORT_TAB_LOADERS = {
  sales: "loadSalesReport",
  menu: "loadMenuReport",
  tables: "loadTableReport",
  hourly: "loadHourlyReport",
  orders: "loadOrderReport"
};

function shiftIsoDate(value, days) {
  const date = new Date(`${value}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function restaurantToday() {
  if (reportDashboard?.today) return reportDashboard.today;
  const timezone = restaurant().timezone || "Australia/Sydney";
  try {
    const parts = new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
    const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
    return `${values.year}-${values.month}-${values.day}`;
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

function rangeForReportPreset(preset) {
  const today = restaurantToday();
  if (preset === "yesterday") {
    const yesterday = shiftIsoDate(today, -1);
    return { from: yesterday, to: yesterday };
  }
  if (preset === "last7") return { from: shiftIsoDate(today, -6), to: today };
  if (preset === "month") return { from: `${today.slice(0, 7)}-01`, to: today };
  return { from: today, to: today };
}

function formatReportPeriod(value) {
  if (!value) return "";
  return new Intl.DateTimeFormat("en-AU", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${value}T00:00:00Z`));
}

function currentReportRange() {
  return reportRange || rangeForReportPreset(reportRangePreset);
}

function reportRangeText() {
  const range = currentReportRange();
  return range.from === range.to ? formatReportPeriod(range.from) : `${formatReportPeriod(range.from)} – ${formatReportPeriod(range.to)}`;
}

function reportTable(headers, rows) {
  if (!rows?.length) return `<div class="empty-state">No report data for this period.</div>`;
  return `
    <div class="report-table-wrap">
      <table class="report-data-table">
        <thead><tr>${headers.map((header) => `<th>${escapeHtml(header.label)}</th>`).join("")}</tr></thead>
        <tbody>${rows.map((row) => `<tr>${headers.map((header) => `<td>${header.format ? header.format(row[header.key], row) : escapeHtml(row[header.key] ?? "")}</td>`).join("")}</tr>`).join("")}</tbody>
      </table>
    </div>`;
}

function renderSalesLineChart(rows) {
  if (!rows?.length || !rows.some((row) => Number(row.sales) > 0)) return `<div class="empty-state report-chart-empty">No completed sales in this period.</div>`;
  const values = rows.map((row) => Number(row.sales) || 0);
  const maximum = Math.max(...values, 1);
  const width = 760;
  const height = 250;
  const left = 54;
  const top = 20;
  const chartWidth = width - left - 24;
  const chartHeight = height - top - 42;
  const points = values.map((value, index) => {
    const x = left + (values.length === 1 ? chartWidth / 2 : (index / (values.length - 1)) * chartWidth);
    const y = top + chartHeight - (value / maximum) * chartHeight;
    return { x, y, value, label: rows[index].period_start };
  });
  const polyline = points.map((point) => `${point.x.toFixed(1)},${point.y.toFixed(1)}`).join(" ");
  const area = `${left},${top + chartHeight} ${polyline} ${left + chartWidth},${top + chartHeight}`;
  return `
    <div class="report-chart" role="img" aria-label="Sales trend from ${escapeHtml(reportRangeText())}">
      <svg viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" aria-hidden="true">
        <line class="chart-axis" x1="${left}" y1="${top + chartHeight}" x2="${left + chartWidth}" y2="${top + chartHeight}"></line>
        <line class="chart-grid" x1="${left}" y1="${top}" x2="${left + chartWidth}" y2="${top}"></line>
        <line class="chart-grid" x1="${left}" y1="${top + chartHeight / 2}" x2="${left + chartWidth}" y2="${top + chartHeight / 2}"></line>
        <polygon class="chart-area" points="${area}"></polygon>
        <polyline class="chart-line" points="${polyline}"></polyline>
        ${points.map((point) => `<circle class="chart-point" cx="${point.x}" cy="${point.y}" r="4"><title>${escapeHtml(formatReportPeriod(point.label))}: ${money(point.value)}</title></circle>`).join("")}
        <text class="chart-label" x="4" y="${top + 6}">${escapeHtml(money(maximum))}</text>
        <text class="chart-label" x="4" y="${top + chartHeight + 4}">$0</text>
      </svg>
      <div class="chart-caption"><span>${escapeHtml(formatReportPeriod(rows[0].period_start))}</span><span>${escapeHtml(formatReportPeriod(rows.at(-1).period_start))}</span></div>
    </div>`;
}

function reportBars(rows, labelKey, valueKey, formatValue = (value) => value) {
  if (!rows?.length) return `<div class="empty-state">No report data for this period.</div>`;
  const maximum = Math.max(...rows.map((row) => Number(row[valueKey]) || 0), 1);
  return `<div class="report-bars">${rows.map((row) => {
    const width = Math.max(0, ((Number(row[valueKey]) || 0) / maximum) * 100);
    return `<div class="report-bar-row">
      <div class="report-bar-label"><span>${escapeHtml(row[labelKey])}</span><strong>${escapeHtml(formatValue(row[valueKey]))}</strong></div>
      <div class="report-bar-track"><span style="width:${width.toFixed(2)}%"></span></div>
    </div>`;
  }).join("")}</div>`;
}

function renderSalesReport(data) {
  const rows = data?.rows || [];
  const summary = data?.summary || {};
  return `
    <div class="report-section-heading"><div><p class="eyebrow">Completed orders</p><h3>Sales trend</h3></div><span class="report-chip">${escapeHtml(data?.granularity || "day")}</span></div>
    <div class="report-summary-strip">
      <div><span>Sales</span><strong>${money(summary.sales || 0)}</strong></div>
      <div><span>Orders</span><strong>${Number(summary.order_count) || 0}</strong></div>
      <div><span>Average order</span><strong>${money(summary.average_order_value || 0)}</strong></div>
    </div>
    ${renderSalesLineChart(rows)}
    ${reportTable([
      { label: "Period", key: "period_start", format: (value) => escapeHtml(formatReportPeriod(value)) },
      { label: "Sales", key: "sales", format: money },
      { label: "Orders", key: "order_count" },
      { label: "Average order", key: "average_order_value", format: money }
    ], rows)}`;
}

function renderMenuReport(data) {
  const top = data?.top_items || [];
  const lowest = data?.lowest_items || [];
  const categories = data?.categories || [];
  return `
    <div class="report-section-heading"><div><p class="eyebrow">What customers choose</p><h3>Menu performance</h3></div></div>
    <div class="report-split">
      <section><h4>Best-selling items</h4>${reportTable([
        { label: "Item", key: "item_name" }, { label: "Sold", key: "quantity" }, { label: "Revenue", key: "revenue", format: money }
      ], top)}</section>
      <section><h4>Lowest-selling items</h4>${reportTable([
        { label: "Item", key: "item_name" }, { label: "Sold", key: "quantity" }, { label: "Revenue", key: "revenue", format: money }
      ], lowest)}</section>
    </div>
    <section class="report-subsection"><h4>Revenue by category</h4>
      ${reportBars(categories, "category_name", "revenue", money)}
      ${reportTable([{ label: "Category", key: "category_name" }, { label: "Items sold", key: "quantity" }, { label: "Revenue", key: "revenue", format: money }], categories)}
    </section>`;
}

function renderTableReport(data) {
  const rows = data?.rows || [];
  return `
    <div class="report-section-heading"><div><p class="eyebrow">Where guests spend</p><h3>Table performance</h3></div></div>
    ${reportBars(rows, "table_name", "sales", money)}
    ${reportTable([
      { label: "Table", key: "table_name" }, { label: "Sales", key: "sales", format: money },
      { label: "Orders", key: "order_count" }, { label: "Average spend", key: "average_spend", format: money }
    ], rows)}`;
}

function renderHourlyReport(data) {
  const rows = (data?.rows || []).map((row) => ({ ...row, hour_label: `${String(row.hour).padStart(2, "0")}:00` }));
  return `
    <div class="report-section-heading"><div><p class="eyebrow">When orders arrive</p><h3>Hourly demand</h3></div></div>
    <div class="hourly-chart-wrap"><div class="hourly-chart">${rows.map((row) => {
      const maximum = Math.max(...rows.map((entry) => Number(entry.order_count) || 0), 1);
      const height = ((Number(row.order_count) || 0) / maximum) * 100;
      return `<div class="hour-column" title="${escapeHtml(row.hour_label)}: ${Number(row.order_count) || 0} orders, ${money(row.sales)}">
        <span class="hour-value">${Number(row.order_count) || 0}</span><div><i style="height:${height.toFixed(2)}%"></i></div><small>${String(row.hour).padStart(2, "0")}</small>
      </div>`;
    }).join("")}</div></div>
    ${reportTable([
      { label: "Hour", key: "hour_label" }, { label: "Orders", key: "order_count" }, { label: "Sales", key: "sales", format: money }
    ], rows)}`;
}

function renderOrderReport(data) {
  return `
    <div class="report-section-heading"><div><p class="eyebrow">Order outcomes</p><h3>Order summary</h3></div></div>
    <div class="order-report-grid">
      <article class="metric-card"><p class="eyebrow">Completed orders</p><strong>${Number(data?.completed_orders) || 0}</strong></article>
      <article class="metric-card"><p class="eyebrow">Cancelled orders</p><strong>${Number(data?.cancelled_orders) || 0}</strong></article>
      <article class="metric-card"><p class="eyebrow">Average preparation</p><strong>${data?.average_preparation_minutes == null ? "No data" : `${Number(data.average_preparation_minutes).toFixed(1)} min`}</strong></article>
      <article class="metric-card"><p class="eyebrow">Average order</p><strong>${money(data?.average_order_value || 0)}</strong></article>
    </div>
    ${reportTable([
      { label: "Completed", key: "completed_orders" }, { label: "Cancelled", key: "cancelled_orders" },
      { label: "Average preparation", key: "average_preparation_minutes", format: (value) => value == null ? "No data" : `${Number(value).toFixed(1)} min` },
      { label: "Average order", key: "average_order_value", format: money },
      { label: "Completed sales", key: "completed_sales", format: money }
    ], [data || {}])}`;
}

function renderReportWorkspace() {
  const workspace = document.getElementById("reportWorkspace");
  if (!workspace) return;
  if (reportLoading && !reportData[activeReportTab]) {
    workspace.innerHTML = `<div class="report-loading"><span></span><p>Loading ${escapeHtml(REPORT_TAB_LABELS[activeReportTab])} report…</p></div>`;
    return;
  }
  if (reportError && !reportData[activeReportTab]) {
    workspace.innerHTML = `<div class="empty-state"><strong>Report unavailable</strong><p>${escapeHtml(reportError)}</p><button class="ghost-button" type="button" id="retryReports">Try again</button></div>`;
    document.getElementById("retryReports")?.addEventListener("click", () => loadReports({ refreshDashboard: true }));
    return;
  }
  const renderers = { sales: renderSalesReport, menu: renderMenuReport, tables: renderTableReport, hourly: renderHourlyReport, orders: renderOrderReport };
  workspace.innerHTML = renderers[activeReportTab](reportData[activeReportTab]);
}

function renderReports() {
  const metrics = document.getElementById("reportMetrics");
  if (!metrics) return;
  const dashboard = reportDashboard || {};
  metrics.innerHTML = [
    ["Today's Sales", reportDashboard ? money(dashboard.today_sales || 0) : "—"],
    ["Orders Today", reportDashboard ? Number(dashboard.orders_today) || 0 : "—"],
    ["Average Order", reportDashboard ? money(dashboard.average_order_value || 0) : "—"],
    ["Active Tables", reportDashboard ? Number(dashboard.active_tables) || 0 : "—"],
    ["Pending Orders", reportDashboard ? Number(dashboard.pending_orders) || 0 : "—"]
  ].map(([label, value]) => `<article class="metric-card"><p class="eyebrow">${label}</p><strong>${value}</strong></article>`).join("");

  document.querySelectorAll("[data-report-range]").forEach((button) => button.classList.toggle("active", button.dataset.reportRange === reportRangePreset));
  document.querySelectorAll("[data-report-tab]").forEach((button) => {
    const active = button.dataset.reportTab === activeReportTab;
    button.classList.toggle("active", active);
    button.setAttribute("aria-selected", String(active));
  });
  document.getElementById("reportCustomRange")?.classList.toggle("hidden", reportRangePreset !== "custom");
  const range = currentReportRange();
  if (document.activeElement?.id !== "reportFrom") document.getElementById("reportFrom").value = range.from;
  if (document.activeElement?.id !== "reportTo") document.getElementById("reportTo").value = range.to;
  document.getElementById("reportRangeLabel").textContent = reportRangeText();
  const status = document.getElementById("reportStatus");
  status.className = `report-status${reportError ? " error" : reportLoading ? " loading" : ""}`;
  status.textContent = reportError || (reportLoading ? "Refreshing report…" : reportDashboard ? `Updated for ${restaurant().name}` : "Open Reports to load live data.");
  renderReportWorkspace();
}

async function loadReports({ refreshDashboard = false } = {}) {
  if (!staffUser?.restaurantId || !window.TableOrderCloud) return;
  const loader = window.TableOrderCloud[REPORT_TAB_LOADERS[activeReportTab]];
  if (!loader) {
    reportError = "Run migration 009_reporting_layer.sql before loading reports.";
    renderReports();
    return;
  }
  const requestId = ++reportRequestId;
  reportLoading = true;
  reportError = "";
  renderReports();
  try {
    const shouldLoadDashboard = refreshDashboard || !reportDashboard;
    let dashboard = null;
    if (shouldLoadDashboard) {
      dashboard = await window.TableOrderCloud.loadReportDashboard(staffUser.restaurantId);
      if (requestId !== reportRequestId) return;
      reportDashboard = dashboard;
      if (reportRangePreset !== "custom") reportRange = rangeForReportPreset(reportRangePreset);
    }
    const data = await loader(staffUser.restaurantId, currentReportRange());
    if (requestId !== reportRequestId) return;
    reportData[activeReportTab] = data;
  } catch (error) {
    if (requestId !== reportRequestId) return;
    reportError = error.message;
  } finally {
    if (requestId === reportRequestId) {
      reportLoading = false;
      renderReports();
    }
  }
}

function renderSetup() {
  renderBrand();
  renderProfileForm();
  renderThemeForm();

  document.getElementById("qrSheet").innerHTML = allTables()
    .map(
      (table) => {
        return `
        <article class="qr-card">
          <div class="qr-brand">
            <img src="${escapeHtml(fullLogoFor(restaurant()))}" alt="${escapeHtml(restaurant().name)} logo">
            <span>${escapeHtml(restaurant().name)}</span>
          </div>
          <canvas class="qr-canvas" width="640" height="640" data-qr-table="${table.id}" aria-label="QR code for ${escapeHtml(table.name)}"></canvas>
          <strong>${escapeHtml(table.name)}</strong>
          <p class="qr-instruction">Scan to order at your table</p>
          <p class="muted">${qrCardStatus(table)}</p>
          ${hasUnrecoverablePublicQrToken(table) ? `<p class="muted">Regenerating will stop the previous QR/link from working.</p>` : ""}
          <div class="qr-actions">
            <button class="ghost-button" data-generate-qr-table="${table.id}" ${canManagePublicQrTokens() ? "" : "disabled"}>${qrCardActionLabel(table)}</button>
            <button class="ghost-button" data-copy-qr-table="${table.id}" ${issuedQrUrl(table) ? "" : "disabled"}>Copy Link</button>
            <button class="ghost-button" data-download-qr="${table.id}" ${issuedQrUrl(table) ? "" : "disabled"}>PNG</button>
          </div>
        </article>
      `;
      }
    )
    .join("");
  renderQrCanvases();

  renderTableAdmin();

  document.getElementById("categoryOptions").innerHTML = menuCategories()
    .filter((category) => category !== "All")
    .map((category) => `<option value="${escapeHtml(category)}"></option>`)
    .join("");

  document.getElementById("dishOptionTemplate").innerHTML = Object.entries(optionTemplates)
    .map(([id, template]) => `<option value="${id}">${escapeHtml(template.label)}</option>`)
    .join("");

  document.getElementById("samplePhotoRow").innerHTML = Object.entries(samplePhotoUrls)
    .map(([label, url]) => `<button class="ghost-button" type="button" data-sample-photo="${escapeHtml(url)}">${escapeHtml(label)}</button>`)
    .join("");

  document.getElementById("menuStatus").innerHTML = allMenuItems()
    .map(
      (item) => `
        <div class="status-row">
          <span>${escapeHtml(item.name)}<p class="muted">${escapeHtml(item.category)} - ${money(item.price)} - ${escapeHtml(optionTemplateLabel(item.optionTemplate))}</p></span>
          <span class="status-buttons">
            <input class="photo-url-input" data-photo-url="${item.id}" type="url" placeholder="Photo URL" value="${escapeHtml(normalizePhotoUrl(item.photoData))}" />
            <button class="ghost-button" data-sample-item-photo="${item.id}" type="button">Sample</button>
            <button class="ghost-button" data-save-photo="${item.id}" type="button">Save Photo</button>
            <button class="ghost-button" data-soldout="${item.id}">${itemSoldOut(item) ? "Available" : "Sold Out"}</button>
            ${item.id.startsWith("custom_") ? `<button class="ghost-button" data-delete-item="${item.id}">Delete</button>` : ""}
          </span>
        </div>
      `
    )
    .join("");

  document.querySelectorAll("[data-sample-photo]").forEach((button) => {
    button.addEventListener("click", () => {
      document.getElementById("dishPhotoUrl").value = button.dataset.samplePhoto;
    });
  });

  document.querySelectorAll("[data-sample-item-photo]").forEach((button) => {
    button.addEventListener("click", () => {
      const item = itemById(button.dataset.sampleItemPhoto);
      const input = photoInputForItem(button.dataset.sampleItemPhoto);
      if (!item || !input) return;
      const sample = samplePhotoForItem(item);
      input.value = sample;
    });
  });

  document.querySelectorAll("[data-save-photo]").forEach((button) => {
    button.addEventListener("click", () => saveMenuItemPhoto(button.dataset.savePhoto));
  });

  document.querySelectorAll("[data-soldout]").forEach((button) => {
    button.addEventListener("click", async () => {
      const id = button.dataset.soldout;
      const item = itemById(id);
      const soldOut = !itemSoldOut({ id });
      state.soldOutIds = itemSoldOut({ id })
        ? state.soldOutIds.filter((entry) => entry !== id)
        : [...state.soldOutIds, id];
      saveState();
      render();

      if (!item?.cloudId || !window.TableOrderCloud?.updateMenuItemSoldOut || !staffUser) {
        showOrderToast(item?.cloudId ? "Sold out status saved locally. Staff login is required for cloud sync." : "Sold out status saved locally.", "success");
        return;
      }

      try {
        await window.TableOrderCloud.updateMenuItemSoldOut(item.cloudId, soldOut);
        showOrderToast("Sold out status saved to cloud.", "success");
        await loadCloudDataIntoApp({ silent: true });
      } catch (error) {
        showOrderToast(`Sold out cloud save failed: ${error.message}`, "warning");
      }
    });
  });

  document.querySelectorAll("[data-delete-item]").forEach((button) => {
    button.addEventListener("click", async () => {
      const id = button.dataset.deleteItem;
      const item = itemById(id);
      state.menuItems = allMenuItems().filter((item) => item.id !== id);
      state.soldOutIds = state.soldOutIds.filter((entry) => entry !== id);
      normalizeCart();
      state.cart = state.cart.filter((line) => line.itemId !== id);
      saveState();
      render();

      if (!item?.cloudId || !window.TableOrderCloud?.deactivateMenuItem || !staffUser) {
        showOrderToast(item?.cloudId ? "Dish deleted locally. Staff login is required for cloud sync." : "Dish deleted locally.", "success");
        return;
      }

      try {
        await window.TableOrderCloud.deactivateMenuItem(item.cloudId);
        showOrderToast("Dish deleted from cloud.", "success");
        await loadCloudDataIntoApp({ silent: true });
      } catch (error) {
        showOrderToast(`Dish delete cloud save failed: ${error.message}`, "warning");
      }
    });
  });

  document.querySelectorAll("[data-copy-qr-table]").forEach((button) => {
    button.addEventListener("click", () => {
      const table = allTables().find((entry) => entry.id === button.dataset.copyQrTable);
      if (table && issuedQrUrl(table)) copyText(issuedQrUrl(table));
    });
  });
  document.querySelectorAll("[data-generate-qr-table]").forEach((button) => {
    button.addEventListener("click", async () => {
      const table = allTables().find((entry) => entry.id === button.dataset.generateQrTable);
      if (!table) return;
      try { await issueQrForTable(table, { rotate: Boolean(issuedQrUrl(table) || table.hasActivePublicQrToken) }); renderSetup(); }
      catch (error) { showOrderToast(`QR generation failed: ${error.message}`, "warning"); }
    });
  });

  document.querySelectorAll("[data-download-qr]").forEach((button) => {
    button.addEventListener("click", () => downloadQrPng(button.dataset.downloadQr));
  });
}

let tableRenameDraft = null;

function canRenameTable(table) {
  return Boolean(staffUser?.id && ["owner", "manager"].includes(staffUser.role)
    && staffUser.restaurantId === restaurant().cloudId && table?.cloudId);
}

function tableRenameIsCurrent(draft) {
  const table = allTables().find((entry) => entry.id === draft?.tableId);
  return Boolean(draft && tableRenameDraft === draft && canRenameTable(table)
    && staffUser.id === draft.userId && staffUser.role === draft.role
    && staffUser.restaurantId === draft.restaurantId && qrSessionGeneration === draft.generation
    && table.cloudId === draft.cloudId);
}

function startTableRename(tableId) {
  if (tableRenameDraft?.busy) return;
  const table = allTables().find((entry) => entry.id === tableId);
  if (!canRenameTable(table)) return;
  tableRenameDraft = { tableId, cloudId: table.cloudId, userId: staffUser.id,
    restaurantId: staffUser.restaurantId, role: staffUser.role, generation: qrSessionGeneration,
    name: table.name, error: "", busy: false };
  renderTableAdmin();
  document.getElementById("tableRenameInput")?.focus?.();
}

function cancelTableRename() {
  if (tableRenameDraft?.busy) return;
  tableRenameDraft = null;
  renderTableAdmin();
}

async function saveTableRename(event) {
  event.preventDefault();
  const draft = tableRenameDraft;
  if (!tableRenameIsCurrent(draft) || draft.busy) return;
  draft.name = event.currentTarget.elements.tableDisplayName.value.trim();
  if (!draft.name) {
    draft.error = "Enter a table name.";
    renderTableAdmin();
    document.getElementById("tableRenameInput")?.focus?.();
    return;
  }
  draft.busy = true;
  draft.error = "";
  renderTableAdmin();
  try {
    const rows = await window.TableOrderCloud.updateRestaurantTable(draft.cloudId,
      { name: draft.name }, draft.restaurantId, { returnRepresentation: true });
    if (!tableRenameIsCurrent(draft)) return;
    const row = rows?.length === 1 ? rows[0] : null;
    if (!row || row.id !== draft.cloudId || row.local_id !== draft.tableId || row.restaurant_id !== draft.restaurantId
        || row.name !== draft.name || row.table_name !== draft.name) {
      throw new Error("The table update was not confirmed.");
    }
    // Change the label only. IDs, order associations and retained QR originals stay intact.
    allTables().find((entry) => entry.id === draft.tableId).name = row.table_name;
    tableRenameDraft = null;
    ++reportRequestId;
    reportLoading = false;
    reportDashboard = null;
    reportData = {};
    reportError = "";
    saveState();
    render();
    showOrderToast("Table name saved. Existing QR codes still work.", "success");
  } catch {
    if (tableRenameIsCurrent(draft)) draft.error = "The table name could not be saved. Check your access and try again.";
  } finally {
    if (tableRenameDraft === draft) {
      draft.busy = false;
      renderTableAdmin();
    }
  }
}

function renderTableAdmin() {
  if (tableRenameDraft && !tableRenameIsCurrent(tableRenameDraft)) tableRenameDraft = null;
  const list = document.getElementById("tableAdminList");
  list.innerHTML = allTables()
    .map((table) => {
      const hasOpenOrders = openOrdersForTable(table.id).length > 0;
      return `
        <div class="table-admin-row">
          <div>
            <strong>${escapeHtml(table.name)}</strong>
            ${tableRenameDraft?.tableId === table.id ? `<form data-table-rename-form class="table-rename-form">
              <label for="tableRenameInput">Table display name</label>
              <input id="tableRenameInput" name="tableDisplayName" value="${escapeHtml(tableRenameDraft.name)}" ${tableRenameDraft.busy ? "disabled" : ""} aria-describedby="tableRenameHelp tableRenameError">
              <p id="tableRenameHelp" class="muted">Existing QR codes and orders stay linked to this table. Duplicate display names are allowed.</p>
              <p id="tableRenameError" role="alert">${escapeHtml(tableRenameDraft.error)}</p>
              <div class="status-buttons">
                <button type="submit" class="primary-button" ${tableRenameDraft.busy ? "disabled" : ""}>${tableRenameDraft.busy ? "Saving…" : "Save"}</button>
                <button type="button" class="ghost-button" data-cancel-table-rename ${tableRenameDraft.busy ? "disabled" : ""}>Cancel</button>
              </div>
            </form>` : ""}
            <p class="muted">${issuedQrUrl(table) ? "Current token QR is available in this session." : hasUnrecoverablePublicQrToken(table) ? "An active QR exists. Reprint from your saved QR package. If it is missing, contact your administrator before rotating." : "No QR generated in this session."}</p>
          </div>
          <span class="status-buttons">
            ${canRenameTable(table) ? `<button type="button" class="ghost-button" data-rename-table="${escapeHtml(table.id)}" ${tableRenameDraft?.busy ? "disabled" : ""}>Rename</button>` : ""}
            <button class="ghost-button" data-copy-table="${table.id}">Copy</button>
            <button class="ghost-button" data-reset-token="${table.id}" ${canManagePublicQrTokens() ? "" : "disabled"}>${qrCardActionLabel(table)}</button>
            <button class="ghost-button" data-delete-table="${table.id}" ${hasOpenOrders || allTables().length === 1 ? "disabled" : ""}>Delete</button>
          </span>
        </div>
      `;
    })
    .join("");

  list.querySelectorAll("[data-rename-table]").forEach((button) => {
    button.addEventListener("click", () => startTableRename(button.dataset.renameTable));
  });
  list.querySelectorAll("[data-table-rename-form]").forEach((form) => {
    form.addEventListener("submit", saveTableRename);
    form.elements.tableDisplayName.addEventListener("input", (event) => {
      if (tableRenameDraft && !tableRenameDraft.busy) tableRenameDraft.name = event.target.value;
    });
  });
  list.querySelectorAll("[data-cancel-table-rename]").forEach((button) => button.addEventListener("click", cancelTableRename));

  list.querySelectorAll("[data-copy-table]").forEach((button) => {
    button.addEventListener("click", () => {
      const table = allTables().find((entry) => entry.id === button.dataset.copyTable);
      if (table && issuedQrUrl(table)) copyText(issuedQrUrl(table));
    });
  });

  list.querySelectorAll("[data-reset-token]").forEach((button) => {
    button.addEventListener("click", async () => {
      const table = allTables().find((entry) => entry.id === button.dataset.resetToken);
      if (!table) return;
      try { await issueQrForTable(table, { rotate: Boolean(issuedQrUrl(table) || table.hasActivePublicQrToken) }); renderTableAdmin(); }
      catch (error) { showOrderToast(`QR rotation failed: ${error.message}`, "warning"); }
    });
  });

  list.querySelectorAll("[data-delete-table]").forEach((button) => {
    button.addEventListener("click", () => {
      deleteTable(button.dataset.deleteTable);
    });
  });
}

function renderQrCanvases() {
  document.querySelectorAll("[data-qr-table]").forEach((canvas) => {
    const table = allTables().find((entry) => entry.id === canvas.dataset.qrTable);
    if (!table) return;
    const url = issuedQrUrl(table);
    if (url) drawQrCanvas(canvas, url);
  });
}

function downloadQrPng(tableId) {
  const table = allTables().find((entry) => entry.id === tableId);
  if (!table || !issuedQrUrl(table) || !canExportIssuedQr()) return;
  const canvas = qrCanvasForTable(table);

  const link = document.createElement("a");
  link.download = `${table.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "table"}-qr.png`;
  link.href = canvas.toDataURL("image/png");
  link.click();
}

function downloadAllQrCodes() {
  try { qrTablesForExport(); } catch (error) { showOrderToast(error.message, "warning"); return; }
  renderQrCanvases();
  const tables = allTables();
  if (!tables.length) return;
  const columns = tables.length > 4 ? 3 : 2;
  const cardWidth = 320;
  const cardHeight = 380;
  const canvas = document.createElement("canvas");
  canvas.width = columns * cardWidth;
  canvas.height = Math.ceil(tables.length / columns) * cardHeight;
  const context = canvas.getContext("2d");
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.textAlign = "center";
  tables.forEach((table, index) => {
    const source = qrCanvasForTable(table);
    const x = (index % columns) * cardWidth;
    const y = Math.floor(index / columns) * cardHeight;
    context.strokeStyle = "#ded4c7";
    context.strokeRect(x + 12, y + 12, cardWidth - 24, cardHeight - 24);
    context.fillStyle = "#211b18";
    context.font = "700 22px Arial";
    context.fillText(restaurant().name, x + cardWidth / 2, y + 48);
    context.drawImage(source, x + 50, y + 66, 220, 220);
    context.font = "700 20px Arial";
    context.fillText(table.name, x + cardWidth / 2, y + 315);
    context.font = "15px Arial";
    context.fillText("Scan to order", x + cardWidth / 2, y + 342);
  });
  const link = document.createElement("a");
  link.download = `${(restaurant().slug || restaurant().name).toLowerCase().replace(/[^a-z0-9]+/g, "-")}-all-table-qr-codes.png`;
  link.href = canvas.toDataURL("image/png");
  link.click();
}

function renderQrPrintCard(table, qrDataUrl) {
  const profile = restaurant();
  return `
    <article class="print-qr-card">
      <img class="print-qr-logo" src="${escapeHtml(fullLogoFor(profile))}" alt="${escapeHtml(profile.name)} logo">
      <h2>${escapeHtml(profile.name)}</h2>
      <p class="print-qr-subtitle">Japanese QR table ordering</p>
      <img class="print-qr-image" src="${qrDataUrl}" alt="QR code for ${escapeHtml(table.name)}">
      <h3>${escapeHtml(table.name)}</h3>
      <p>Scan to order from your table.</p>
      <small>${escapeHtml(issuedQrUrl(table) || "QR not generated")}</small>
    </article>
  `;
}

function printQrSheet() {
  try { qrTablesForExport(); } catch (error) { showOrderToast(error.message, "warning"); return; }
  renderQrCanvases();
  const cards = allTables()
    .map((table) => {
      const canvas = qrCanvasForTable(table);
      return renderQrPrintCard(table, canvas.toDataURL("image/png"));
    })
    .join("");

  setPrintContent(`<section class="print-qr-sheet">${cards}</section>`);
  printPreparedContent();
}

function renderBrand() {
  const profile = restaurant();
  document.getElementById("restaurantTitle").textContent = profile.name;
  document.getElementById("brandSubtitle").textContent = profile.subtitle || defaultRestaurant.subtitle;
  document.getElementById("openStatus").textContent = state.tableLoadError ? "Status unknown" : profile.isOpen ? "Open" : "Closed";
  document.getElementById("openStatus").className = `status-pill ${profile.isOpen ? "ready" : ""}`;

  const logo = document.getElementById("brandLogo");
  const headerLogo = headerLogoFor(profile);
  if (headerLogo) {
    logo.innerHTML = `<img src="${headerLogo}" alt="${escapeHtml(profile.name)} logo">`;
  } else {
    logo.textContent = profile.name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((word) => word[0])
      .join("")
      .toUpperCase();
  }
  document.getElementById("authBrandLogo").innerHTML = logo.innerHTML;
}

function renderProfileForm() {
  const profile = restaurant();
  document.getElementById("restaurantName").value = profile.name;
  document.getElementById("restaurantSubtitle").value = profile.subtitle;
  document.getElementById("restaurantPhone").value = profile.phone;
  document.getElementById("restaurantTaxId").value = profile.taxId;
  document.getElementById("restaurantAddress").value = profile.address;
  document.getElementById("restaurantTaxRate").value = profile.taxRate;
  document.getElementById("restaurantIsOpen").value = profile.isOpen ? "open" : "closed";
}

function renderThemeForm() {
  const profile = restaurant();
  const theme = currentTheme();
  document.getElementById("themePreset").innerHTML = Object.entries(themePresets)
    .map(([id, preset]) => `<option value="${id}">${escapeHtml(preset.label)}</option>`)
    .join("");
  document.getElementById("themePreset").value = profile.themePreset || "classic";
  document.getElementById("primaryColor").value = profile.primaryColor || theme.accent;
  document.getElementById("menuLayout").value = profile.menuLayout || "grid";
  document.getElementById("showPhotos").checked = profile.showPhotos !== false;
  document.getElementById("themePreview").innerHTML = `
    <div class="preview-swatch" style="background:${escapeHtml(profile.primaryColor || theme.accent)}"></div>
    <div>
      <strong>${escapeHtml(theme.label)}</strong>
      <p class="muted">${escapeHtml(profile.menuLayout || "grid")} layout - photos ${profile.showPhotos === false ? "hidden" : "shown"}</p>
    </div>
  `;
}

function printKitchen() {
  const firstNewOrder = state.orders.find((order) => order.status === "New");
  if (!firstNewOrder) return;
  setPrintContent(renderPrintOrder(firstNewOrder, "Kitchen Docket"));
  printPreparedContent();
}

function printInvoice(tableId) {
  const table = allTables().find((entry) => entry.id === tableId);
  const orders = table ? openOrdersForTable(table.id) : [];
  // Both the invoice button and top-bar shortcut enter here. During a refresh
  // even previously settled orders may still be awaiting their summaries.
  if (!canRecordAuthoritativePayment() || !orders.length ||
      orders.some(order => order.financialSyncUnavailable || order.paymentAttempt)) {
    showOrderToast("Check the open table and wait for payment confirmation before printing.", "warning");
    return;
  }
  const profile = restaurant();
  const lines = orders.flatMap((order) => order.items);
  const financialOrders = orders.map(order => order.authoritativePaymentSummary
    ? { ...order, total: order.authoritativePaymentSummary.totalCents / 100, items: [] } : order);
  const subtotal = financialOrders.reduce((sum, order) => sum + orderSubtotal(order), 0);
  const tax = financialOrders.reduce((sum, order) => sum + orderTax(order), 0);
  const total = financialOrders.reduce((sum, order) => sum + orderTotal(order), 0);
  const remainingCents = orders.reduce((sum, order) => sum + (order.authoritativePaymentSummary?.remainingCents ?? paymentAmountCents(order)), 0);
  setPrintContent(`
    <h2>${escapeHtml(table.name)}</h2>
    <p>${escapeHtml(profile.name)}</p>
    <p>${escapeHtml(profile.address || "")}</p>
    <p>${escapeHtml(profile.phone || "")}</p>
    <hr>
    ${lines
      .map((item) => `<p>${item.quantity} x ${escapeHtml(item.name)}<br>${escapeHtml(optionSummary(item.options) || "No options")}<br>${money(item.price * item.quantity)}</p>`)
      .join("")}
    <hr>
    <p>Subtotal ex. GST: ${money(subtotal)}</p>
    <p>GST included: ${money(tax)}</p>
    <p>Total: ${money(total)}</p>
    <p>Already paid: ${money((Math.round(total * 100) - remainingCents) / 100)}</p>
    <h3>Amount due: ${money(remainingCents / 100)}</h3>
  `);
  printPreparedContent();
}

function printDailyReport() {
  if (!reportDashboard || !reportData[activeReportTab]) {
    showOrderToast("Load the report before printing.", "warning");
    return;
  }
  const workspace = document.getElementById("reportWorkspace");
  setPrintContent(`
    <h2>${escapeHtml(REPORT_TAB_LABELS[activeReportTab])} Report</h2>
    <p>${escapeHtml(restaurant().name)}</p>
    <p>${escapeHtml(reportRangeText())}</p>
    <hr>
    <p>Today's sales: ${money(reportDashboard.today_sales || 0)}</p>
    <p>Orders today: ${Number(reportDashboard.orders_today) || 0}</p>
    <p>Active tables: ${Number(reportDashboard.active_tables) || 0}</p>
    <hr>
    ${workspace?.innerHTML || "<p>No report data.</p>"}
  `);
  printPreparedContent();
}

function reportCsvRows() {
  const data = reportData[activeReportTab] || {};
  if (activeReportTab === "sales") return [
    ["Period", "Sales", "Orders", "Average order"],
    ...(data.rows || []).map((row) => [row.period_start, row.sales, row.order_count, row.average_order_value])
  ];
  if (activeReportTab === "menu") return [
    ["Section", "Name", "Quantity", "Revenue"],
    ...(data.top_items || []).map((row) => ["Best-selling", row.item_name, row.quantity, row.revenue]),
    ...(data.lowest_items || []).map((row) => ["Lowest-selling", row.item_name, row.quantity, row.revenue]),
    ...(data.categories || []).map((row) => ["Category", row.category_name, row.quantity, row.revenue])
  ];
  if (activeReportTab === "tables") return [
    ["Table", "Sales", "Orders", "Average spend"],
    ...(data.rows || []).map((row) => [row.table_name, row.sales, row.order_count, row.average_spend])
  ];
  if (activeReportTab === "hourly") return [
    ["Hour", "Orders", "Sales"],
    ...(data.rows || []).map((row) => [`${String(row.hour).padStart(2, "0")}:00`, row.order_count, row.sales])
  ];
  return [
    ["Completed orders", "Cancelled orders", "Average preparation minutes", "Average order value", "Completed sales"],
    [data.completed_orders, data.cancelled_orders, data.average_preparation_minutes ?? "", data.average_order_value, data.completed_sales]
  ];
}

function csvCell(value) {
  const text = String(value ?? "");
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

function exportCurrentReportCsv() {
  if (!reportData[activeReportTab]) {
    showOrderToast("Load the report before exporting.", "warning");
    return;
  }
  const csv = `\uFEFF${reportCsvRows().map((row) => row.map(csvCell).join(",")).join("\r\n")}`;
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `aveniq-${activeReportTab}-${currentReportRange().from}-to-${currentReportRange().to}.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function renderPrintOrder(order, title) {
  const profile = restaurant();
  const table = allTables().find((entry) => entry.id === order.tableId);
  return `
    <h2>${title}</h2>
    <p>${escapeHtml(profile.name)}</p>
    <p>Order #${order.number}</p>
    <p>${escapeHtml(table?.name || "Table")} - ${order.createdLabel}</p>
    <hr>
    ${order.items
      .map((item) => `<p><strong>${item.quantity} x</strong> ${escapeHtml(item.name)}<br>${escapeHtml(optionSummary(item.options) || "No options")}</p>`)
      .join("")}
    ${order.note ? `<hr><p>Note: ${escapeHtml(order.note)}</p>` : ""}
  `;
}

function cloudProfilePayload(profile) {
  const logoUrl = !profile.logoData
    ? ""
    : /^https?:\/\//.test(profile.logoData) || profile.logoData.startsWith("/assets/")
      ? profile.logoData
      : DEFAULT_LOGO_DATA;
  return {
    ...profile,
    logoUrl,
    themeConfig: {
      themePreset: profile.themePreset,
      primaryColor: profile.primaryColor,
      menuLayout: profile.menuLayout,
      showPhotos: profile.showPhotos,
      logoWatermarkData: profile.logoWatermarkData,
      logoFullData: profile.logoFullData || "",
      logoMarkData: profile.logoMarkData || "",
      logoRoundData: profile.logoRoundData || "",
      faviconData: profile.faviconData || "",
      headerBackgroundColor: profile.headerBackgroundColor || "",
      logo_mark_url: profile.logoMarkData || profile.logo_mark_url || "",
      logo_round_url: profile.logoRoundData || profile.logo_round_url || "",
      logo_full_url: profile.logoFullData || profile.logo_full_url || "",
      favicon_url: profile.faviconData || profile.favicon_url || "",
      header_background_color: profile.headerBackgroundColor || profile.header_background_color || ""
    }
  };
}

async function saveProfileToCloud(profile, successMessage) {
  if (!window.TableOrderCloud?.updateRestaurantProfile || !staffUser || !profile.cloudId) {
    showOrderToast(
      !staffUser
        ? "Saved locally. Staff login is required for cloud sync."
        : !profile.cloudId
          ? "Saved locally. Load Cloud Data first for cloud sync."
          : "Saved on this device.",
      "success"
    );
    return;
  }

  try {
    await window.TableOrderCloud.updateRestaurantProfile(profile.cloudId, cloudProfilePayload(profile));
    showOrderToast(successMessage, "success");
    await loadCloudDataIntoApp({ silent: true });
  } catch (error) {
    showOrderToast(`Saved locally, cloud save failed: ${error.message}`, "warning");
  }
}

async function saveRestaurantProfile(event) {
  event.preventDefault();

  const current = restaurant();
  const logoFile = document.getElementById("restaurantLogo").files[0];
  const logoData = logoFile ? await readPhotoAsDataUrl(logoFile) : current.logoData;
  const savedProfile = {
    ...current,
    name: document.getElementById("restaurantName").value.trim() || defaultRestaurant.name,
    subtitle: document.getElementById("restaurantSubtitle").value.trim() || defaultRestaurant.subtitle,
    phone: document.getElementById("restaurantPhone").value.trim(),
    taxId: document.getElementById("restaurantTaxId").value.trim(),
    address: document.getElementById("restaurantAddress").value.trim(),
    taxRate: Number(document.getElementById("restaurantTaxRate").value) || 0,
    isOpen: document.getElementById("restaurantIsOpen").value === "open",
    logoData,
    logoWatermarkData: logoFile ? logoData : current.logoWatermarkData
  };

  state.restaurant = savedProfile;
  saveState();
  render();

  await saveProfileToCloud(savedProfile, "Restaurant profile saved to cloud.");
}

async function saveThemeSettings(event) {
  event.preventDefault();
  state.restaurant = {
    ...restaurant(),
    themePreset: document.getElementById("themePreset").value,
    primaryColor: document.getElementById("primaryColor").value,
    menuLayout: document.getElementById("menuLayout").value,
    showPhotos: document.getElementById("showPhotos").checked
  };
  saveState();
  render();
  await saveProfileToCloud(restaurant(), "Theme settings saved to cloud.");
}

function applyPresetColor() {
  const preset = themePresets[document.getElementById("themePreset").value] || themePresets.classic;
  document.getElementById("primaryColor").value = preset.accent;
  state.restaurant = {
    ...restaurant(),
    themePreset: document.getElementById("themePreset").value,
    primaryColor: preset.accent,
    menuLayout: document.getElementById("menuLayout").value,
    showPhotos: document.getElementById("showPhotos").checked
  };
  saveState();
  render();
}

function samplePhotoForItem(item) {
  const text = `${item.name} ${item.category}`.toLowerCase();
  if (/ramen|noodle|udon/.test(text)) return samplePhotoUrls.Ramen;
  if (/salad|kimchi|wakame|seaweed|vegetable/.test(text)) return samplePhotoUrls.Salad;
  if (/tempura|karaage|prawn|fried|gyoza|tofu/.test(text)) return samplePhotoUrls.Tempura;
  return samplePhotoUrls.Sushi;
}

function photoInputForItem(itemId) {
  return [...document.querySelectorAll("[data-photo-url]")].find((input) => input.dataset.photoUrl === itemId) || null;
}

async function saveMenuItemPhoto(itemId) {
  const item = itemById(itemId);
  const input = photoInputForItem(itemId);
  if (!item || !input) return;

  const photoUrl = normalizePhotoUrl(input.value);
  input.value = photoUrl;
  item.photoData = photoUrl;
  saveState();
  renderMenu();

  if (!item.cloudId || !window.TableOrderCloud?.updateMenuItemPhoto || !staffUser) {
    showOrderToast(item.cloudId ? "Photo saved locally. Staff login is required for cloud sync." : "Photo saved locally.", "success");
    return;
  }

  try {
    await window.TableOrderCloud.updateMenuItemPhoto(item.cloudId, photoUrl);
    showOrderToast("Photo URL saved to cloud.", "success");
    await loadCloudDataIntoApp({ silent: true });
  } catch (error) {
    showOrderToast(`Photo cloud save failed: ${error.message}`, "warning");
  }
}

async function addTable(event) {
  event.preventDefault();
  const nameInput = document.getElementById("tableName");
  const name = nameInput.value.trim();
  if (!name) return;

  const table = {
    id: `table_${Date.now()}`,
    name
  };

  state.tables = [...allTables(), table];
  selectedTableId = table.id;
  selectedFrontTableId = table.id;
  nameInput.value = "";
  saveState();
  render();

  if (!window.TableOrderCloud?.createRestaurantTable || !staffUser || !restaurant().cloudId) {
    showOrderToast(!staffUser ? "Table saved locally. Staff login is required for cloud sync." : "Table saved locally.", "success");
    return;
  }

  try {
    const rows = await window.TableOrderCloud.createRestaurantTable(restaurant().cloudId, table, allTables().length);
    const created = rows?.[0];
    if (created) table.cloudId = created.id;
    saveState();
    showOrderToast("Table saved to cloud.", "success");
    await loadCloudDataIntoApp({ silent: true });
  } catch (error) {
    showOrderToast(`Table cloud save failed: ${error.message}`, "warning");
  }
}

async function deleteTable(tableId) {
  if (openOrdersForTable(tableId).length > 0 || allTables().length === 1) return;
  const table = allTables().find((entry) => entry.id === tableId);

  state.tables = allTables().filter((table) => table.id !== tableId);
  if (selectedTableId === tableId) selectedTableId = state.tables[0].id;
  if (selectedFrontTableId === tableId) selectedFrontTableId = state.tables[0].id;
  saveState();
  render();

  if (!table?.cloudId || !window.TableOrderCloud?.deactivateRestaurantTable || !staffUser) {
    showOrderToast(table?.cloudId ? "Table deleted locally. Staff login is required for cloud sync." : "Table deleted locally.", "success");
    return;
  }

  try {
    await window.TableOrderCloud.deactivateRestaurantTable(table.cloudId);
    showOrderToast("Table deleted from cloud.", "success");
    await loadCloudDataIntoApp({ silent: true });
  } catch (error) {
    showOrderToast(`Table delete cloud save failed: ${error.message}`, "warning");
  }
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.select();
    document.execCommand("copy");
    textarea.remove();
  }
}

function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = "";
  let quoted = false;

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    const next = text[index + 1];

    if (char === '"' && quoted && next === '"') {
      cell += '"';
      index += 1;
    } else if (char === '"') {
      quoted = !quoted;
    } else if (char === "," && !quoted) {
      row.push(cell.trim());
      cell = "";
    } else if ((char === "\n" || char === "\r") && !quoted) {
      if (char === "\r" && next === "\n") index += 1;
      row.push(cell.trim());
      if (row.some((value) => value !== "")) rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += char;
    }
  }

  row.push(cell.trim());
  if (row.some((value) => value !== "")) rows.push(row);
  return rows;
}

function parseMenuCsv(text) {
  const rows = parseCsv(text);
  if (rows.length < 2) return { items: [], errors: ["CSV needs a header row and at least one menu item."] };

  const headers = rows[0].map((header) => header.toLowerCase().replace(/\s+/g, ""));
  const indexOf = (...names) => names.map((name) => headers.indexOf(name)).find((index) => index >= 0);
  const nameIndex = indexOf("name", "dish", "dishname", "item");
  const categoryIndex = indexOf("category", "section");
  const priceIndex = indexOf("price", "amount");
  const descriptionIndex = indexOf("description", "desc");
  const tagsIndex = indexOf("tags", "tag");
  const optionIndex = indexOf("optiontemplate", "options", "modifier", "modifiers");

  if (nameIndex === undefined || categoryIndex === undefined || priceIndex === undefined) {
    return { items: [], errors: ["CSV must include name, category and price columns."] };
  }

  const errors = [];
  const items = rows.slice(1).flatMap((row, rowIndex) => {
    const name = row[nameIndex]?.trim();
    const category = row[categoryIndex]?.trim();
    const price = Number(row[priceIndex]);

    if (!name || !category || Number.isNaN(price)) {
      errors.push(`Row ${rowIndex + 2} skipped: name, category or price is invalid.`);
      return [];
    }

    return [
      {
        id: `import_${Date.now()}_${rowIndex}`,
        category,
        name,
        price,
        tags: (row[tagsIndex] || "")
          .split(/[|;]/)
          .flatMap((value) => value.split(","))
          .map((tag) => tag.trim())
          .filter(Boolean),
        description: row[descriptionIndex]?.trim() || "Imported menu item.",
        photo: `photo-${((allMenuItems().length + rowIndex) % 4) + 1}`,
        photoData: "",
        optionTemplate: normalizeOptionTemplate(row[optionIndex]),
        soldOut: false
      }
    ];
  });

  return { items, errors };
}

function renderImportPreview(items, errors = []) {
  const preview = document.getElementById("importPreview");
  document.getElementById("importCsv").disabled = !items.length;

  const errorHtml = errors.length
    ? `<div class="import-errors">${errors.map((error) => `<p>${escapeHtml(error)}</p>`).join("")}</div>`
    : "";

  if (!items.length) {
    preview.innerHTML = `${errorHtml}<div class="empty-state">No valid menu items ready to import.</div>`;
    return;
  }

  preview.innerHTML = `
    ${errorHtml}
    <div class="import-summary">${items.length} item${items.length === 1 ? "" : "s"} ready to import.</div>
    ${items
      .slice(0, 10)
      .map(
        (item) => `
          <div class="line-row">
            <span>${escapeHtml(item.name)}<p class="muted">${escapeHtml(item.category)} - ${escapeHtml(optionTemplateLabel(item.optionTemplate))}</p></span>
            <strong>${money(item.price)}</strong>
          </div>
        `
      )
      .join("")}
    ${items.length > 10 ? `<p class="muted">Showing first 10 items.</p>` : ""}
  `;
}

function previewCsvImport() {
  const csv = document.getElementById("csvText").value.trim();
  if (!csv) {
    importPreviewItems = [];
    renderImportPreview([], ["Paste CSV text or choose a CSV file first."]);
    return;
  }
  const result = parseMenuCsv(csv);
  importPreviewItems = result.items;
  renderImportPreview(result.items, result.errors);
}

function importCsvPreview() {
  if (!importPreviewItems.length) return;
  state.menuItems = [...importPreviewItems, ...allMenuItems()];
  importPreviewItems = [];
  document.getElementById("csvText").value = "";
  document.getElementById("csvFile").value = "";
  saveState();
  render();
  setView("customer");
}

function clearCsvImport() {
  importPreviewItems = [];
  document.getElementById("csvText").value = "";
  document.getElementById("csvFile").value = "";
  renderImportPreview([]);
}

function handleCsvFile(event) {
  const file = event.target.files[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = () => {
    document.getElementById("csvText").value = reader.result;
    previewCsvImport();
  };
  reader.readAsText(file);
}

function downloadSampleCsv() {
  const csv = [
    "name,category,price,description,tags,optionTemplate",
    '"Salt Pepper Squid",Mains,18.8,"Crispy squid with chilli and shallots","Popular;Spicy",spiceAddons',
    '"Beef Noodle Soup",Noodles,16.5,"Slow cooked beef noodle soup",Chef,size',
    '"Lemon Iced Tea",Drinks,6.5,"Fresh lemon black tea",Cold,drink'
  ].join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "tableorder-menu-sample.csv";
  link.click();
  URL.revokeObjectURL(url);
}

async function checkDatabaseConnection() {
  const status = document.getElementById("databaseStatus");
  if (!status) return;

  status.className = "database-status checking";
  status.innerHTML = `
    <span class="status-dot"></span>
    <div>
      <strong>Checking Supabase...</strong>
      <p class="muted">Local storage remains active during this check.</p>
    </div>
  `;

  try {
    if (isAuthenticatedDashboardRoute()) {
      if (!staffUser?.restaurantId) {
        status.className = "database-status checking";
        status.innerHTML = `<span class="status-dot"></span><div><strong>Waiting for authenticated restaurant context</strong><p class="muted">Dashboard catalogue loading has not started.</p></div>`;
        return;
      }
      const cloud = await window.TableOrderCloud.loadRestaurantData();
      status.className = "database-status connected";
      status.innerHTML = `<span class="status-dot"></span><div><strong>Authenticated restaurant catalogue connected</strong><p class="muted">${cloud.menuItems.length} current menu items found.</p></div>`;
      return;
    }
    const restaurantRow = await window.TableOrderCloud.checkConnection();
    if (!restaurantRow) {
      status.className = "database-status warning";
      status.innerHTML = `
        <span class="status-dot"></span>
        <div>
          <strong>Connected, restaurant seed missing</strong>
          <p class="muted">Run supabase-schema.sql in the Supabase SQL Editor.</p>
        </div>
      `;
      return;
    }

    status.className = "database-status connected";
    status.innerHTML = `
      <span class="status-dot"></span>
      <div>
        <strong>Connected to ${escapeHtml(restaurantRow.name)}</strong>
        <p class="muted">Project ${escapeHtml(window.TableOrderCloud.config.url)}</p>
      </div>
    `;
  } catch (error) {
    const schemaMissing = error.status === 404 || error.code === "PGRST205" || error.code === "42P01";
    status.className = `database-status ${schemaMissing ? "warning" : "error"}`;
    status.innerHTML = `
      <span class="status-dot"></span>
      <div>
        <strong>${schemaMissing ? "Project connected, schema pending" : "Supabase connection failed"}</strong>
        <p class="muted">${schemaMissing ? "Run supabase-schema.sql in the SQL Editor." : escapeHtml(error.message)}</p>
      </div>
    `;
  }
}

function setDatabaseStatus(kind, title, detail) {
  const status = document.getElementById("databaseStatus");
  if (!status) return;
  status.className = `database-status ${kind}`;
  status.innerHTML = `
    <span class="status-dot"></span>
    <div>
      <strong>${escapeHtml(title)}</strong>
      <p class="muted">${escapeHtml(detail)}</p>
    </div>
  `;
}

function cloudMenuPayload() {
  return allMenuItems().map((item) => ({
    id: item.id,
    category: item.category,
    name: item.name,
    description: item.description,
    price: item.price,
    tags: item.tags || [],
    photoUrl: normalizePhotoUrl(item.photoData),
    optionTemplate: item.optionTemplate || "none",
    optionConfig: Array.isArray(item.optionConfig) ? item.optionConfig : optionConfigForTemplate(item.optionTemplate),
    soldOut: itemSoldOut(item)
  }));
}

async function uploadCurrentMenuToCloud() {
  const button = document.getElementById("uploadCloudMenu");
  button.disabled = true;
  setDatabaseStatus("checking", "Uploading menu...", "Keeping the local menu until Supabase confirms success.");

  try {
    const insertedCount = await window.TableOrderCloud.bootstrapMenu(cloudMenuPayload());
    setDatabaseStatus("connected", "Menu uploaded", `${insertedCount || allMenuItems().length} items added to Supabase.`);
    await loadCloudDataIntoApp();
  } catch (error) {
    const alreadyInitialized = String(error.message).includes("MENU_ALREADY_INITIALIZED");
    setDatabaseStatus(
      alreadyInitialized ? "warning" : "error",
      alreadyInitialized ? "Cloud menu already exists" : "Menu upload failed",
      alreadyInitialized ? "Use Load Cloud Data to read the existing menu." : error.message
    );
  } finally {
    button.disabled = false;
  }
}

async function importDashboardSampleMenu() {
  const button = document.getElementById("importDashboardSampleMenu");
  if (!button) return;
  if (!staffUser?.restaurantId || !restaurant().cloudId) {
    showOrderToast("Restaurant data is still loading. Please try again.", "warning");
    return;
  }
  if (allMenuItems().some((item) => item.cloudId)) {
    showOrderToast("This restaurant already has menu items.", "warning");
    return;
  }

  button.disabled = true;
  button.textContent = "Importing…";
  setDatabaseStatus("checking", "Importing sample menu...", "Adding a small test menu to this restaurant.");
  try {
    const items = ONBOARDING_SAMPLE_MENU.map((item, index) => ({
      ...item,
      id: `sample-${index + 1}`,
      tags: [],
      optionTemplate: "none"
    }));
    const count = await window.TableOrderCloud.importSampleMenu(staffUser.restaurantId, items);
    await loadCloudDataIntoApp({ silent: true });
    setDatabaseStatus("connected", "Sample menu imported", `${count} test items are ready for customer ordering.`);
    showOrderToast("Sample menu imported successfully.", "success");
  } catch (error) {
    setDatabaseStatus("error", "Sample menu import failed", error.message);
  } finally {
    button.disabled = false;
    button.textContent = "Import Sample Menu";
  }
}

function setRestaurantTeamError(message = "") {
  const node = document.getElementById("restaurantTeamError");
  if (!node) return;
  node.textContent = message;
  node.classList.toggle("hidden", !message);
}

let staffEditDraft = null;
let staffMutationBusy = false;
let teamRequestEpoch = 0;
let inviteRequestId = null;
const EDITABLE_STAFF_ROLES = ["manager", "staff", "kitchen", "cashier"];

function resetStaffManagementState() {
  staffEditDraft = null; staffMutationBusy = false; inviteRequestId = null;
  restaurantTeamData = { staff: [], invites: [] }; teamRequestEpoch += 1;
  acceptedStaffInvite = null;
  const inviteButton = document.getElementById("createRestaurantInvite");
  if (inviteButton) inviteButton.disabled = false;
  for (const id of ["restaurantTeamList", "disabledRestaurantTeamList", "restaurantInviteList"]) {
    const list = document.getElementById(id);
    if (list) list.innerHTML = "";
  }
}
function teamFence() {
  return { userId: staffUser?.id, restaurantId: staffUser?.restaurantId, role: staffUser?.role, generation: qrSessionGeneration };
}
function teamFenceMatches(fence) {
  return Boolean(fence?.userId && fence.restaurantId && staffUser?.id === fence.userId
    && staffUser?.restaurantId === fence.restaurantId && staffUser?.role === fence.role && qrSessionGeneration === fence.generation);
}
function teamErrorMessage(error) {
  const message = `${error?.code || ""} ${error?.message || ""}`;
  if (/VERSION|CONFLICT|ALREADY_EXISTS|already.*member/i.test(message)) return "This account or invitation has changed. Refresh the team list before trying again.";
  if (/COOLDOWN|rate|429/i.test(message)) return "Please wait 60 seconds before sending another invitation to this email.";
  if (/DENIED|REQUIRED|401|403|permission/i.test(message)) return "Your access has changed. Please sign in again or contact the restaurant Owner.";
  if (/NAME|EMAIL|ROLE|INVALID_REQUEST/i.test(message)) return "Enter a staff name, a valid email and an available role.";
  return "We could not complete that action. Refresh the team list and try again.";
}
function canEditStaff(member) {
  return Boolean(staffUser?.role === "owner" && member?.id && member.user_id !== staffUser.id && member.role !== "owner");
}
function renderRestaurantTeam() {
  const staffList = document.getElementById("restaurantTeamList");
  const disabledList = document.getElementById("disabledRestaurantTeamList");
  const inviteList = document.getElementById("restaurantInviteList");
  if (!staffList || !inviteList) return;
  const members = Array.isArray(restaurantTeamData.staff) ? restaurantTeamData.staff : [];
  const row = member => {
    const editable = canEditStaff(member);
    const draft = editable && staffEditDraft?.id === member.id && teamFenceMatches(staffEditDraft.fence) ? staffEditDraft : null;
    return `<article class="team-row role-${escapeHtml(member.role)}" data-staff-member="${escapeHtml(member.id || member.user_id)}">
      <div><strong>${escapeHtml(member.display_name || member.email || "Account")}</strong><span>${escapeHtml(member.email || "")}  -  ${escapeHtml(STAFF_ROLE_LABELS[member.role] || "Staff")}${member.is_current ? "  -  You" : ""}${member.is_active === false ? "  -  Disabled" : ""}</span></div>
      ${draft ? `<form class="staff-edit-form" id="staffEditForm"><label class="field"><span>Staff name</span><input name="displayName" value="${escapeHtml(draft.name)}" maxlength="100" required ${staffMutationBusy ? "disabled" : ""} /></label>
        <label class="field"><span>Assigned role</span><select name="role" ${staffMutationBusy ? "disabled" : ""}>${EDITABLE_STAFF_ROLES.map(role => `<option value="${role}" ${role === draft.role ? "selected" : ""}>${escapeHtml(STAFF_ROLE_LABELS[role])}</option>`).join("")}</select></label>
        <p class="auth-error ${draft.error ? "" : "hidden"}" role="alert">${escapeHtml(draft.error || "")}</p><div class="team-row-actions"><button class="primary-button" type="submit" ${staffMutationBusy ? "disabled" : ""}>${staffMutationBusy ? "Saving - " : "Save"}</button><button class="ghost-button" type="button" data-cancel-staff ${staffMutationBusy ? "disabled" : ""}>Cancel</button></div></form>`
      : editable ? `<div class="team-row-actions"><button class="ghost-button" type="button" data-edit-staff="${escapeHtml(member.id)}" ${staffMutationBusy ? "disabled" : ""}>Edit</button><button class="ghost-button" type="button" data-toggle-staff="${escapeHtml(member.id)}" ${staffMutationBusy ? "disabled" : ""}>${member.is_active === false ? "Reactivate" : "Disable"}</button></div>` : `<span class="role-badge">${member.role === "owner" ? "Owner  -  protected" : escapeHtml(STAFF_ROLE_LABELS[member.role] || "Staff")}</span>`}
    </article>`;
  };
  staffList.innerHTML = members.filter(m => m.is_active !== false).map(row).join("") || `<div class="empty-state">No active team members.</div>`;
  if (disabledList) disabledList.innerHTML = members.filter(m => m.is_active === false).map(row).join("") || `<div class="empty-state">No disabled team members.</div>`;
  const invites = Array.isArray(restaurantTeamData.invites) ? restaurantTeamData.invites : [];
  inviteList.innerHTML = invites.map(invite => `<article class="team-row invite-row"><div><strong>${escapeHtml(invite.display_name || invite.email)}</strong><span>${escapeHtml(invite.email)}  -  ${escapeHtml(STAFF_ROLE_LABELS[invite.role] || "Staff")}  -  expires ${escapeHtml(new Date(invite.expires_at).toLocaleDateString())}</span></div><div class="team-row-actions"><button class="ghost-button" type="button" data-revoke-team-invite="${escapeHtml(invite.id)}">Revoke</button></div></article>`).join("") || `<div class="empty-state">No pending invitations.</div>`;
  for (const list of [staffList, disabledList].filter(Boolean)) {
    list.querySelectorAll("[data-edit-staff]").forEach(button => button.addEventListener("click", () => startStaffEdit(button.dataset.editStaff)));
    list.querySelectorAll("[data-toggle-staff]").forEach(button => button.addEventListener("click", () => toggleStaffAccess(button.dataset.toggleStaff)));
    list.querySelectorAll("[data-cancel-staff]").forEach(button => button.addEventListener("click", () => { staffEditDraft = null; renderRestaurantTeam(); }));
  }
  document.getElementById("staffEditForm")?.addEventListener("submit", saveStaffEdit);
  inviteList.querySelectorAll("[data-revoke-team-invite]").forEach(button => button.addEventListener("click", async () => {
    const fence = teamFence(); button.disabled = true;
    try { await window.TableOrderCloud.revokeRestaurantInvite(button.dataset.revokeTeamInvite); if (teamFenceMatches(fence)) await loadRestaurantTeam(); }
    catch (error) { if (teamFenceMatches(fence)) setRestaurantTeamError(teamErrorMessage(error)); }
    finally { button.disabled = false; }
  }));
}
function startStaffEdit(id) {
  if (staffMutationBusy) return;
  const member = restaurantTeamData.staff.find(m => m.id === id);
  if (!canEditStaff(member)) return;
  staffEditDraft = { id, name: member.display_name || member.email || "", role: member.role, version: member.version, fence: teamFence() };
  setRestaurantTeamError(""); renderRestaurantTeam();
}
async function applyStaffUpdate(member, input, fence) {
  const updated = await window.TableOrderCloud.updateRestaurantStaff(fence.restaurantId, member.id, input);
  if (!teamFenceMatches(fence)) return false;
  if (!updated || updated.id !== member.id || updated.restaurant_id !== fence.restaurantId || updated.user_id !== member.user_id
    || updated.display_name !== input.displayName || updated.role !== input.role || updated.is_active !== input.isActive
    || !Number.isSafeInteger(updated.version) || updated.version <= input.expectedVersion) throw new Error("STAFF_RESPONSE_MISMATCH");
  restaurantTeamData.staff = restaurantTeamData.staff.map(m => m.id === member.id ? { ...m, ...updated } : m);
  staffEditDraft = null;
  showOrderToast(input.isActive ? "Staff details saved." : "Restaurant access disabled.", "success");
  await loadRestaurantTeam();
  return true;
}
async function saveStaffEdit(event) {
  event.preventDefault();
  const draft = staffEditDraft;
  if (!draft || staffMutationBusy || !teamFenceMatches(draft.fence)) return;
  const member = restaurantTeamData.staff.find(m => m.id === draft.id);
  if (!canEditStaff(member)) return;
  draft.name = event.currentTarget.elements.displayName.value.trim();
  draft.role = event.currentTarget.elements.role.value;
  if (!draft.name || draft.name.length > 100 || !EDITABLE_STAFF_ROLES.includes(draft.role)) {
    draft.error = "Enter a staff name of up to 100 characters and choose a role."; renderRestaurantTeam(); return;
  }
  staffMutationBusy = true; renderRestaurantTeam();
  try { await applyStaffUpdate(member, { displayName: draft.name, role: draft.role, isActive: member.is_active !== false, expectedVersion: draft.version }, draft.fence); }
  catch (error) { if (teamFenceMatches(draft.fence)) { draft.error = teamErrorMessage(error); setRestaurantTeamError(draft.error); } }
  finally { if (teamFenceMatches(draft.fence)) { staffMutationBusy = false; renderRestaurantTeam(); } }
}
async function toggleStaffAccess(id) {
  if (staffMutationBusy) return;
  const member = restaurantTeamData.staff.find(m => m.id === id);
  if (!canEditStaff(member)) return;
  const active = member.is_active === false;
  if (!window.confirm(active ? `Reactivate access for ${member.display_name || member.email}?` : `Disable ${member.display_name || member.email} for this restaurant? Their history and access to other restaurants will be kept.`)) return;
  const fence = teamFence(); staffMutationBusy = true; staffEditDraft = null; setRestaurantTeamError(""); renderRestaurantTeam();
  try { await applyStaffUpdate(member, { displayName: member.display_name || "Staff", role: member.role, isActive: active, expectedVersion: member.version }, fence); }
  catch (error) { if (teamFenceMatches(fence)) setRestaurantTeamError(teamErrorMessage(error)); }
  finally { if (teamFenceMatches(fence)) { staffMutationBusy = false; renderRestaurantTeam(); } }
}
async function loadRestaurantTeam() {
  if (!staffUser?.restaurantId || !["owner", "manager", "platform_admin"].includes(staffUser.role)) return;
  const fence = teamFence(), epoch = ++teamRequestEpoch;
  setRestaurantTeamError("");
  try {
    const data = await window.TableOrderCloud.listRestaurantTeam(fence.restaurantId);
    if (!teamFenceMatches(fence) || epoch !== teamRequestEpoch) return;
    restaurantTeamData = { staff: Array.isArray(data.staff) ? data.staff : [], invites: Array.isArray(data.invites) ? data.invites : [] };
    renderRestaurantTeam();
  } catch (error) { if (teamFenceMatches(fence) && epoch === teamRequestEpoch) setRestaurantTeamError(teamErrorMessage(error)); }
}
async function createRestaurantTeamInvite(event) {
  event.preventDefault();
  const button = document.getElementById("createRestaurantInvite");
  if (button.disabled || !["owner", "manager", "platform_admin"].includes(staffUser?.role)) return;
  const fence = teamFence(); button.disabled = true; setRestaurantTeamError("");
  const input = { email: document.getElementById("restaurantInviteEmail").value.trim(), role: document.getElementById("restaurantInviteRole").value,
    displayName: document.getElementById("restaurantInviteName").value.trim() };
  const signature = JSON.stringify([fence, input]);
  if (inviteRequestId?.signature !== signature) inviteRequestId = { signature, id: window.crypto.randomUUID() };
  const attempt = inviteRequestId;
  try {
    const response = await window.TableOrderCloud.sendStaffInvitation(fence.restaurantId, { ...input, requestId: attempt.id });
    if (!teamFenceMatches(fence)) return;
    if (response?.status !== "accepted") throw new Error("INVITATION_UNAVAILABLE");
    inviteRequestId = null;
    await loadRestaurantTeam();
    showOrderToast(response.delivery === "requested" ? "Invitation email requested. Ask your staff member to check their inbox." : "Invitation saved. Email delivery could not be confirmed; wait 60 seconds before requesting another invitation email.", response.delivery === "requested" ? "success" : "warning");
  } catch (error) { if (teamFenceMatches(fence)) setRestaurantTeamError(teamErrorMessage(error)); }
  finally { if (teamFenceMatches(fence)) button.disabled = false; }
}

async function loadCloudDataIntoApp(options = {}) {
  const silent = Boolean(options?.silent);
  const button = document.getElementById("loadCloudData");
  if (button) button.disabled = true;
  if (!silent) setDatabaseStatus("checking", "Loading cloud data...", "Local storage remains available as fallback.");

  try {
    if (isAuthenticatedDashboardRoute()) { dashboardCatalogueState = "loading"; renderMenu(); }
    const cloud = await window.TableOrderCloud.loadRestaurantData();
    const currentProfile = restaurant();
    state.restaurant = {
      ...currentProfile,
      ...(cloud.restaurant.theme_config || {}),
      slug: cloud.restaurant.slug,
      name: cloud.restaurant.name,
      subtitle: cloud.restaurant.subtitle || currentProfile.subtitle,
      address: cloud.restaurant.address || "",
      phone: cloud.restaurant.phone || "",
      taxId: cloud.restaurant.tax_id || "",
      taxRate: Number(cloud.restaurant.tax_rate) || defaultRestaurant.taxRate,
      timezone: cloud.restaurant.timezone || currentProfile.timezone || "Australia/Sydney",
      isOpen: cloud.restaurant.is_open,
      logoData: cloud.restaurant.logo_url || currentProfile.logoData,
      cloudId: cloud.restaurant.id
    };

    const publicQrTokenMetadataByTableId = new Map((cloud.publicQrTokenMetadata || []).map((metadata) => [metadata.table_id, metadata]));
    publicQrTokenMetadataAvailability = cloud.publicQrTokenMetadataAvailability || "unavailable";
    state.tables = cloud.tables.map((table) => ({
      id: table.local_id || table.id,
      cloudId: table.id,
      name: table.table_name || table.name,
      number: table.table_number,
      hasActivePublicQrToken: Boolean(publicQrTokenMetadataByTableId.get(table.id)?.has_active_token),
      token: ""
    }));
    if (state.tables.length) {
      const requestedToken = APP_ROUTE.area === "order" ? "" : (lockedTableToken || tableTokenFromUrl());
      const requestedTable = requestedToken
        ? state.tables.find((table) => table.token === requestedToken || table.id === requestedToken)
        : null;
      if (requestedTable) {
        lockedTableToken = requestedToken;
        selectedTableId = requestedTable.id;
        selectedFrontTableId = requestedTable.id;
      }
      if (APP_ROUTE.area === "order") {
        selectedTableId = state.tables[0].id;
        selectedFrontTableId = selectedTableId;
      }
    }

    state.menuItems = cloud.menuItems.map((item, index) => ({
      id: item.local_id || item.id,
      cloudId: item.id,
      category: item.category,
      name: item.name,
      description: item.description || "",
      price: Number(item.price),
      tags: Array.isArray(item.tags) ? item.tags : [],
      photo: `photo-${(index % 4) + 1}`,
      categoryId: item.category_id || null,
      photoData: item.image_url || item.photo_url || (cloud.restaurant.slug === "sake-street" ? sakeStreetMenuPhotoUrl(item.name) : ""),
      optionTemplate: item.option_template || "none",
      optionConfig: Array.isArray(item.option_config) ? item.option_config : optionConfigForTemplate(item.option_template),
      soldOut: item.is_available === false || item.sold_out
    }));
    state.soldOutIds = cloud.menuItems.filter((item) => item.is_available === false || item.sold_out).map((item) => item.local_id);
    if (isAuthenticatedDashboardRoute()) dashboardCatalogueState = "ready";

    if (APP_ROUTE.area === "order") delete state.tableLoadError;
    const draftReady = restorePublicOrderDraft();
    if (APP_ROUTE.area !== "order") saveState();
    render();
    if (draftReady === false) return false;
    if (!silent) {
      setDatabaseStatus(
        cloud.menuItems.length ? "connected" : "warning",
        cloud.menuItems.length ? "Cloud data loaded" : "Connected, cloud menu is empty",
        `${cloud.tables.length} tables and ${cloud.menuItems.length} menu items found.`
      );
    }
    return true;
  } catch (error) {
    if (isAuthenticatedDashboardRoute()) { dashboardCatalogueState = "error"; renderMenu(); }
    // Keep a previously loaded table and pending order intact on a failed refresh.
    if (APP_ROUTE.area === "order" && !state.restaurant.cloudId) {
      const invalid = error.code === "P0001" && error.message === "PUBLIC_TOKEN_NOT_FOUND";
      state.restaurant.name = invalid ? "QR code unavailable" : "Menu unavailable";
      state.tableLoadError = invalid
        ? "Ask staff for a current QR code. If you tried to order, check with staff before ordering again."
        : "Check your connection and reload this page.";
      renderBrand();
      renderTablePicker();
      renderCart();
    }
    if (!silent) setDatabaseStatus("error", "Cloud load failed", error.message);
    return false;
  } finally {
    if (button) button.disabled = false;
  }
}

function readPhotoAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    if (!file) {
      resolve("");
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const image = new Image();
      image.onload = () => {
        const maxSize = 900;
        const scale = Math.min(1, maxSize / Math.max(image.width, image.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(image.width * scale));
        canvas.height = Math.max(1, Math.round(image.height * scale));
        const context = canvas.getContext("2d");
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", 0.78));
      };
      image.onerror = () => resolve(reader.result);
      image.src = reader.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

async function addMenuItem(event) {
  event.preventDefault();

  const name = document.getElementById("dishName").value.trim();
  const category = document.getElementById("dishCategory").value.trim();
  const price = Number(document.getElementById("dishPrice").value);
  const description = document.getElementById("dishDescription").value.trim();
  const tags = document
    .getElementById("dishTags")
    .value.split(",")
    .map((tag) => tag.trim())
    .filter(Boolean);
  const optionTemplate = document.getElementById("dishOptionTemplate").value || "none";
  const photoFile = document.getElementById("dishPhoto").files[0];
  const photoUrl = normalizePhotoUrl(document.getElementById("dishPhotoUrl").value);

  if (!name || !category || Number.isNaN(price) || price < 0) return;

  const photoData = photoUrl || (await readPhotoAsDataUrl(photoFile));
  const newItem = {
    id: `custom_${Date.now()}`,
    category,
    name,
    price,
    tags,
    description: description || "Restaurant menu item.",
    photo: `photo-${(allMenuItems().length % 4) + 1}`,
    photoData,
    optionTemplate,
    optionConfig: optionConfigForTemplate(optionTemplate),
    soldOut: false
  };

  state.menuItems = [newItem, ...allMenuItems()];
  saveState();
  event.target.reset();
  activeCategory = "All";
  render();
  setView("customer");

  if (!window.TableOrderCloud?.createMenuItem || !staffUser || !restaurant().cloudId) {
    showOrderToast(!staffUser ? "Dish saved locally. Staff login is required for cloud sync." : "Dish saved locally.", "success");
    return;
  }

  try {
    const rows = await window.TableOrderCloud.createMenuItem(restaurant().cloudId, newItem, 0);
    const created = rows?.[0];
    if (created) newItem.cloudId = created.id;
    saveState();
    showOrderToast("Dish saved to cloud.", "success");
    await loadCloudDataIntoApp({ silent: true });
  } catch (error) {
    showOrderToast(`Dish cloud save failed: ${error.message}`, "warning");
  }
}

function setPrintContent(html) {
  let page = document.querySelector(".print-page");
  if (!page) {
    page = document.createElement("section");
    page.className = "print-page";
    document.body.appendChild(page);
  }
  page.innerHTML = html;
}

function clearPrintContent() {
  document.querySelectorAll(".print-page").forEach((page) => page.remove());
}

function printPreparedContent() {
  const page = document.querySelector(".print-page");
  if (!page) return;
  page.getBoundingClientRect();
  window.print();
}

function openOptionModal(itemId) {
  const item = itemById(itemId);
  if (!item) return;

  optionItemId = itemId;
  document.getElementById("optionTitle").textContent = item.name;
  document.getElementById("optionBasePrice").textContent = money(item.price);
  document.getElementById("optionGroups").innerHTML = modifierGroupsForItem(item)
    .map(
      (group) => `
        <fieldset class="option-group">
          <legend>${escapeHtml(group.name)}</legend>
          ${group.choices
            .map(
              (choice, index) => `
                <label class="option-choice">
                  <input type="radio" name="option_${escapeHtml(group.id)}" value="${escapeHtml(choice.id)}" ${index === 0 ? "checked" : ""} />
                  <span>${escapeHtml(choice.name)}</span>
                  <strong>${choice.price ? `+${money(choice.price)}` : "Included"}</strong>
                </label>
              `
            )
            .join("")}
        </fieldset>
      `
    )
    .join("");

  const dialog = document.getElementById("optionModal");
  dialog.classList.remove("hidden");
  dialog.showModal();
  document.querySelectorAll("#optionGroups input").forEach((input) => input.addEventListener("change", renderOptionTotal));
  renderOptionTotal();
}

function closeOptionModal() {
  optionItemId = "";
  const dialog = document.getElementById("optionModal");
  dialog.close();
  dialog.classList.add("hidden");
}

function selectedOptionsForModal() {
  const item = itemById(optionItemId);
  if (!item) return [];

  return modifierGroupsForItem(item)
    .map((group) => {
      const checked = [...document.querySelectorAll("#optionGroups input")].find((input) => input.name === `option_${group.id}` && input.checked);
      const choice = group.choices.find((entry) => entry.id === checked?.value) || group.choices[0];
      return {
        groupId: group.id,
        groupName: group.name,
        choiceId: choice.id,
        choiceName: choice.name,
        price: choice.price || 0
      };
    })
    .filter(Boolean);
}

function renderOptionTotal() {
  const item = itemById(optionItemId);
  if (!item) return;
  document.getElementById("optionTotal").textContent = money(item.price + optionExtraTotal(selectedOptionsForModal()));
}

function confirmOptionSelection() {
  if (!optionItemId) return;
  addToCart(optionItemId, selectedOptionsForModal());
  closeOptionModal();
}

function loadSoundPreference() {
  try {
    return window.localStorage.getItem(SOUND_STORAGE_KEY) === "true";
  } catch {
    return false;
  }
}

function renderSoundToggle() {
  const button = document.getElementById("soundToggle");
  if (!button) return;
  button.textContent = soundEnabled ? "Sound On" : "Sound Off";
  button.setAttribute("aria-pressed", String(soundEnabled));
  button.title = soundEnabled ? "Kitchen order sound is on" : "Kitchen order sound is off";
  button.classList.toggle("active", soundEnabled);
}

function setSoundEnabled(enabled) {
  soundEnabled = Boolean(enabled);
  try {
    window.localStorage.setItem(SOUND_STORAGE_KEY, String(soundEnabled));
  } catch {
    // The current session still works when storage is unavailable.
  }
  renderSoundToggle();
}

function getKitchenAudioContext() {
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) throw new Error("Audio is not supported by this browser.");
  if (!kitchenAudioContext || kitchenAudioContext.state === "closed") {
    kitchenAudioContext = new AudioContextClass();
  }
  return kitchenAudioContext;
}

async function playKitchenChime() {
  const audioContext = getKitchenAudioContext();
  if (audioContext.state === "suspended") await audioContext.resume();

  const start = audioContext.currentTime;
  [880, 1174].forEach((frequency, index) => {
    const oscillator = audioContext.createOscillator();
    const gain = audioContext.createGain();
    const toneStart = start + index * 0.18;
    oscillator.connect(gain);
    gain.connect(audioContext.destination);
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(0.0001, toneStart);
    gain.gain.exponentialRampToValueAtTime(0.08, toneStart + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, toneStart + 0.16);
    oscillator.start(toneStart);
    oscillator.stop(toneStart + 0.17);
  });
}

const ONBOARDING_SAMPLE_MENU = [
  { category: "Starters", name: "Crispy vegetable dumplings", description: "Five pieces with house dipping sauce.", price: 9.5 },
  { category: "Mains", name: "Grilled chicken rice bowl", description: "Chicken, greens, rice and sesame dressing.", price: 18 },
  { category: "Mains", name: "Market vegetable noodles", description: "Wok-tossed vegetables and noodles.", price: 16.5 },
  { category: "Drinks", name: "Sparkling water", description: "Chilled 330ml bottle.", price: 4 },
  { category: "Dessert", name: "Vanilla mochi", description: "Two pieces.", price: 7 }
];

let ownerAuthMode = "login";
let onboardingStep = 1;
let onboardingRestaurant = null;
let onboardingMenuItems = [];
let platformUser = null;
let platformRestaurants = [];
let inviteAuthMode = "signup";
let restaurantTeamData = { staff: [], invites: [] };

function finishStartup() {
  document.body.classList.remove("startup-pending");
  document.body.removeAttribute("aria-busy");
}

function setGatewayVisible(visible) {
  document.getElementById("accountGateway")?.classList.toggle("hidden", !visible);
  document.body.classList.toggle("account-flow-active", Boolean(visible));
  finishStartup();
}

function setOwnerAuthMode() {
  ownerAuthMode = "login";
  document.getElementById("ownerAuthTitle").textContent = "Sign in to Aveniq";
  document.getElementById("ownerAuthSubmit").textContent = "Log in";
  document.getElementById("ownerPassword").autocomplete = "current-password";
  setOwnerFlowError("");
}

function setOwnerFlowError(message = "", target = "ownerAuthError") {
  const node = document.getElementById(target);
  if (!node) return;
  const friendly = /TENANT_SELECTION_REQUIRED/.test(message)
    ? "Choose a restaurant to continue."
    : /PLATFORM_RESTAURANT_ACCESS_DENIED/.test(message)
      ? "Your platform account needs an active staff membership to open this restaurant workspace."
      : message;
  node.textContent = friendly;
  node.classList.toggle("hidden", !friendly);
}

function renderMobileCustomerControls(entries = cartEntries()) {
  const dock = document.getElementById("mobileCartDock");
  const nav = document.getElementById("mobileBottomNav");
  if (!dock || !nav) return;
  const isCustomer = !staffUser && activeView === "customer" && !["app", "login", "forgot-password", "reset-password"].includes(APP_ROUTE.area);
  const quantity = entries.reduce((sum, entry) => sum + Number(entry.quantity || 0), 0);
  dock.classList.toggle("hidden", !isCustomer || !quantity);
  nav.classList.toggle("hidden", !isCustomer);
  document.getElementById("mobileCartCount").textContent = String(quantity);
  document.getElementById("mobileCartTotal").textContent = money(cartTotal());
}


function showOwnerAuth() {
  setGatewayVisible(true);
  document.getElementById("restaurantSelectionPanel").classList.add("hidden");
  document.getElementById("ownerAuthPanel").classList.remove("hidden");
  document.getElementById("inviteAuthPanel").classList.add("hidden");
  document.getElementById("onboardingWizard").classList.add("hidden");
  document.getElementById("platformConsole").classList.add("hidden");
  setOwnerAuthMode();
}

function showOnboarding(step = 1) {
  setGatewayVisible(true);
  document.getElementById("restaurantSelectionPanel").classList.add("hidden");
  document.getElementById("ownerAuthPanel").classList.add("hidden");
  document.getElementById("inviteAuthPanel").classList.add("hidden");
  document.getElementById("platformConsole").classList.add("hidden");
  document.getElementById("onboardingWizard").classList.remove("hidden");
  setOnboardingStep(step);
}

function setInviteAuthError(message = "", success = false) {
  const node = document.getElementById("inviteAuthError");
  node.textContent = message;
  node.classList.toggle("hidden", !message);
  node.classList.toggle("success-message", Boolean(message && success));
}

function showInviteAuth(message = "") {
  setGatewayVisible(true);
  document.getElementById("restaurantSelectionPanel").classList.add("hidden");
  document.getElementById("ownerAuthPanel").classList.add("hidden");
  document.getElementById("platformConsole").classList.add("hidden");
  document.getElementById("onboardingWizard").classList.add("hidden");
  document.getElementById("inviteAuthPanel").classList.remove("hidden");
  setInviteAuthError(message);
}

function updateInviteAuthMode(mode) {
  inviteAuthMode = mode === "login" ? "login" : "signup";
  const login = inviteAuthMode === "login";
  document.getElementById("inviteAuthTitle").textContent = login ? "Sign in and join the team" : "Join your restaurant team";
  document.getElementById("inviteAuthDescription").textContent = login
    ? "Use the account matching the email address on this invitation."
    : "Create an account using the email address that received this invitation.";
  document.getElementById("inviteAuthSubmit").textContent = login ? "Sign in and accept invite" : "Create account and join";
  document.getElementById("toggleInviteAuthMode").textContent = login ? "Create a new account" : "I already have an account";
  document.getElementById("invitePassword").autocomplete = login ? "current-password" : "new-password";
  setInviteAuthError("");
}

let acceptedStaffInvite = null;
function invitationSessionMatches(session, context) {
  return Boolean(session?.user?.id && session.user.id === context.userId && session._auth_epoch === context.authEpoch);
}
function showInvitePasswordSetup() {
  showInviteAuth();
  document.getElementById("inviteAuthForm").classList.add("hidden");
  document.getElementById("invitePasswordSetupForm").classList.remove("hidden");
  document.getElementById("inviteAuthTitle").textContent = "Your restaurant invitation is accepted";
  document.getElementById("inviteAuthDescription").textContent = "Choose your own password, or keep your existing password and continue. This is your Aveniq password across all restaurants. Your Owner cannot see it.";
}
async function finishStaffInvite(setPassword) {
  const context = acceptedStaffInvite;
  if (!context || invitePasswordBusy) return;
  invitePasswordBusy = true;
  const password = document.getElementById("inviteSetupPassword"), confirm = document.getElementById("inviteSetupConfirm");
  document.getElementById("saveInvitePassword").disabled = true;
  document.getElementById("skipInvitePassword").disabled = true;
  try {
    const session = await window.TableOrderCloud.verifyInvitationSession();
    if (acceptedStaffInvite !== context || !invitationSessionMatches(session, context)) throw new Error("Please sign in again.");
    if (setPassword) {
      if (password.value.length < 8) throw new Error("Use at least 8 characters.");
      if (password.value !== confirm.value) throw new Error("Passwords do not match.");
      await window.TableOrderCloud.setInvitationPassword(password.value, context);
    }
    if (acceptedStaffInvite !== context || !invitationSessionMatches(await window.TableOrderCloud.getSession(), context)) return;
    password.value = ""; confirm.value = "";
    window.location.href = `/dashboard/${encodeURIComponent(context.slug)}/dashboard`;
  } catch (error) { setInviteAuthError(/match|8 characters/.test(error.message) ? error.message : "We could not finish account setup. Please sign in again or try password recovery."); }
  finally { invitePasswordBusy = false; document.getElementById("saveInvitePassword").disabled = false; document.getElementById("skipInvitePassword").disabled = false; }
}
let invitePasswordBusy = false;

async function acceptCurrentRestaurantInvite() {
  const token = window.TableOrderCloud.routeContext().inviteToken;
  if (!token) throw new Error("This invitation link is incomplete.");
  const session = await window.TableOrderCloud.verifyInvitationSession();
  const context = { userId: session.user.id, authEpoch: session._auth_epoch };
  const accepted = await window.TableOrderCloud.acceptRestaurantInvite(token);
  if (!invitationSessionMatches(await window.TableOrderCloud.getSession(), context)) throw new Error("Please sign in again.");
  acceptedStaffInvite = { ...context, slug: accepted.restaurant_slug };
  showInvitePasswordSetup();
}

async function handleInviteAuth(event) {
  event.preventDefault();
  const button = document.getElementById("inviteAuthSubmit");
  const email = document.getElementById("inviteEmail").value.trim();
  const password = document.getElementById("invitePassword").value;
  button.disabled = true;
  setInviteAuthError("");
  clearIssuedQrSessionState();
  try {
    if (inviteAuthMode === "login") {
      await window.TableOrderCloud.signInWithPassword(email, password);
      await acceptCurrentRestaurantInvite();
      return;
    }
    const result = await window.TableOrderCloud.signUp(email, password);
    if (!result?.access_token) {
      setInviteAuthError("Check your email to confirm the account, then open this invitation link again.", true);
      return;
    }
    await acceptCurrentRestaurantInvite();
  } catch (error) {
    setInviteAuthError(/invalid login credentials/i.test(error.message) ? "Email or password is incorrect." : "We could not accept this invitation. Check the invited email address, or ask your restaurant Owner for a new invitation.");
  } finally {
    button.disabled = false;
  }
}

function setOnboardingStep(step) {
  onboardingStep = Math.max(1, Math.min(5, Number(step) || 1));
  document.querySelectorAll("[data-onboarding-step]").forEach((panel) => panel.classList.toggle("hidden", Number(panel.dataset.onboardingStep) !== onboardingStep));
  document.getElementById("onboardingStepLabel").textContent = `Step ${onboardingStep} of 5`;
  document.getElementById("onboardingProgressBar").style.width = `${onboardingStep * 20}%`;
  setOwnerFlowError("", "onboardingError");
  if (onboardingStep === 4) renderOnboardingQrCodes();
  if (onboardingStep === 5) configureOnboardingSuccessLinks();
}

async function handleOwnerAuth(event) {
  event.preventDefault();
  const button = document.getElementById("ownerAuthSubmit");
  const email = document.getElementById("ownerEmail").value.trim();
  const password = document.getElementById("ownerPassword").value;
  button.disabled = true;
  setOwnerFlowError("");
  try {
    await window.TableOrderCloud.signInWithPassword(email, password);
    await continueOwnerSession();
  } catch (error) {
    setOwnerFlowError(/invalid login credentials/i.test(error.message) ? "Email or password is incorrect." : error.message);
  } finally { button.disabled = false; }
}

function showRestaurantSelector(memberships) {
  setGatewayVisible(true);
  for (const id of ["ownerAuthPanel", "inviteAuthPanel", "onboardingWizard", "platformConsole", "passwordRecoveryPanel"]) {
    document.getElementById(id).classList.add("hidden");
  }
  const panel = document.getElementById("restaurantSelectionPanel");
  const list = document.getElementById("restaurantSelectionList");
  list.replaceChildren();
  for (const membership of memberships) {
    const restaurant = Array.isArray(membership.restaurants) ? membership.restaurants[0] : membership.restaurants;
    if (!restaurant?.slug) continue;
    const link = document.createElement("a");
    link.className = "ghost-button";
    link.href = `/dashboard/${encodeURIComponent(restaurant.slug)}/dashboard`;
    link.textContent = restaurant.name || "Restaurant";
    list.appendChild(link);
  }
  panel.classList.remove("hidden");
  document.getElementById("restaurantSelectionTitle").focus();
}

async function continueOwnerSession() {
  try {
    clearIssuedQrSessionState();
    const generation = qrSessionGeneration;
    const initialPath = window.location?.pathname;
    const route = window.TableOrderCloud?.routeContext?.() || APP_ROUTE;
    const restaurantArea = ["dashboard", "kitchen", "frontdesk", "reports", "setup"].includes(route.area);

    if (restaurantArea && route.restaurantSlug) {
      const master = await window.TableOrderCloud.getPlatformProfile();
      if (generation !== qrSessionGeneration) return;
      const profile = master
        ? await window.TableOrderCloud.getPlatformDashboardProfile(route.restaurantSlug)
        : await window.TableOrderCloud.getStaffProfile();
      if (generation !== qrSessionGeneration) return;
      staffUser = profile;
      const isCurrentProfile = () => generation === qrSessionGeneration && staffUser?.id === profile.id
        && staffUser?.restaurantId === profile.restaurantId && staffUser?.role === profile.role;
      beginPaymentFinancialSession(profile);
      onboardingRestaurant = { id: profile.restaurantId, slug: profile.restaurantSlug, name: profile.restaurantName };
      await loadCloudDataIntoApp({ silent: true });
      if (!isCurrentProfile()) return;
      await checkDatabaseConnection();
      if (!isCurrentProfile()) return;
      renderStaffSession();
      startCloudOrderSync();
      if (window.location?.pathname !== initialPath) return;
      const defaultView = profile.role === "kitchen" ? "kitchen"
        : ["staff", "cashier"].includes(profile.role) ? "frontdesk" : "setup";
      if (!setView(route.area === "dashboard" ? defaultView : route.area, { updateUrl: false })) {
        throw new Error("This account does not have access to this screen.");
      }
      setGatewayVisible(false);
      return;
    }

    const master = await window.TableOrderCloud.getPlatformProfile();
    if (master) {
      await showPlatformConsole(master);
      return;
    }
    if (isUnscopedAccountEntry(route)) {
      const memberships = await window.TableOrderCloud.getMemberships();
      if (!memberships.length) {
        const error = new Error("ONBOARDING_REQUIRED");
        error.code = "ONBOARDING_REQUIRED";
        throw error;
      }
      if (memberships.length > 1) {
        showRestaurantSelector(memberships);
        return;
      }
      const restaurant = Array.isArray(memberships[0].restaurants) ? memberships[0].restaurants[0] : memberships[0].restaurants;
      if (!restaurant?.slug) throw new Error("Restaurant access is unavailable. Please contact your administrator.");
      window.location.href = `/dashboard/${encodeURIComponent(restaurant.slug)}/dashboard`;
      return;
    }
    const profile = await window.TableOrderCloud.getStaffProfile();
    staffUser = profile;
    beginPaymentFinancialSession(profile);
    onboardingRestaurant = { id: profile.restaurantId, slug: profile.restaurantSlug, name: profile.restaurantName };
    if (profile.restaurantStatus === "onboarding") {
      await loadCloudDataIntoApp({ silent: true });
      onboardingMenuItems = allMenuItems().filter((item) => item.cloudId);
      const nextStep = !allTables().some((table) => table.cloudId) ? 2 : onboardingMenuItems.length ? 4 : 3;
      showOnboarding(nextStep);
      window.history.replaceState({}, "", `/onboarding?restaurant=${encodeURIComponent(profile.restaurantSlug)}`);
      return;
    }
    const dashboardUrl = `/dashboard/${encodeURIComponent(profile.restaurantSlug)}/dashboard`;
    if (window.location.pathname !== dashboardUrl) window.location.href = dashboardUrl;
  } catch (error) {
    if (error.code === "ONBOARDING_REQUIRED" || error.message === "ONBOARDING_REQUIRED") {
      showOwnerAuth();
      setOwnerFlowError("This account has not been assigned platform or restaurant access.");
      return;
    }
    throw error;
  }
}

function setPlatformError(message = "") {
  const node = document.getElementById("platformError");
  node.textContent = message;
  node.classList.toggle("hidden", !message);
}

function renderPlatformRestaurants() {
  const list = document.getElementById("platformRestaurantList");
  if (!platformRestaurants.length) {
    list.innerHTML = `<div class="empty-state">No restaurants yet. Create your first one.</div>`;
    return;
  }
  list.innerHTML = platformRestaurants.map((entry) => `
    <article class="platform-restaurant-card">
      <div>
        <span class="status-pill ${entry.status === "active" ? "ready" : ""}">${escapeHtml(entry.status || "active")}</span>
        <h3>${escapeHtml(entry.name)}</h3>
        <p class="muted">/${escapeHtml(entry.slug)}${entry.restaurant_type ? ` · ${escapeHtml(entry.restaurant_type)}` : ""}</p>
        <p class="platform-address">${escapeHtml(entry.address || "No address added")}</p>
      </div>
      <div class="platform-card-actions">
        ${entry.canOpenWorkspace
          ? `<span class="muted">Generate a QR from the restaurant dashboard after selecting a table.</span>
            <a class="submit-button" href="/dashboard/${encodeURIComponent(entry.slug)}/dashboard" target="_blank" rel="noopener">Open dashboard</a>`
          : `<span class="muted" role="status">No active staff membership. Request access from a restaurant Owner.</span>`}
      </div>
    </article>
  `).join("");
}

async function loadPlatformRestaurants() {
  const list = document.getElementById("platformRestaurantList");
  list.innerHTML = `<div class="empty-state">Loading restaurants…</div>`;
  try {
    platformRestaurants = await window.TableOrderCloud.loadPlatformRestaurants();
    renderPlatformRestaurants();
  } catch (error) {
    list.innerHTML = `<div class="empty-state">${escapeHtml(error.message)}</div>`;
  }
}

async function showPlatformConsole(master) {
  platformUser = master;
  setGatewayVisible(true);
  document.getElementById("restaurantSelectionPanel").classList.add("hidden");
  document.getElementById("ownerAuthPanel").classList.add("hidden");
  document.getElementById("inviteAuthPanel").classList.add("hidden");
  document.getElementById("onboardingWizard").classList.add("hidden");
  document.getElementById("platformConsole").classList.remove("hidden");
  document.getElementById("platformUserEmail").textContent = master.email;
  window.history.replaceState({}, "", "/platform");
  await loadPlatformRestaurants();
}

async function createPlatformRestaurant(event) {
  event.preventDefault();
  const submit = document.getElementById("platformCreateSubmit");
  submit.disabled = true;
  submit.textContent = "Creating…";
  setPlatformError("");
  try {
    const created = await window.TableOrderCloud.platformCreateRestaurant({
      name: document.getElementById("platformRestaurantName").value.trim(),
      restaurantType: document.getElementById("platformRestaurantType").value,
      phone: document.getElementById("platformRestaurantPhone").value.trim(),
      address: document.getElementById("platformRestaurantAddress").value.trim(),
      tableCount: Number(document.getElementById("platformRestaurantTables").value)
    });
    event.target.reset();
    document.getElementById("platformRestaurantTables").value = "10";
    await loadPlatformRestaurants();
    showOrderToast(`${created.name} created with ${created.table_count} tables.`, "success");
  } catch (error) {
    setPlatformError(error.message);
  } finally {
    submit.disabled = false;
    submit.textContent = "Create restaurant";
  }
}

async function handlePlatformLogout() {
  clearIssuedQrSessionState();
  await window.TableOrderCloud.signOut().catch(() => {});
  platformUser = null;
  platformRestaurants = [];
  window.history.replaceState({}, "", "/");
  showOwnerAuth();
}

async function createOnboardingRestaurant(event) {
  event.preventDefault();
  const submit = event.submitter;
  if (submit) submit.disabled = true;
  setOwnerFlowError("", "onboardingError");
  try {
    onboardingRestaurant = await window.TableOrderCloud.createRestaurant({
      name: document.getElementById("onboardingRestaurantName").value.trim(),
      restaurantType: document.getElementById("onboardingRestaurantType").value,
      phone: document.getElementById("onboardingPhone").value.trim(),
      address: document.getElementById("onboardingAddress").value.trim(),
      logoUrl: document.getElementById("onboardingLogoUrl").value.trim(),
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "Australia/Sydney"
    });
    state.restaurant = { ...defaultRestaurant, ...state.restaurant, cloudId: onboardingRestaurant.id, slug: onboardingRestaurant.slug, name: onboardingRestaurant.name };
    saveState();
    window.history.replaceState({}, "", `/onboarding?restaurant=${encodeURIComponent(onboardingRestaurant.slug)}`);
    setOnboardingStep(2);
  } catch (error) { setOwnerFlowError(error.message, "onboardingError"); }
  finally { if (submit) submit.disabled = false; }
}

async function createOnboardingTables(event) {
  event.preventDefault();
  const submit = event.submitter;
  if (submit) submit.disabled = true;
  try {
    await window.TableOrderCloud.createTables(onboardingRestaurant.id, Number(document.getElementById("onboardingTableCount").value));
    await loadCloudDataIntoApp({ silent: true });
    setOnboardingStep(3);
  } catch (error) { setOwnerFlowError(error.message, "onboardingError"); }
  finally { if (submit) submit.disabled = false; }
}

function renderOnboardingMenuList() {
  const list = document.getElementById("onboardingMenuList");
  list.innerHTML = onboardingMenuItems.length
    ? onboardingMenuItems.map((item) => `<div class="onboarding-menu-row"><span><strong>${escapeHtml(item.name)}</strong><small>${escapeHtml(item.category)}</small></span><strong>${money(item.price)}</strong></div>`).join("")
    : `<div class="empty-state">No menu items yet.</div>`;
  document.getElementById("continueFromMenu").disabled = onboardingMenuItems.length < 1;
}

async function addOnboardingMenuItem(event) {
  event.preventDefault();
  const item = {
    id: `item-${Date.now()}`,
    category: document.getElementById("onboardingCategory").value.trim(),
    name: document.getElementById("onboardingItemName").value.trim(),
    description: document.getElementById("onboardingItemDescription").value.trim(),
    price: Number(document.getElementById("onboardingItemPrice").value), tags: [], optionTemplate: "none"
  };
  try {
    const rows = await window.TableOrderCloud.createMenuItem(onboardingRestaurant.id, item, onboardingMenuItems.length + 1);
    onboardingMenuItems.push({ ...item, cloudId: rows?.[0]?.id });
    event.target.reset();
    renderOnboardingMenuList();
  } catch (error) { setOwnerFlowError(error.message, "onboardingError"); }
}

async function importOnboardingSampleMenu() {
  const button = document.getElementById("importSampleMenu");
  button.disabled = true;
  button.textContent = "Importing…";
  try {
    const items = ONBOARDING_SAMPLE_MENU.map((item, index) => ({ ...item, id: `sample-${index + 1}`, tags: [], optionTemplate: "none" }));
    await window.TableOrderCloud.importSampleMenu(onboardingRestaurant.id, items);
    onboardingMenuItems = items;
    await loadCloudDataIntoApp({ silent: true });
    onboardingMenuItems = allMenuItems().filter((item) => item.cloudId);
    renderOnboardingMenuList();
  } catch (error) { setOwnerFlowError(error.message, "onboardingError"); }
  finally { button.disabled = false; button.textContent = "Import sample menu"; }
}

function renderOnboardingQrCodes() {
  const grid = document.getElementById("onboardingQrGrid");
  grid.innerHTML = allTables().map((table) => `<article class="onboarding-qr-card"><canvas width="180" height="180" data-onboarding-qr="${escapeHtml(table.id)}"></canvas><strong>${escapeHtml(table.name)}</strong><span>Scan to order</span></article>`).join("");
  grid.querySelectorAll("[data-onboarding-qr]").forEach((canvas) => {
    const table = allTables().find((entry) => entry.id === canvas.dataset.onboardingQr);
    const url = table && issuedQrUrl(table);
    if (url) drawQrCanvas(canvas, url);
  });
}

async function finishOnboarding() {
  const button = document.getElementById("finishOnboarding");
  button.disabled = true;
  try {
    await window.TableOrderCloud.completeOnboarding(onboardingRestaurant.id);
    setOnboardingStep(5);
  } catch (error) { setOwnerFlowError(error.message, "onboardingError"); button.disabled = false; }
}

function configureOnboardingSuccessLinks() {
  const slug = onboardingRestaurant?.slug || restaurant().slug;
  document.getElementById("openCustomerOrdering").removeAttribute("href");
  document.getElementById("openCustomerOrdering").textContent = "Generate a customer QR from the dashboard";
  document.getElementById("openKitchenScreen").href = `/dashboard/${encodeURIComponent(slug)}/kitchen`;
  document.getElementById("openRestaurantDashboard").href = `/dashboard/${encodeURIComponent(slug)}/dashboard`;
}

let passwordRecoveryCooldownTimer = null;
let passwordRecoveryRequestPending = false;

function refreshPasswordRecoveryCooldown() {
  if (APP_ROUTE.area !== "forgot-password") return;
  const seconds = window.TableOrderCloud.getPasswordRecoveryCooldown();
  const button = document.getElementById("passwordRecoverySubmit");
  button.disabled = passwordRecoveryRequestPending || seconds > 0;
  button.textContent = passwordRecoveryRequestPending ? "Sending…" : seconds > 0 ? `Send reset link in ${seconds}s` : "Send reset link";
  const retry = document.getElementById("passwordRecoveryRetry");
  retry.setAttribute("aria-disabled", String(seconds > 0 || passwordRecoveryRequestPending));
  retry.tabIndex = seconds > 0 || passwordRecoveryRequestPending ? -1 : 0;
  retry.textContent = seconds > 0 ? `Request another link in ${seconds}s` : "Request another reset link";
}

async function showPasswordRecovery(reset = false) {
  setGatewayVisible(true);
  document.getElementById("restaurantSelectionPanel").classList.add("hidden");
  ["ownerAuthPanel", "inviteAuthPanel", "onboardingWizard", "platformConsole"].forEach(id => document.getElementById(id).classList.add("hidden"));
  document.getElementById("passwordRecoveryPanel").classList.remove("hidden");
  document.getElementById("passwordRecoveryEmailField").classList.toggle("hidden", reset);
  document.getElementById("passwordRecoveryEmail").disabled = reset;
  document.getElementById("passwordRecoveryEmail").required = !reset;
  for (const id of ["New", "Confirm"]) {
    document.getElementById("passwordRecovery" + id + "Field").classList.toggle("hidden", !reset);
    document.getElementById("passwordRecovery" + id).disabled = reset;
    document.getElementById("passwordRecovery" + id).required = reset;
  }
  const button = document.getElementById("passwordRecoverySubmit");
  if (!reset) {
    document.getElementById("passwordRecoveryDescription").textContent = "Request a reset link, then open only the newest email in this browser. You can request another link after 60 seconds.";
    refreshPasswordRecoveryCooldown();
    if (!passwordRecoveryCooldownTimer) passwordRecoveryCooldownTimer = setInterval(refreshPasswordRecoveryCooldown, 1000);
    return;
  }
  document.getElementById("passwordRecoveryTitle").textContent = "Choose a new password";
  document.getElementById("passwordRecoveryDescription").textContent = "Checking your reset link…";
  button.textContent = "Update password";
  button.disabled = true;
  if (!await window.TableOrderCloud.consumePasswordRecovery()) {
    document.getElementById("passwordRecoveryDescription").textContent = "This reset link is invalid or has expired. Open it in the browser where you requested it, or request a new link.";
    document.getElementById("passwordRecoveryForm").classList.add("hidden");
    document.getElementById("passwordRecoveryRetry").classList.remove("hidden");
    return;
  }
  document.getElementById("passwordRecoveryDescription").textContent = "Enter and confirm a password with at least 12 characters.";
  for (const id of ["New", "Confirm"]) document.getElementById("passwordRecovery" + id).disabled = false;
  button.disabled = false;
}

async function handlePasswordRecovery(event) {
  event.preventDefault();
  const button = document.getElementById("passwordRecoverySubmit");
  if (button.disabled) return;
  const reset = APP_ROUTE.area === "reset-password";
  if (!reset && window.TableOrderCloud.getPasswordRecoveryCooldown()) { refreshPasswordRecoveryCooldown(); return; }
  if (!reset) passwordRecoveryRequestPending = true;
  button.disabled = true;
  button.textContent = reset ? "Updating…" : "Sending…";
  setOwnerFlowError("", "passwordRecoveryError");
  try {
    if (reset) await window.TableOrderCloud.updatePassword(document.getElementById("passwordRecoveryNew").value, document.getElementById("passwordRecoveryConfirm").value);
    else await window.TableOrderCloud.requestPasswordRecovery(document.getElementById("passwordRecoveryEmail").value);
    document.getElementById("passwordRecoveryForm").reset();
    document.getElementById("passwordRecoveryForm").classList.add("hidden");
    const success = document.getElementById("passwordRecoverySuccess");
    success.textContent = reset ? "Your password has been updated. Return to login to sign in." : "If an account is eligible, a reset link has been sent. Check your inbox and spam folder. Use only the newest email in this browser. If it does not arrive, try again after the countdown.";
    success.classList.remove("hidden");
    if (!reset) document.getElementById("passwordRecoveryRetry").classList.remove("hidden");
  } catch (error) {
    setOwnerFlowError(error.message === "PASSWORD_RECOVERY_SESSION_MISSING" ? "This reset link is invalid or has expired. Request a new one." : error.status >= 500 ? "Unable to update your password. Please try again." : error.message, "passwordRecoveryError");
    if (error.message === "PASSWORD_RECOVERY_SESSION_MISSING") {
      document.getElementById("passwordRecoveryForm").classList.add("hidden");
      document.getElementById("passwordRecoveryRetry").classList.remove("hidden");
    }
  } finally {
    passwordRecoveryRequestPending = false;
    button.disabled = false;
    button.textContent = reset ? "Update password" : "Send reset link";
    if (!reset) refreshPasswordRecoveryCooldown();
  }
}

async function initializeAccountFlow() {
  const route = window.TableOrderCloud?.routeContext?.() || APP_ROUTE;
  if (["forgot-password", "reset-password"].includes(route.area)) {
    await showPasswordRecovery(route.area === "reset-password");
    return;
  }
  if (route.area === "legacy-order") {
    document.getElementById("customerTableName").textContent = "This customer link has expired";
    return;
  }
  if (["order", "restaurant"].includes(route.area)) return;
  await window.TableOrderCloud.consumeAuthRedirect?.();
  if (new URLSearchParams(window.location.hash.slice(1)).get("type") === "recovery") return;
  if (route.area === "join") {
    try {
      const inviteSession = await window.TableOrderCloud.getSession();
      if (inviteSession) {
        await acceptCurrentRestaurantInvite();
        return;
      }
      showInviteAuth();
      updateInviteAuthMode("signup");
    } catch (error) {
      showInviteAuth();
      updateInviteAuthMode("login");
      setInviteAuthError("We could not complete this invitation. Refresh this invitation link to try again, or sign in with the email it was sent to. If it has expired or still cannot be accepted, ask your restaurant Owner for a new invitation.");
    }
    return;
  }
  let session;
  try { session = await window.TableOrderCloud.getSession(); }
  catch (error) {
    showOwnerAuth();
    const temporary = error.code === "SESSION_PERSISTENCE_UNAVAILABLE" || !Number.isFinite(error.status)
      || error.status === 408 || error.status === 429 || error.status >= 500;
    setOwnerFlowError(temporary
      ? "Your saved sign-in could not be restored. Check browser storage and your connection, then refresh this page or sign in again."
      : error.message);
    return;
  }
  if (!session) {
    showOwnerAuth();
    return;
  }
  await continueOwnerSession().catch((error) => {
    showOwnerAuth();
    setOwnerFlowError(error.message);
  });
}

function bindGlobalActions() {
  document.getElementById("qrExportDialog").addEventListener("cancel", event => event.preventDefault());
  document.getElementById("saveQrPackage").addEventListener("click", () => {
    if (downloadQrPackage({ allowPartial: true })) document.getElementById("confirmQrSaved").disabled = false;
  });
  document.getElementById("confirmQrSaved").addEventListener("click", () => {
    if (document.getElementById("confirmQrSaved").disabled) return;
    pendingQrExport = false;
    document.getElementById("qrExportDialog").close();
  });
  document.getElementById("downloadQrPackage").addEventListener("click", () => downloadQrPackage());
  window.addEventListener("beforeunload", event => {
    if (!pendingQrExport && !qrIssuanceBusy) return;
    event.preventDefault();
    event.returnValue = "";
  });
  document.getElementById("passwordRecoveryForm").addEventListener("submit", handlePasswordRecovery);
  document.getElementById("passwordRecoveryRetry").addEventListener("click", event => {
    if (APP_ROUTE.area === "forgot-password" && (passwordRecoveryRequestPending || window.TableOrderCloud.getPasswordRecoveryCooldown())) event.preventDefault();
  });
  document.getElementById("ownerAuthForm").addEventListener("submit", handleOwnerAuth);
  document.getElementById("invitePasswordSetupForm").addEventListener("submit", event => { event.preventDefault(); finishStaffInvite(true); });
  document.getElementById("skipInvitePassword").addEventListener("click", () => finishStaffInvite(false));
  document.getElementById("inviteAuthForm").addEventListener("submit", handleInviteAuth);
  document.getElementById("toggleInviteAuthMode").addEventListener("click", () => updateInviteAuthMode(inviteAuthMode === "signup" ? "login" : "signup"));
  document.getElementById("platformRestaurantForm").addEventListener("submit", createPlatformRestaurant);
  document.getElementById("refreshPlatformRestaurants").addEventListener("click", loadPlatformRestaurants);
  document.getElementById("platformLogout").addEventListener("click", handlePlatformLogout);
  document.getElementById("onboardingRestaurantForm").addEventListener("submit", createOnboardingRestaurant);
  document.getElementById("onboardingTablesForm").addEventListener("submit", createOnboardingTables);
  document.getElementById("onboardingMenuForm").addEventListener("submit", addOnboardingMenuItem);
  document.getElementById("importSampleMenu").addEventListener("click", importOnboardingSampleMenu);
  document.getElementById("continueFromMenu").addEventListener("click", () => setOnboardingStep(4));
  document.getElementById("onboardingDownloadAllQr").addEventListener("click", downloadAllQrCodes);
  document.getElementById("onboardingPrintQr").addEventListener("click", printQrSheet);
  document.getElementById("finishOnboarding").addEventListener("click", finishOnboarding);
  document.getElementById("staffLoginButton").addEventListener("click", () => openStaffLogin());
  document.getElementById("staffLogoutButton").addEventListener("click", handleStaffLogout);
  document.getElementById("staffLoginForm").addEventListener("submit", handleStaffLogin);
  document.getElementById("cancelStaffLogin").addEventListener("click", closeStaffLogin);
  document.getElementById("staffAuthModal").addEventListener("click", (event) => {
    if (event.target.id === "staffAuthModal") closeStaffLogin();
  });
  document.getElementById("clearCart").addEventListener("click", () => {
    if (isCanonicalPublicOrderRoute() && (state.publicOrderPendingSubmission || publicOrderSubmissionInProgress)) return;
    state.cart = [];
    if (isCanonicalPublicOrderRoute()) publicOrderIdempotencyKey = "";
    lastConfirmedOrderId = "";
    saveState();
    renderCart();
  });

  document.getElementById("orderNote")?.addEventListener("input", () => {
    if (isCanonicalPublicOrderRoute() && state.publicOrderPendingSubmission) {
      document.getElementById("orderNote").value = state.publicOrderPendingSubmission.note;
      return;
    }
    if (isCanonicalPublicOrderRoute()) saveState();
  });

  document.getElementById("submitOrder").addEventListener("click", openReviewOrder);
  document.getElementById("confirmReviewOrder")?.addEventListener("click", submitOrder);
  document.getElementById("cancelReviewOrder")?.addEventListener("click", closeReviewOrder);
  document.getElementById("printKitchen").addEventListener("click", printKitchen);
  document.getElementById("mobileCartDock").addEventListener("click", () => {
    document.querySelector(".order-panel")?.scrollIntoView({ behavior: "smooth", block: "start" });
  });
  document.getElementById("mobileBottomNav").addEventListener("click", (event) => {
    const button = event.target.closest("[data-mobile-nav]");
    if (!button) return;
    const action = button.dataset.mobileNav;
    if (action === "home") window.scrollTo({ top: 0, behavior: "smooth" });
    if (action === "menu") document.getElementById("categoryRow")?.scrollIntoView({ behavior: "smooth", block: "start" });
    if (action === "orders") scrollToCustomerOrderStatus();
    if (action === "account") openStaffLogin();
  });
  document.getElementById("clearLocalOrders").addEventListener("click", () => {
    clearKitchenNewOrderAlert();
    showOrderToast("Local display cleared. Orders were not deleted.");
  });
  document.getElementById("printReport").addEventListener("click", printDailyReport);
  document.getElementById("exportReportCsv").addEventListener("click", exportCurrentReportCsv);
  document.getElementById("reportRangePresets").addEventListener("click", (event) => {
    const button = event.target.closest("[data-report-range]");
    if (!button) return;
    reportRangePreset = button.dataset.reportRange;
    if (reportRangePreset !== "custom") {
      reportRange = rangeForReportPreset(reportRangePreset);
      reportData = {};
      loadReports();
    } else {
      reportRange ||= rangeForReportPreset("today");
      renderReports();
      document.getElementById("reportFrom").focus();
    }
  });
  document.getElementById("reportCustomRange").addEventListener("submit", (event) => {
    event.preventDefault();
    const from = document.getElementById("reportFrom").value;
    const to = document.getElementById("reportTo").value;
    const days = from && to ? Math.round((new Date(`${to}T00:00:00Z`) - new Date(`${from}T00:00:00Z`)) / 86400000) : -1;
    if (!from || !to || days < 0 || days > 365) {
      reportError = "Choose a valid range of up to 366 days.";
      renderReports();
      return;
    }
    reportRange = { from, to };
    reportData = {};
    loadReports();
  });
  document.getElementById("reportTabs").addEventListener("click", (event) => {
    const button = event.target.closest("[data-report-tab]");
    if (!button || button.dataset.reportTab === activeReportTab) return;
    activeReportTab = button.dataset.reportTab;
    reportError = "";
    renderReports();
    if (!reportData[activeReportTab]) loadReports();
  });
  document.getElementById("printBillTop").addEventListener("click", () => {
    setView("frontdesk");
    printInvoice(selectedFrontTableId);
  });
  document.getElementById("downloadQr").addEventListener("click", printQrSheet);
  document.getElementById("downloadAllQr").addEventListener("click", downloadAllQrCodes);
  document.getElementById("resetDemo").addEventListener("click", () => {
    state = {
      selectedTableId: "t6",
      cart: [],
      orders: [],
      soldOutIds: [],
      menuItems: defaultMenuItems,
      menuVersion: MENU_VERSION,
      restaurant: defaultRestaurant,
      tables: defaultTables
    };
    selectedTableId = "t6";
    selectedFrontTableId = "t6";
    saveState();
    render();
  });
  document.getElementById("soundToggle").addEventListener("click", async () => {
    if (soundEnabled) {
      setSoundEnabled(false);
      showOrderToast("Kitchen order sound is off.");
      return;
    }

    try {
      setSoundEnabled(true);
      await playKitchenChime();
      showOrderToast("Kitchen order sound is on. Test chime played.");
    } catch (error) {
      setSoundEnabled(false);
      showOrderToast(`Sound could not start: ${error.message}`, "warning");
    }
  });
  document.getElementById("menuForm").addEventListener("submit", addMenuItem);
  document.getElementById("clearMenuForm").addEventListener("click", () => document.getElementById("menuForm").reset());
  document.getElementById("profileForm").addEventListener("submit", saveRestaurantProfile);
  document.getElementById("themeForm").addEventListener("submit", saveThemeSettings);
  document.getElementById("applyPresetColor").addEventListener("click", applyPresetColor);
  document.getElementById("themePreset").addEventListener("change", () => {
    const preset = themePresets[document.getElementById("themePreset").value] || themePresets.classic;
    document.getElementById("primaryColor").value = preset.accent;
  });
  document.getElementById("tableForm").addEventListener("submit", addTable);
  document.getElementById("csvFile").addEventListener("change", handleCsvFile);
  document.getElementById("previewCsv").addEventListener("click", previewCsvImport);
  document.getElementById("importCsv").addEventListener("click", importCsvPreview);
  document.getElementById("clearCsv").addEventListener("click", clearCsvImport);
  document.getElementById("downloadSampleCsv").addEventListener("click", downloadSampleCsv);
  document.getElementById("checkDatabase").addEventListener("click", checkDatabaseConnection);
  document.getElementById("restaurantInviteForm").addEventListener("submit", createRestaurantTeamInvite);
  document.getElementById("refreshRestaurantTeam").addEventListener("click", loadRestaurantTeam);
  document.getElementById("importDashboardSampleMenu").addEventListener("click", importDashboardSampleMenu);
  document.getElementById("uploadCloudMenu").addEventListener("click", uploadCurrentMenuToCloud);
  document.getElementById("loadCloudData").addEventListener("click", loadCloudDataIntoApp);
  document.getElementById("confirmOptions").addEventListener("click", confirmOptionSelection);
  document.getElementById("cancelOptions").addEventListener("click", closeOptionModal);
  document.getElementById("optionModal").addEventListener("cancel", (event) => {
    event.preventDefault();
    closeOptionModal();
  });
  document.getElementById("reviewOrderModal").addEventListener("cancel", (event) => {
    event.preventDefault();
    closeReviewOrder();
  });
  document.getElementById("optionModal").addEventListener("click", (event) => {
    if (event.target.id === "optionModal") closeOptionModal();
  });
  document.getElementById("reviewOrderModal").addEventListener("click", (event) => {
    if (event.target.id === "reviewOrderModal") closeReviewOrder();
  });
  document.getElementById("clearLogo").addEventListener("click", async () => {
    state.restaurant = { ...restaurant(), logoData: "", logoWatermarkData: "" };
    document.getElementById("restaurantLogo").value = "";
    saveState();
    render();
    await saveProfileToCloud(restaurant(), "Logo removed from cloud.");
  });
}

function render() {
  applyTheme();
  renderBrand();
  renderStaffSession();
  renderTablePicker();
  renderCategories();
  renderMenu();
  renderAlsoOrdered();
  renderCart();
  renderCustomerOrderStatus();
  if (staffUser) {
    renderKitchen();
    renderFrontDesk();
    renderReports();
    renderSetup();
  }
}

renderTabs();
bindGlobalActions();
render();
const isPublicEntry = ["order", "legacy-order", "restaurant"].includes(APP_ROUTE.area);
if (isPublicEntry) {
  checkDatabaseConnection();
  if (APP_ROUTE.area !== "legacy-order") loadCloudDataIntoApp({ silent: true });
  initializeStaffAuth();
  initializeAccountFlow();
  finishStartup();
  startCustomerOrderStatusSync();
} else {
  initializeAccountFlow().catch((error) => {
    showOwnerAuth();
    setOwnerFlowError(error.message);
  });
}

// Clear rendered staff/financial state when another tab changes identity or
// Auth rejects the active session. Renewal in the same identity emits no event.
window.addEventListener?.("aveniq:auth-state-change", event => {
  if (event.detail?.signedIn && !event.detail.external) return;
  const hadStaffSession = Boolean(staffUser || platformUser || onboardingRestaurant);
  stopCloudOrderSync();
  clearIssuedQrSessionState();
  staffUser = null;
  platformUser = null;
  platformRestaurants = [];
  onboardingRestaurant = null;
  onboardingMenuItems = [];
  pendingStaffView = "";
  renderStaffSession();
  if (hadStaffSession || (event.detail?.external && isAuthenticatedDashboardRoute())) {
    // Hide privileged panels immediately while a fresh entry rebuilds tenant data.
    if (typeof showOwnerAuth === "function") showOwnerAuth();
    if (!staffLogoutPending) window.location.replace("/login");
  }
});

document.addEventListener("visibilitychange", () => {
  if (!isPublicEntry && !staffUser) return;
  if (!document.hidden && staffUser) syncCloudOrders({ notify: false });
  if (!document.hidden && !staffUser) syncCustomerOrderStatuses();
});

window.getKitchenPrintContext = () => ({ staff: staffUser, activeView });
