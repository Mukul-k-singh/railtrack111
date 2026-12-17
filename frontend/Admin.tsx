import { useState } from "react";
import {
  Action,
  State,
  useData,
  money,
  classes,
  post,
  client,
  toast,
} from "./shared";
import { Link } from "react-router-dom";
const fields: Record<string, string> = {
  booking: "",
  train: "number name routeId active",
  station: "code name lat lng",
  route: "name",
  routeStop: "routeId stationId position minutes",
  coach: "trainId category code fare",
  seat: "coachId number berth",
  schedule: "trainId departure days",
  trainRun: "delay",
  user: "role disabled",
  auditLog: "",
};
const choices: Record<string, string[]> = {
  category: classes,
  berth: ["Lower", "Upper", "Window", "Aisle"],
  role: ["user", "admin"],
};
export function Admin() {
  const [model, select] = useState("booking"),
    [q, search] = useState(""),
    [page, go] = useState(1),
    [filter, limit] = useState(""),
    [draft, set] = useState<any>(null);
  const stats = useData("admin/stats").data,
    list = useData("admin/list", { model, q, page, filter });
  const rows = list.data?.rows || [],
    keys = Object.keys(rows[0] || {}).filter((k) => k !== "key");
  const create = !!fields[model] && !["trainRun", "user"].includes(model);
  async function save(remove = false) {
    if (remove && !confirm("Delete this record?")) return;
    await post("admin/save", { model, rowId: draft.id, data: draft, remove });
    set(null);
    client.invalidateQueries();
    toast("Changes saved");
  }
  return (
    <>
      <h2>Operations</h2>
      {stats && (
        <div className="card">
          <div className="row between">
            {["users", "trains", "bookings", "cancelled", "total"].map((k) => (
              <div key={k}>
                <small>
                  {k === "total"
                    ? "Net demo revenue"
                    : k === "trains"
                      ? "Active trains"
                      : k}
                </small>
                <h3>{k === "total" ? money(stats.total) : stats[k]}</h3>
              </div>
            ))}
          </div>
          <div className="routes">
            {["Confirmed", "RAC", "Waiting"].map((k) => (
              <div key={k}>
                {k} ·{" "}
                {stats.groups.find((g: any) => g.status === k)?._count || 0}
                <progress
                  max={
                    stats.groups.reduce(
                      (a: number, g: any) => a + g._count,
                      0,
                    ) || 1
                  }
                  value={
                    stats.groups.find((g: any) => g.status === k)?._count || 0
                  }
                />
              </div>
            ))}
          </div>
          {stats.revenue.map((x: any) => (
            <div key={x.category}>
              {x.category} · {money(x._sum.amount)}
              <progress max={stats.total} value={x._sum.amount} />
            </div>
          ))}
        </div>
      )}
      <div className="row">
        <select
          value={model}
          onChange={(e) => {
            select(e.target.value);
            go(1);
            set(null);
            limit("");
            search("");
          }}
        >
          {Object.keys(fields).map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
        <input
          placeholder="Search or enter ID"
          value={q}
          onChange={(e) => {
            search(e.target.value);
            go(1);
          }}
        />
        {["user", "booking"].includes(model) && (
          <select
            value={filter}
            onChange={(e) => {
              limit(e.target.value);
              go(1);
            }}
          >
            <option value="">All</option>
            {(model === "user"
              ? choices.role
              : ["Paid", "Held", "Cancelled", "Expired", "Failed"]
            ).map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
        )}
        {model === "trainRun" && (
          <input
            placeholder="Train ID"
            value={filter}
            onChange={(e) => {
              limit(e.target.value);
              go(1);
            }}
          />
        )}
        {create && (
          <button className="primary" onClick={() => set({ active: false })}>
            Add {model}
          </button>
        )}
      </div>
      {draft && (
        <div className="card">
          <div className="row">
            {fields[model].split(" ").map((k) => (
              <label key={k}>
                {k}
                {["disabled", "active"].includes(k) ? (
                  <input
                    type="checkbox"
                    checked={!!draft[k]}
                    onChange={(e) => set({ ...draft, [k]: e.target.checked })}
                  />
                ) : choices[k] ? (
                  <select
                    value={draft[k] || ""}
                    onChange={(e) => set({ ...draft, [k]: e.target.value })}
                  >
                    <option value="">Select</option>
                    {choices[k].map((v) => (
                      <option key={v}>{v}</option>
                    ))}
                  </select>
                ) : (
                  <input
                    value={draft[k] ?? ""}
                    onChange={(e) => set({ ...draft, [k]: e.target.value })}
                  />
                )}
              </label>
            ))}
          </div>
          <small>
            Use minutes from midnight for departures, days 0–6 from Sunday, and
            minutes from origin for stops. Fares apply per leg across the class.
          </small>
          <Action run={() => save()}>Save</Action>
          <button onClick={() => set(null)}>Close</button>
          {create && draft.id && (
            <Action kind="plain" run={() => save(true)}>
              Delete
            </Action>
          )}
        </div>
      )}
      <State query={list}>
        <div className="card overflow-auto">
          <table>
            <thead>
              <tr>
                {keys.map((k) => (
                  <th key={k}>{k}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row: any) => (
                <tr key={row.id}>
                  {keys.map((k) => (
                    <td key={k}>{String(row[k])}</td>
                  ))}
                  <td>
                    {fields[model] ? (
                      <button onClick={() => set(row)}>Edit</button>
                    ) : (
                      model === "booking" && (
                        <Link to={"/pnr?pnr=" + row.pnr}>Review</Link>
                      )
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!rows.length && "No matching records"}
        </div>
      </State>
      <div className="row">
        <button disabled={page === 1} onClick={() => go(page - 1)}>
          Previous
        </button>
        Page {page}
        <button
          disabled={page * 10 >= list.data?.count}
          onClick={() => go(page + 1)}
        >
          Next
        </button>
      </div>
    </>
  );
}
