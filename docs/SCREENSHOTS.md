# Taking screenshots for documentation

1. Start the app with an **empty** database and a setup code you know (`SETUP_PASSWORD`). Create the first account at `/?setup=1` and set up two-factor authentication.
2. Fill it with a fictional event: `npm run seed-demo` (Docker: `docker compose exec app npm run seed-demo`).
   Everything is fake: event "Example Radio Meeting 2027", callsigns `DEMO01`..`DEMO12`, `example.com` emails; no email is sent.
3. Open the screens below and capture them (browser width about 1200 px).

| Screen | URL | Notes |
|---|---|---|
| Front page | `/` | Desktop width 1440 px so the radio and the highlight box are beside the title |
| Programme, contacts | `/program`, `/contact` | |
| Booking form | `/book` | Show a room selection with prices |
| Public guest list | `/book?public=1` | Only guests who allow publishing appear |
| Admin login | `/?admin=1` | Before logging in |
| Event setup sections | `/?setup=1` | Pick each section in the tree on the left |
| Dashboard and registration settings | `/?admin=1` | Scroll through the panel |
| Bookings table | `/?admin=1` | Includes a cancelled and a checked-in row |
| Report: hotel list, check-in desk, summary | `/report` | Log in via the admin session |
| Printable slip | `/report` | Open a slip from the check-in view |

Do not capture real attendee data; use only the demo database.

The finished screenshots live in `docs/screenshots/` (`guest/`, `admin/` and `setup/`) and are described in
[screenshots/README.md](screenshots/README.md).
