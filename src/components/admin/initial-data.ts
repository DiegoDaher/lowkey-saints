/**
 * Data an admin page loads on the server so the workspace renders its toolbar
 * and its list together, behind the route's single loading animation.
 * Plain module (no "use client") so server pages and client workspaces share
 * the same defaults and query strings. When the server load fails for a
 * reason other than access, workspaces fall back to loading in the browser.
 */
export type Initial<T> =
  { data: T; error?: undefined } | { data?: undefined; error: string };

export type Category = { id: string; name: string };

/** Filters shared by the catalog, inventory and finance workspaces. */
export type ListFilters = {
  q: string;
  category: string;
  state: string;
  page: number;
};
export const defaultListFilters: ListFilters = {
  q: "",
  category: "",
  state: "active",
  page: 1,
};
export const listQuery = (filters: ListFilters) =>
  new URLSearchParams({ ...filters, page: String(filters.page) }).toString();
