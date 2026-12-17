import axios from "axios";
import { QueryClient, useQuery } from "@tanstack/react-query";
import { useState, useEffect } from "react";
export const client = new QueryClient({
  defaultOptions: { queries: { retry: false, staleTime: 15000 } },
});
export const http = axios.create({
  baseURL: "/api",
  headers: { "X-RailTrack": "1" },
});
let refresh: Promise<unknown> | undefined;
http.interceptors.response.use(
  (v) => v,
  async (e) => {
    const c = e.config;
    if (e.response?.status === 401 && !c.url.startsWith("auth/") && !c.retry) {
      c.retry = true;
      await (refresh ??= http
        .post("auth/refresh")
        .finally(() => (refresh = undefined)));
      return http(c);
    }
    throw e;
  },
);
export function useData(
  path: string,
  params: Record<string, unknown> = {},
  enabled = true,
) {
  return useQuery({
    queryKey: [path, params],
    queryFn: async () => (await http.get(path, { params })).data,
    enabled,
  });
}
export const post = async (path: string, data: any = {}) =>
  (await http.post(path, data)).data;
export function toast(message: string) {
  window.dispatchEvent(new CustomEvent("toast", { detail: message }));
}
export function Toast() {
  const [msg, set] = useState("");
  useEffect(() => {
    let timer: number;
    function show(e: any) {
      set(e.detail);
      clearTimeout(timer);
      timer = window.setTimeout(() => set(""), 4500);
    }
    window.addEventListener("toast", show);
    return () => window.removeEventListener("toast", show);
  }, []);
  return msg ? (
    <div role="alert" className="toast">
      {msg}
    </div>
  ) : null;
}
export function Action({
  run,
  children,
  disabled = false,
  kind = "primary",
}: any) {
  const [busy, set] = useState(false);
  return (
    <button
      disabled={busy || disabled}
      className={kind}
      onClick={async () => {
        set(true);
        try {
          await run();
        } catch (e: any) {
          toast(e.response?.data?.error || e.message);
        } finally {
          set(false);
        }
      }}
    >
      {busy ? "Please wait…" : children}
    </button>
  );
}
export function State({ query, children }: any) {
  return query.isPending ? (
    <div className="skeleton" />
  ) : query.isError ? (
    <p className="card">
      {query.error.response?.data?.error || "Could not load data."}{" "}
      <button onClick={() => query.refetch()}>Retry</button>
    </p>
  ) : (
    children
  );
}
export const classes = ["Sleeper", "3AC", "2AC", "1AC", "Chair Car"];
export const money = (n: number) => "₹" + n.toLocaleString("en-IN");
export const time = (m: number) =>
  [Math.floor(m / 60) % 24, m % 60]
    .map((n) => String(n).padStart(2, "0"))
    .join(":") + (m >= 1440 ? " +1" : "");
export const day = (i = 1) =>
  new Date(Date.now() + 19800000 + i * 86400000).toISOString().slice(0, 10);
export const person = { name: "", age: 25, preference: "Any" };
export function Person({ value, set }: any) {
  return (
    <div className="row">
      <label>
        Name
        <input
          value={value.name}
          onChange={(e) => set({ ...value, name: e.target.value })}
        />
      </label>
      <label>
        Age
        <input
          type="number"
          min="1"
          max="120"
          value={value.age}
          onChange={(e) => set({ ...value, age: e.target.value })}
        />
      </label>
      <label>
        Preference
        <select
          value={value.preference}
          onChange={(e) => set({ ...value, preference: e.target.value })}
        >
          {["Any", "Lower", "Upper", "Window", "Aisle"].map((v) => (
            <option key={v}>{v}</option>
          ))}
        </select>
      </label>
    </div>
  );
}
