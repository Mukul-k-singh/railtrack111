import { paths } from "./http";
import { day } from "./base";
const passenger = { name: "Demo Rider", age: 30, preference: "Lower" };
const credentials = {
  email: "user@railtrack.test",
  password: "enter-your-local-password",
};
const queries: Record<string, Record<string, string | number>> = {
  search: { from: 1, to: 5, date: day(), category: "3AC", q: "81001" },
  pnr: { pnr: "1234567890" },
  ticket: { pnr: "1234567890" },
  track: { number: "81001" },
  "admin/list": { model: "booking", page: 1, q: "", filter: "" },
};
const examples: Record<string, unknown> = {
  "auth/register": { name: "Demo Rider", ...credentials },
  "auth/login": credentials,
  "auth/reset": { token: "email-token", password: credentials.password },
  "auth/verify": { token: "email-token" },
  "auth/resend": { email: credentials.email },
  "auth/forgot": { email: credentials.email },
  me: { name: "Demo Rider" },
  passengers: passenger,
  orders: {
    key: "43789bfe-994c-4211-8db7-bb276efc62e9",
    runId: 2,
    start: 0,
    end: 4,
    category: "3AC",
    people: [passenger],
    provider: "mock",
  },
  payments: { orderId: "local_1234567890", failed: false },
  cancel: { pnr: "1234567890" },
  "admin/save": { model: "trainRun", rowId: 1, data: { delay: 15 } },
  webhook: {
    event: "payment.captured",
    payload: { payment: { entity: { id: "test", order_id: "test" } } },
  },
};
export function document() {
  for (const [path, methods] of Object.entries(paths)) {
    const name = path.slice(5);
    if (name === "auth/login")
      methods.post.responses[403] = {
        description: "EMAIL_NOT_VERIFIED or failed origin check",
      };
    if (methods.get && queries[name])
      methods.get.parameters = Object.entries(queries[name]).map(
        ([key, value]) => ({
          name: key,
          in: "query",
          required: !["q", "filter"].includes(key) || name === "admin/list",
          schema: { type: typeof value === "number" ? "integer" : "string" },
          example: value,
        }),
      );
    if (methods.post) {
      methods.post.parameters = [
        {
          name: name === "webhook" ? "X-Razorpay-Signature" : "X-RailTrack",
          in: "header",
          required: true,
          schema: { type: "string" },
          example: name === "webhook" ? "hex-digest" : "1",
        },
      ];
      if (examples[name])
        methods.post.requestBody = {
          required: true,
          content: {
            "application/json": {
              schema: { type: "object" },
              example: examples[name],
            },
          },
        };
    }
  }
  return {
    openapi: "3.0.3",
    info: {
      title: "RailTrack local demo",
      version: "1.0.0",
      description:
        "Use the frontend origin /docs/ for interactive POST requests. Replace example IDs with search results.",
    },
    paths,
  };
}
