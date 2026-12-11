export function fillField(field: string, value: string) {
  const el = document.querySelector(`[data-voice-field="${field}"]`) as HTMLInputElement | null;
  if (el) {
    el.value = value;
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  }
}

export function focusField(field: string) {
  const el = document.querySelector(`[data-voice-field="${field}"]`) as HTMLElement | null;
  if (el) {
    el.focus();
    el.scrollIntoView({ behavior: "smooth", block: "center" });
  }
}
