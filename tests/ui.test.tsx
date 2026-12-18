// @vitest-environment jsdom
// @vitest-environment-options {"url":"http://localhost:8080/"}
import dotenv from "dotenv";

dotenv.config({
  path: process.env.TEST_ENV_FILE || ".env.docker",
});
import { it, expect, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClientProvider } from "@tanstack/react-query";
import { Home } from "../frontend/Search";
import { client, post, Toast, http } from "../frontend/shared";
beforeEach(() => {
  http.defaults.baseURL =
    process.env.TEST_API_URL || "http://localhost:4000/api";

  http.defaults.withCredentials = true;
  http.defaults.headers.common["X-RailTrack"] = "1";

  delete http.defaults.headers.common["Origin"];
});

it("loads real station results, books with mock checkout, then cancels", async () => {
  const me = await post("auth/login", {
    email: "user@railtrack.test",
    password: process.env.DEMO_PASSWORD,
  });
  me.passengers = [];
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <Home me={me} />
        <Toast />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  await screen.findByDisplayValue("New Delhi");
  fireEvent.click(screen.getByText("Search trains"));
  fireEvent.click((await screen.findAllByText("Book"))[0]);
  fireEvent.change(screen.getByLabelText("Name"), {
    target: { value: "Demo Passenger" },
  });
  fireEvent.click(screen.getByText(/Hold seats/));
  fireEvent.click(await screen.findByText(/Simulate payment/));
  expect(await screen.findByText("Download PDF")).toBeTruthy();
  window.confirm = () => true;
  fireEvent.click(screen.getByText("Cancel ticket"));
  expect(await screen.findByText(/Full simulated refund/)).toBeTruthy();
  await post("auth/logout");
}, 15000);

import { Auth } from "../frontend/Tickets";
import { Routes, Route } from "react-router-dom";
import { cleanup } from "@testing-library/react";
it("submits only credentials, follows the return URL and authenticates the session", async () => {
  cleanup();

  const fields: string[][] = [];
  const listener = http.interceptors.request.use((config) => {
    if (config.url === "auth/login")
      fields.push(Object.keys(config.data).sort());
    return config;
  });
  try {
    window.location.hash = "#irrelevant-fragment";
    render(
      <MemoryRouter initialEntries={["/login?next=%2Ftrips"]}>
        <Routes>
          <Route path="/login" element={<Auth type="login" />} />
          <Route path="/trips" element={<div>Signed in successfully</div>} />
        </Routes>
      </MemoryRouter>,
    );
    fireEvent.change(screen.getByLabelText("email"), {
      target: { value: "user@railtrack.test" },
    });
    fireEvent.change(screen.getByLabelText("password"), {
      target: { value: process.env.DEMO_PASSWORD },
    });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    await screen.findByText("Signed in successfully", {}, { timeout: 5000 });
    expect(fields).toEqual([["email", "password"]]);
    expect((await http.get("me")).data.email).toBe("user@railtrack.test");
    await post("auth/refresh");
    expect((await http.get("me")).data.role).toBe("user");
    await post("auth/logout");
  } finally {
    http.interceptors.request.eject(listener);
    window.location.hash = "";
    cleanup();
  }
});
