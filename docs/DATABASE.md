# Data model

The source of truth is backend/prisma/schema.prisma. The initial SQL migration adds positive fare, quantity and segment checks alongside generated keys and foreign keys.

```mermaid
erDiagram
 User ||--o{ Passenger : saves
 User ||--o{ Booking : creates
 User ||--o{ Notification : receives
 User ||--o{ AuditLog : acts
 Route ||--o{ RouteStop : orders
 Station ||--o{ RouteStop : identifies
 Route ||--o{ Train : serves
 Train ||--o| Schedule : follows
 Train ||--o{ TrainRun : operates
 Train ||--o{ Coach : contains
 Coach ||--o{ Seat : contains
 TrainRun ||--o| TrainLocation : latest
 TrainRun ||--o{ Booking : carries
 Booking ||--|{ BookingPassenger : snapshots
 BookingPassenger ||--o| WaitingList : queues
 BookingPassenger ||--o{ SeatReservation : occupies
 TrainRun ||--o{ SeatReservation : dates
 Seat ||--o{ SeatReservation : allocates
 Booking ||--o| Payment : charges
 Payment ||--o| Refund : reverses
```

The generated Prisma collection fields include some relationships limited to one row by a unique foreign key. The diagram shows their database cardinality. Saved Passenger profiles are independent of BookingPassenger snapshots. Changing a profile never edits a ticket.

A run is unique by train and origin date in IST. Search considers the previous run date for boarding after midnight. Stops store cumulative minutes. Fares are whole INR per leg, multiplied by the number of legs and passengers. The gateway receives paise. Queue entries are scoped by passenger through booking, class and run. A booking may contain mixed statuses. Held and Paid inventory blocks seats until release.

For A–B–C, a passenger riding A–C inserts segment 0 and segment 1. A–B and B–C can use the same seat because the occupied intervals are half-open. The unique index on seatId, runId and segment prevents an overlap even if an application writer misses an availability check. Other unique keys cover owner plus request key, PNR, payment order, refund per payment, station code, train number and seat number within a coach. Foreign-key indexes support route assembly and queue operations.

The run row lock trades some concurrency for straightforward allocation. Different runs can proceed independently on native PostgreSQL. An availability response is a snapshot. Only the hold confirms the current assignment. Prisma transactions roll back dependent changes together on a constraint error. For schema changes use Prisma migrate dev on a separate development database, review the SQL, preserve the extra CHECK constraints and apply with migrate deploy. The embedded fallback bootstraps the first migration only.
