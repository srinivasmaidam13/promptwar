export const UNREAD_COUNT_EVENT = "detective:unread-count";

export function publishUnreadCount(count: number) {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent<number>(UNREAD_COUNT_EVENT, { detail: count }));
  }
}
