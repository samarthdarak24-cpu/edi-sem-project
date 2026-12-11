import { navigateToPage, openModal } from "./navigationTools";

export function scrollToSection(sectionId: string) {
  const el = document.getElementById(sectionId);
  if (el) {
    el.scrollIntoView({ behavior: "smooth", block: "start" });
  }
}

export function openDashboard() {
  navigateToPage("farmer-dashboard");
}

export function goBack() {
  window.history.back();
}

export function executeUIAction(action: Record<string, any>) {
  const type = action.type;
  if (type === "navigate") {
    navigateToPage(action.target);
  } else if (type === "open_modal") {
    openModal(action.target);
  } else if (type === "scroll") {
    scrollToSection(action.target);
  }
}
