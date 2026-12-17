import { useEffect, useState, useRef } from "react";
import { useSearchParams } from "react-router-dom";
import { io } from "socket.io-client";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { useData, State } from "./shared";
function MapView({ point: p }: any) {
  const ref = useRef<HTMLDivElement>(null),
    marker = useRef<L.CircleMarker>();
  useEffect(() => {
    const map = L.map(ref.current!);
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution:
        '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }).addTo(map);
    const coords = p.route.map((x: any) => [x.lat, x.lng]);
    map.fitBounds(coords, { padding: [30, 30] });
    L.polyline(coords, { color: "#00745b", weight: 4 }).addTo(map);
    coords.forEach((c: any, i: number) => {
      const label = document.createElement("span");
      label.textContent = p.route[i].name;
      L.circleMarker(c, {
        color: "#104e43",
        radius: 6,
        fillOpacity: 1,
        fillColor: "white",
      })
        .bindTooltip(label)
        .addTo(map);
    });
    marker.current = L.circleMarker([p.lat, p.lng], {
      color: "white",
      weight: 4,
      fillColor: "#ed672e",
      fillOpacity: 1,
      radius: 12,
    }).addTo(map);
    return () => {
      map.remove();
    };
  }, [p.number]);
  useEffect(() => {
    marker.current?.setLatLng([p.lat, p.lng]);
  }, [p]);
  return <div className="map" ref={ref} />;
}
const clock = (date: string) =>
  date
    ? new Date(date).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata" })
    : "—";
export function Track() {
  const [params, set] = useSearchParams(),
    number = params.get("number") || "81001",
    [term, change] = useState(number);
  const query = useData("track", { number }),
    [live, update] = useState<any>(),
    [connected, status] = useState(false);
  useEffect(() => {
    update(null);
    status(false);
    const socket = io({ auth: { number } });
    socket
      .on("position", (p) => {
        update(p);
        status(true);
      })
      .on("unavailable", () => status(false))
      .on("disconnect", () => status(false));
    return () => {
      socket.disconnect();
    };
  }, [number]);
  const p = live?.number === number ? live : query.data;
  return (
    <>
      <h2>Live train tracking</h2>
      <form
        className="row"
        onSubmit={(e) => {
          e.preventDefault();
          set({ number: term });
        }}
      >
        <input
          value={term}
          onChange={(e) => change(e.target.value)}
          required
          pattern="[0-9]{5}"
          aria-label="Train number"
        />
        <button className="primary">Track train</button>
        <small>Try demo trains 81001–81015</small>
      </form>
      <State query={query}>
        {p && (
          <div className="card">
            <div className="row between">
              <h3>
                {p.name} · {number}
              </h3>
              <b>{p.mode}</b>
              <span>
                {connected ? "Streaming" : "Snapshot"} · Updated{" "}
                {clock(p.updated)}
              </span>
            </div>
            <div className="tracker">
              <div>
                <p>
                  Previous ·{" "}
                  {p.route[p.index - (p.fraction ? 0 : 1)]?.name || "—"}
                </p>
                <h3>
                  {p.fraction ? "En route" : "At " + p.route[p.index].name}
                </h3>
                <p>
                  Last arrival · {p.route[p.index].name} · {clock(p.actual)}
                </p>
                <p>
                  Next · {p.route[p.index + 1]?.name || "Terminus"} · ETA{" "}
                  {clock(p.expected)}
                </p>
                <b>
                  {p.delay ? p.delay + " min delay" : "On time"} · {p.progress}%
                </b>
                <progress value={p.progress} max={100} />
                {p.route.map((s: any, i: number) => (
                  <div key={s.code}>
                    {i <= p.index ? "●" : "○"} {s.name}
                  </div>
                ))}
              </div>
              <MapView point={p} />
            </div>
            <small>
              Lines connect station coordinates. Accelerated simulation times
              and positions are fictional. Orange marks the train.
            </small>
          </div>
        )}
      </State>
    </>
  );
}
