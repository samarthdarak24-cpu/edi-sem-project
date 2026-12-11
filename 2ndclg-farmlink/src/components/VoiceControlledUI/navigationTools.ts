export function navigateToPage(page: string) {
  const routes: Record<string, string> = {
    "home": "/",
    "login": "/login",
    "signup": "/register",
    "farmer-dashboard": "/farmer/dashboard",
    "fpo-dashboard": "/fpo/dashboard",
    "buyer-dashboard": "/buyer/dashboard",
    "marketplace": "/marketplace",
    "create-listing": "/farmer/produce",
    "my-listings": "/farmer/produce",
    "orders": "/farmer/orders",
    "demand-insights": "/farmer/demand",
    "price-insights": "/farmer/price",
    "quality-check": "/farmer/quality-verify",
    "traceability": "/traceability",
    "government-schemes": "/farmer/schemes",
    "profile": "/farmer/settings",
    "settings": "/farmer/settings",
    "payments": "/farmer/payments",
    "logistics": "/farmer/logistics",
    "ai-insights": "/farmer/ai-insights",
    "blockchain": "/farmer/blockchain",
    "farm": "/farmer/farm",
  };
  const target = routes[page];
  if (target) {
    window.location.href = target;
  }
}

export function openMarketplaceSearch(query: string) {
  window.location.href = `/marketplace?search=${encodeURIComponent(query)}`;
}

/** Navigate to a raw path returned by the assistant (`navigateTo`). */
export function navigateToPath(path: string) {
  if (!path) return;
  window.location.href = path.startsWith("/") ? path : `/${path}`;
}

export function openDashboard(role: string) {
  const map: Record<string, string> = {
    farmer: "/farmer/dashboard",
    fpo: "/fpo/dashboard",
    buyer: "/buyer/dashboard",
    admin: "/admin/dashboard",
  };
  window.location.href = map[role] || "/";
}

export function fillField(field: string, value: string) {
  const el = document.querySelector(`[data-voice-field="${field}"]`) as HTMLInputElement | null;
  if (el) {
    el.value = value;
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  }
}

export function openModal(modalId: string) {
  window.dispatchEvent(new CustomEvent("saathi-open-modal", { detail: { modalId } }));
}

export function executeUIAction(action: Record<string, any>) {
  const type = action.type;
  if (type === "navigate") {
    navigateToPage(action.target);
  } else if (type === "open_search") {
    openMarketplaceSearch(action.query || "");
  } else if (type === "fill_field") {
    fillField(action.field, action.value);
  } else if (type === "open_modal") {
    openModal(action.target);
  }
}
