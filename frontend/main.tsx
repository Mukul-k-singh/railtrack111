import { useState } from "react";
import { createRoot } from "react-dom/client";
import {
  BrowserRouter,
  Routes,
  Route,
  NavLink,
  Link,
  useLocation,
} from "react-router-dom";
import { QueryClientProvider } from "@tanstack/react-query";
import { Moon, Sun, TrainFront, UserRound, Menu } from "lucide-react";
import { Toast, client, useData } from "./shared";
import { Home } from "./Search";
import { Auth, Profile, Trips } from "./Tickets";
import { Admin } from "./Admin";
import { lazy, Suspense } from "react";
const Track = lazy(() => import("./Track").then((m) => ({ default: m.Track })));
import "@fontsource-variable/manrope";
import "./style.css";
function App() {
  const { data: me, isPending } = useData("me"),
    [dark, theme] = useState(localStorage.theme === "dark"),
    [open, toggle] = useState(false);
  const here = useLocation();
  const guard = (content: any) =>
    isPending ? (
      <div className="skeleton" />
    ) : me ? (
      content
    ) : (
      <div className="card narrow">
        <h2>Sign in to continue</h2>
        <Link
          className="primary"
          to={"/login?next=" + encodeURIComponent(here.pathname + here.search)}
        >
          Sign in
        </Link>
      </div>
    );
  return (
    <div className={dark ? "dark shell" : "shell"}>
      <header>
        <div className="wrap row between">
          <Link className="brand" to="/">
            <TrainFront />
            RailTrack
          </Link>
          <nav className={open ? "show" : ""} onClick={() => toggle(false)}>
            {Object.entries({
              "/": "Book tickets",
              "/track": "Live tracking",
              "/pnr": "PNR status",
              "/trips": "My trips",
              ...(me?.role === "admin" ? { "/admin": "Admin" } : {}),
            }).map(([path, text]) => (
              <NavLink key={path} to={path}>
                {text}
              </NavLink>
            ))}
          </nav>
          <div className="flex items-center gap-2">
            <button
              aria-label="Theme"
              onClick={() => {
                localStorage.theme = dark ? "light" : "dark";
                theme(!dark);
              }}
            >
              {dark ? <Sun /> : <Moon />}
            </button>
            <Link className="primary" to={me ? "/profile" : "/login"}>
              <UserRound />
              {me?.name || "Sign in"}
            </Link>
            <button
              className="mobile"
              aria-label="Menu"
              onClick={() => toggle(!open)}
            >
              <Menu />
            </button>
          </div>
        </div>
      </header>
      <main className="wrap">
        <Routes>
          <Route path="/" element={<Home me={me} />} />
          <Route
            path="/track"
            element={
              <Suspense fallback={<div className="skeleton" />}>
                <Track />
              </Suspense>
            }
          />
          {["login", "register", "forgot", "reset", "verify"].map((type) => (
            <Route
              path={"/" + type}
              key={type}
              element={<Auth key={type} type={type} />}
            />
          ))}
          <Route
            path="/profile"
            element={guard(me && <Profile key={me.id} me={me} />)}
          />
          <Route path="/trips" element={guard(<Trips />)} />
          <Route path="/pnr" element={guard(<Trips key={here.search} pnr />)} />
          <Route
            path="/admin"
            element={guard(
              me?.role === "admin" ? <Admin /> : <p>Admin access required.</p>,
            )}
          />
          <Route path="*" element={<Link to="/">Return home</Link>} />
        </Routes>
        <footer>
          RailTrack Demo · Fictional services and test payments only. No
          official railway reservations. All times IST.
        </footer>
      </main>
      <Toast />
    </div>
  );
}
createRoot(document.getElementById("root")!).render(
  <QueryClientProvider client={client}>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </QueryClientProvider>,
);
