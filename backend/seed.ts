import { db, day, categories } from "./base";
import bcrypt from "bcrypt";
import { z } from "zod";
const password = await bcrypt.hash(
  z.string().min(10).parse(process.env.DEMO_PASSWORD),
  12,
);
for (const role of ["user", "admin"]) {
  const email = role + "@railtrack.test";
  await db.user.upsert({
    where: { email },
    update: {},
    create: {
      email,
      name: role === "admin" ? "Operations" : "Aarav",
      password,
      role,
      verified: true,
      disabled: false,
      version: 0,
    },
  });
}
const data = `NDLS New_Delhi 28.64 77.22
AGC Agra 27.16 77.99
KOTA Kota 25.21 75.88
BRC Vadodara 22.31 73.18
MMCT Mumbai_Central 18.97 72.82
JP Jaipur 26.92 75.79
AII Ajmer 26.45 74.63
ADI Ahmedabad 23.02 72.6
ST Surat 21.2 72.84
CNB Kanpur 26.45 80.35
LKO Lucknow 26.83 80.92
BSB Varanasi 25.32 82.99
PNBE Patna 25.6 85.14
HWH Howrah 22.58 88.34
PUNE Pune 18.53 73.87
SUR Solapur 17.66 75.9
HYB Hyderabad 17.39 78.47
SBC Bengaluru 12.98 77.57
KPD Katpadi 12.97 79.14
MAS Chennai 13.08 80.27`;
const stations: { id: number }[] = [];
for (const line of data.split("\n")) {
  const [code, name, x, y] = line.split(" ");
  stations.push(
    await db.station.upsert({
      where: { code },
      update: {},
      create: { code, name: name.replace("_", " "), lat: +x, lng: +y },
    }),
  );
}
const paths = [
  [0, 1, 2, 3, 4],
  [0, 5, 6, 7, 8, 4],
  [0, 9, 10, 11, 12, 13],
  [4, 14, 15, 16, 17],
  [17, 18, 19],
];
for (const [
  i,
  name,
] of "Meridian,Amber Coast,Yamuna Blue,Deccan Star,Coral Bay,Western Sky,Aravali Dawn,Eastern Pearl,Monsoon Wind,Lotus City,Silver Palm,Desert Moon,Ganga Mist,Indigo Hill,Marina Light"
  .split(",")
  .entries()) {
  let path = paths[i % 5];
  if (i >= 10) path = [...path].reverse();
  const number = String(81001 + i),
    route = await db.route.upsert({
      where: { name },
      update: {},
      create: {
        name,
        routeStops: {
          create: path.map((s, position) => ({
            position,
            stationId: stations[s].id,
            minutes:
              position * (i % 5 === 4 ? 170 : 220) +
              Math.max(0, position - 1) * 5,
          })),
        },
      },
    });
  const train = await db.train.upsert({
    where: { number },
    update: {},
    create: {
      number,
      name: name + " Express",
      active: true,
      routeId: route.id,
      schedules: { create: { days: "0123456", departure: 360 + i * 60 } },
      coachs: {
        create: categories.map((category, j) => ({
          category,
          code: ["S1", "B1", "A1", "H1", "C1"][j],
          fare: [135, 345, 480, 790, 180][j] + i * 3,
          seats: {
            create: Array.from({ length: 12 }, (_, k) => ({
              number: k + 1,
              berth: (j === 4 ? ["Window", "Aisle"] : ["Lower", "Upper"])[
                k % 2
              ],
            })),
          },
        })),
      },
    },
  });
  await db.trainRun.createMany({
    data: Array.from({ length: 61 }, (_, d) => ({
      date: day(d),
      trainId: train.id,
      delay: (i % 4) * 4,
    })),
    skipDuplicates: true,
  });
}
if (!process.env.VITEST && !process.env.LOCAL_DEMO) await db.$disconnect();
