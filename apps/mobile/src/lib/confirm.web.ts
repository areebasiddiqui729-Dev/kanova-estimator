/** Web version of confirm.ts. React Native's Alert does nothing in a browser, so use the browser's confirm box. */
export function confirmDestructive(title: string, message: string, _actionLabel: string, onConfirm: () => unknown): void {
  if (window.confirm(`${title}\n\n${message}`)) onConfirm();
}
