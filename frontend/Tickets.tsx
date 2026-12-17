import { useEffect, useState } from "react";
import { useNavigate, Link, useSearchParams } from "react-router-dom";
import {
  useData,
  post,
  person,
  Person,
  Action,
  client,
  State,
  toast,
  money,
  time,
  http,
} from "./shared";
export function Checkout({ choice: v, me, back }: any) {
  const [people, set] = useState([person]),
    [provider, pick] = useState("mock"),
    [key] = useState(crypto.randomUUID()),
    [order, hold] = useState<any>();
  const config = useData("payments/config");
  return (
    <section className="card">
      <button onClick={back}>← Results</button>
      <h2>
        {v.run.train.name} · {v.category}
      </h2>
      {order ? (
        <Ticket b={order} refresh={hold} />
      ) : (
        <>
          {people.map((p, i) => (
            <div key={i}>
              <h3>Passenger {i + 1}</h3>
              <Person
                value={p}
                set={(x: any) => set(people.map((a, j) => (i === j ? x : a)))}
              />
              {me?.passengers.map((x: any) => (
                <button
                  key={x.id}
                  onClick={() => set(people.map((a, j) => (j === i ? x : a)))}
                >
                  Use {x.name}
                </button>
              ))}
              {i > 0 && (
                <button onClick={() => set(people.filter((_, j) => j !== i))}>
                  Remove
                </button>
              )}
            </div>
          ))}
          <button
            disabled={people.length >= 6}
            onClick={() => set([...people, person])}
          >
            + Add passenger
          </button>
          <p>
            Berths are subject to availability. Review assigned seats or queue
            positions before paying.
          </p>
          <div className="row">
            <select value={provider} onChange={(e) => pick(e.target.value)}>
              <option value="mock">Mock payment</option>
              {config.data?.key && (
                <option value="razorpay">Razorpay test</option>
              )}
            </select>
            <Action
              run={async () => {
                hold(
                  await post("orders", {
                    ...v,
                    key,
                    runId: v.run.id,
                    people,
                    provider,
                  }),
                );
                client.invalidateQueries();
              }}
            >
              Hold seats · {money(people.length * v.fare)}
            </Action>
          </div>
        </>
      )}
    </section>
  );
}
function Payment({ b, refresh }: any) {
  const [now, tick] = useState(Date.now()),
    config = useData("payments/config");
  useEffect(() => {
    const interval = setInterval(() => tick(Date.now()), 1000);
    return () => clearInterval(interval);
  }, []);
  const left = Math.ceil((Date.parse(b.until) - now) / 1000),
    pay = b.payments[0];
  async function settle(data: any) {
    const ticket = await post("payments", { orderId: pay.orderId, ...data });
    refresh(ticket);
    client.invalidateQueries();
    toast("Booking " + ticket.status.toLowerCase());
  }
  async function checkout() {
    if (pay.provider === "mock") return settle({});
    if (!(window as any).Razorpay)
      await new Promise((resolve, reject) => {
        const script = document.createElement("script");
        script.src = "https://checkout.razorpay.com/v1/checkout.js";
        script.onload = resolve;
        script.onerror = () => reject(Error("Checkout unavailable"));
        document.head.append(script);
      });
    const payment = new (window as any).Razorpay({
      key: config.data.key,
      order_id: pay.orderId,
      amount: b.amount * 100,
      currency: "INR",
      name: "RailTrack Test",
      handler: (r: any) =>
        settle({
          receipt: r.razorpay_payment_id,
          signature: r.razorpay_signature,
        }).catch(() => toast("Check payment status in My trips")),
    });
    payment.on("payment.failed", () =>
      settle({ failed: true }).catch(() => toast("Refresh payment status")),
    );
    payment.open();
  }
  return left <= 0 ? (
    <p>Hold expired. Start a new search.</p>
  ) : (
    <div className="row">
      <strong>{left}s left</strong>
      <Action run={checkout}>
        {pay.provider === "mock" ? "Simulate payment" : "Razorpay test"} ·{" "}
        {money(b.amount)}
      </Action>
      <Action kind="plain" run={() => settle({ failed: true })}>
        {pay.provider === "mock" ? "Simulate failure" : "Release hold"}
      </Action>
    </div>
  );
}
function Ticket({ b, refresh }: any) {
  const t = b.run.train,
    list = t.route.routeStops,
    pay = b.payments[0];
  const depart = t.schedules[0].departure + list[b.start].minutes,
    boardingDate = new Date(
      Date.parse(b.run.date) + Math.floor(depart / 1440) * 86400000,
    )
      .toISOString()
      .slice(0, 10);
  return (
    <article className="card">
      <div className="row between">
        <h3>
          {list[b.start].station.name} → {list[b.end].station.name}
        </h3>
        <Link to={"/pnr?pnr=" + b.pnr}>PNR {b.pnr}</Link>
        <b>{b.status}</b>
      </div>
      <p>
        {t.name} · {t.number} · {boardingDate} · {time(depart % 1440)} IST ·{" "}
        {b.category}
      </p>
      {b.bookingPassengers.map((x: any) => {
        const seat = x.seatReservations[0]?.seat;
        return (
          <div key={x.id}>
            {x.name} · {x.status} {x.position || ""}{" "}
            {seat && [seat.coach.code, seat.number, seat.berth].join(" / ")}
          </div>
        );
      })}
      <small>
        {pay.provider} · {pay.orderId} · {pay.status} · {money(b.amount)}{" "}
        {pay.refunds.length > 0 && " · Full simulated refund"}
      </small>
      {b.status === "Held" && <Payment b={b} refresh={refresh} />}
      {b.status === "Paid" && (
        <div className="row">
          <Action
            run={async () => {
              const result = await http.get("ticket", {
                params: { pnr: b.pnr },
                responseType: "blob",
              });
              const a = document.createElement("a");
              a.href = URL.createObjectURL(result.data);
              a.download = b.pnr + ".pdf";
              a.click();
              setTimeout(() => URL.revokeObjectURL(a.href), 1000);
            }}
          >
            Download PDF
          </Action>
          <Link to={"/track?number=" + t.number}>Track train</Link>
          <Action
            kind="plain"
            run={async () => {
              if (
                confirm("Cancel all passengers and simulate a full refund?")
              ) {
                refresh(await post("cancel", { pnr: b.pnr }));
                client.invalidateQueries();
              }
            }}
          >
            Cancel ticket
          </Action>
        </div>
      )}
    </article>
  );
}
export function Trips({ pnr = false }: any) {
  const [params, set] = useSearchParams(),
    [number, change] = useState(params.get("pnr") || "");
  const result = useData(
    pnr ? "pnr" : "bookings",
    pnr ? { pnr: params.get("pnr") } : {},
    !pnr || params.has("pnr"),
  );
  return (
    <>
      <h2>{pnr ? "PNR status" : "My trips & payments"}</h2>
      {pnr && (
        <form
          className="row"
          onSubmit={(e) => {
            e.preventDefault();
            set({ pnr: number });
            client.invalidateQueries();
          }}
        >
          <input
            required
            pattern="[0-9]{10}"
            placeholder="10-digit demo PNR"
            value={number}
            onChange={(e) => change(e.target.value)}
          />
          <button className="primary">Check status</button>
        </form>
      )}
      {(!pnr || params.has("pnr")) && (
        <State query={result}>
          {pnr ? (
            result.data && (
              <Ticket b={result.data} refresh={() => result.refetch()} />
            )
          ) : result.data?.length ? (
            result.data.map((b: any) => (
              <Ticket key={b.id} b={b} refresh={() => result.refetch()} />
            ))
          ) : (
            <p>
              No trips yet. <Link to="/">Find a train</Link>
            </p>
          )}
        </State>
      )}
    </>
  );
}
export function Auth({ type }: any) {
  const nav = useNavigate(),
    [params] = useSearchParams(),
    [data, set] = useState<Record<string, string>>({});
  const title: Record<string, string> = {
    login: "Sign in",
    register: "Create account",
    forgot: "Send recovery link",
    reset: "Reset password",
    verify: "Verify email",
  };
  const [busy, wait] = useState(false);
  const [notice, show] = useState("");
  const [pending, requireVerification] = useState("");
  const instructions =
    "Open the latest verification link for your email in .local/mail.txt and choose Verify email. Links expire after 30 minutes.";
  async function resend() {
    wait(true);
    try {
      await post("auth/resend", { email: pending });
      show("New verification link requested. " + instructions);
    } catch (e: any) {
      show(e.response?.data?.error || "Could not resend the link.");
    } finally {
      wait(false);
    }
  }
  return (
    <form
      className="card narrow"
      onSubmit={async (e) => {
        e.preventDefault();
        wait(true);
        try {
          const payload =
            type === "login"
              ? { email: data.email, password: data.password }
              : type === "reset" || type === "verify"
                ? { ...data, token: location.hash.slice(1) }
                : data;
          await post("auth/" + type, payload);
          if (type === "register") {
            requireVerification(data.email);
            show(instructions);
            return;
          }
          if (type === "login") {
            await client.invalidateQueries();
            const next = params.get("next") || "/";
            nav(
              next.startsWith("/") &&
                !next.startsWith("//") &&
                !next.includes("\\")
                ? next
                : "/",
            );
          } else {
            toast(
              ["register", "forgot"].includes(type)
                ? "Open your link in .local/mail.txt"
                : "All set. Please sign in.",
            );
            nav("/login");
          }
        } catch (e: any) {
          const reason = e.response?.data;
          if (type === "login" && reason?.code === "EMAIL_NOT_VERIFIED") {
            requireVerification(data.email);
            show(reason.error + " " + instructions);
          } else {
            requireVerification("");
            show(
              type === "register" && e.response?.status === 409
                ? "Account already registered. Sign in or use password recovery."
                : reason?.error || "Please try again",
            );
          }
        } finally {
          wait(false);
        }
      }}
    >
      <h2>{title[type]}</h2>
      {(type === "verify"
        ? []
        : type === "reset"
          ? ["password"]
          : type === "forgot"
            ? ["email"]
            : type === "register"
              ? ["name", "email", "password"]
              : ["email", "password"]
      ).map((k) => (
        <label key={k}>
          {k}
          <input
            type={k === "name" ? "text" : k}
            required
            minLength={k === "password" ? 10 : 2}
            value={data[k] || ""}
            name={k}
            autoComplete={
              k === "password"
                ? type === "login"
                  ? "current-password"
                  : "new-password"
                : k
            }
            onChange={(e) => {
              set({ ...data, [k]: e.target.value });
              show("");
              requireVerification("");
            }}
          />
        </label>
      ))}
      {notice && <p role="alert">{notice}</p>}
      {pending && (
        <button type="button" disabled={busy} onClick={resend}>
          Resend verification link
        </button>
      )}
      {!(type === "register" && pending) && (
        <button type="submit" className="primary" disabled={busy}>
          {title[type]}
        </button>
      )}
      <div className="row">
        {type === "login" ? (
          <>
            <Link to="/register">Create account</Link>
            <Link to="/forgot">Forgot password?</Link>
          </>
        ) : (
          <Link to="/login">Sign in</Link>
        )}
      </div>
      <small>
        Development email goes to .local/mail.txt in the project folder.
      </small>
    </form>
  );
}
export function Profile({ me }: any) {
  const [name, set] = useState(me.name),
    [p, edit] = useState(person),
    nav = useNavigate();
  async function save(path: string, data: any) {
    await post(path, data);
    client.invalidateQueries();
    toast("Saved");
  }
  return (
    <div className="card">
      <h2>{me.email}</h2>
      <div className="row">
        <input value={name} onChange={(e) => set(e.target.value)} />
        <Action run={() => save("me", { name })}>Update name</Action>
        <Action
          kind="plain"
          run={async () => {
            await post("auth/logout");
            client.clear();
            nav("/");
          }}
        >
          Sign out
        </Action>
      </div>
      <h2>Saved passengers</h2>
      {me.passengers.map((x: any) => (
        <p key={x.id}>
          {x.name} · {x.age} · {x.preference}{" "}
          <Action kind="plain" run={() => save("passengers", { remove: x.id })}>
            Remove
          </Action>
        </p>
      ))}
      <Person value={p} set={edit} />
      <Action
        run={async () => {
          await save("passengers", p);
          edit(person);
        }}
      >
        Save passenger
      </Action>
      <h2>Notifications</h2>
      {me.notifications.map((n: any) => (
        <p key={n.id}>{n.message}</p>
      ))}
    </div>
  );
}
