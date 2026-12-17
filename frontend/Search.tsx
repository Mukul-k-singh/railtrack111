import { useState } from "react";
import {
  ArrowRightLeft,
  CalendarDays,
  MapPin,
  Search,
  TrainFront,
  Armchair,
  ArrowUpRight,
  ArrowRight,
} from "lucide-react";
import { useNavigate, useSearchParams, Link } from "react-router-dom";
import { classes, useData, State, day, money, time, toast } from "./shared";
import { Landscape } from "./Landscape";
import { Checkout } from "./Tickets";
function Station({ label, items, code, set }: any) {
  const [term, change] = useState<string | null>(null);
  const matches = items.filter((s: any) =>
    (s.name + s.code).toLowerCase().includes((term || "").toLowerCase()),
  );
  const [cursor, move] = useState(0);
  const station = items.find((s: any) => s.code === code);
  return (
    <div className="station">
      <label>
        <MapPin />
        {label}
        <input
          aria-label={label}
          value={term ?? station?.name ?? ""}
          placeholder="Station"
          onFocus={() => {
            move(0);
            change("");
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape") e.currentTarget.blur();
            if (e.key === "ArrowDown")
              move(Math.min(matches.length - 1, cursor + 1));
            if (e.key === "ArrowUp") move(Math.max(0, cursor - 1));
            if (e.key === "Enter" && matches[cursor]) {
              set(matches[cursor].code);
              e.currentTarget.blur();
            }
          }}
          onBlur={() => change(null)}
          onChange={(e) => {
            change(e.target.value);
            move(0);
          }}
        />
      </label>
      <small>{station?.code}</small>
      {term !== null && (
        <div className="options">
          {!matches.length && <p>No matches</p>}
          {matches.map((s: any, i: number) => (
            <button
              className={i === cursor ? "selected" : ""}
              key={s.id}
              onMouseDown={(e) => e.preventDefault()}
              onClick={(e) => {
                set(s.code);
                change(null);
                e.currentTarget.blur();
              }}
            >
              {s.name} · {s.code}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
export function Home({ me }: any) {
  const stations = useData("stations"),
    [params, update] = useSearchParams();
  const [from, a] = useState(params.get("a") || "NDLS"),
    [to, b] = useState(params.get("b") || "MMCT"),
    [date, d] = useState(params.get("date") || day()),
    [category, c] = useState(params.get("category") || "3AC"),
    [q, n] = useState(params.get("q") || "");
  const [choice, choose] = useState<any>(null);
  const items = stations.data || [],
    lookup = (code: string) => items.find((s: any) => s.code === code);
  const search = useData(
    "search",
    Object.fromEntries(params),
    params.has("from"),
  );
  function go(x = from, y = to) {
    if (!lookup(x) || !lookup(y) || x === y)
      return toast("Choose two different stations");
    a(x);
    b(y);
    choose(null);
    update({
      from: lookup(x).id,
      to: lookup(y).id,
      a: x,
      b: y,
      date,
      category,
      q,
    });
  }
  return (
    <>
      {!params.has("from") && (
        <section className="hero">
          <Landscape />
          <div className="headline">
            <span className="eyebrow">
              <i /> EXPLORE INDIA BY RAIL
            </span>
            <h1>
              Your journey
              <br />
              starts <em>here.</em>
            </h1>
            <p>Find trains, book tickets and track your ride.</p>
          </div>
        </section>
      )}
      <State query={stations}>
        <section
          className={"card planner " + (!params.has("from") ? "lift" : "")}
        >
          <div className="tabs">
            <b>
              <TrainFront />
              Book tickets
            </b>
            <Link to="/track">Live tracking</Link>
            <Link to="/pnr">PNR status</Link>
          </div>
          <div className="fields">
            <Station label="From" items={items} code={from} set={a} />
            <button
              aria-label="Swap stations"
              className="swap"
              onClick={() => {
                a(to);
                b(from);
              }}
            >
              <ArrowRightLeft />
            </button>
            <Station label="To" items={items} code={to} set={b} />
            <label>
              <CalendarDays />
              Journey date
              <input
                aria-label="Journey date"
                type="date"
                value={date}
                min={day(0)}
                onChange={(e) => d(e.target.value)}
              />
            </label>
            <label>
              <Armchair />
              Class
              <select value={category} onChange={(e) => c(e.target.value)}>
                {classes.map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </label>
            <button className="primary" onClick={() => go()}>
              <Search />
              Search trains
            </button>
          </div>
          <div className="extras">
            <button
              className={date === day(0) ? "selected" : ""}
              onClick={() => d(day(0))}
            >
              Today
            </button>
            <button
              className={date === day() ? "selected" : ""}
              onClick={() => d(day())}
            >
              Tomorrow
            </button>
            <input
              placeholder="Train name or number (optional)"
              value={q}
              onChange={(e) => n(e.target.value)}
            />
          </div>
        </section>
      </State>
      {!params.has("from") ? (
        <>
          <h2>Popular routes</h2>
          <div className="routes">
            {[
              ["NDLS", "MMCT", "Meridian"],
              ["MMCT", "SBC", "Deccan Star"],
              ["SBC", "MAS", "Coral Bay"],
            ].map(([x, y, name]) => (
              <button className="card" key={x} onClick={() => go(x, y)}>
                <span className="round">
                  <TrainFront />
                </span>
                <div>
                  {lookup(x)?.name} → {lookup(y)?.name}
                  <small>{name} Express</small>
                </div>
                <ArrowUpRight />
              </button>
            ))}
          </div>
        </>
      ) : choice ? (
        <Checkout
          me={me}
          choice={choice}
          back={() => {
            choose(null);
            search.refetch();
          }}
        />
      ) : (
        <State query={search}>
          <h2>
            {search.data?.length} trains · {params.get("date")} ·{" "}
            {params.get("category")}
          </h2>
          {!search.data?.length && (
            <p className="card">
              No departures found. Try another date or one of the popular
              routes.
            </p>
          )}
          {search.data?.map((v: any) => {
            const t = v.run.train;
            return (
              <article className="card" key={v.run.id}>
                <div className="row between">
                  <div>
                    <h3>{t.name}</h3>
                    <small>
                      #{t.number} ·{" "}
                      {t.schedules[0].days === "0123456"
                        ? "Daily"
                        : Array.from(
                            t.schedules[0].days,
                            (x: any) =>
                              "Sun Mon Tue Wed Thu Fri Sat".split(" ")[x],
                          ).join(" ")}
                    </small>
                  </div>
                  <strong>
                    {time(v.depart)} → {time(v.depart + v.duration)}
                    <small>
                      {Math.floor(v.duration / 60)}h {v.duration % 60}m
                    </small>
                  </strong>
                  <details>
                    <summary>
                      {v.available} available · {v.status}
                    </summary>
                    {v.berths.join(", ") || "Queue only"}
                  </details>
                  <b>{money(v.fare)}</b>
                  {me ? (
                    <button className="primary" onClick={() => choose(v)}>
                      Book <ArrowRight />
                    </button>
                  ) : (
                    <Link
                      className="primary"
                      to={"/login?next=" + encodeURIComponent("/?" + params)}
                    >
                      Sign in to book
                    </Link>
                  )}
                </div>
                <small>
                  {t.route.routeStops
                    .slice(v.start, v.end + 1)
                    .map((s: any) => s.station.name)
                    .join(" → ")}
                </small>
              </article>
            );
          })}
        </State>
      )}
    </>
  );
}
