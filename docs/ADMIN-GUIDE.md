# Admin guide

For event organizers. There are two areas, and everyone who uses them has their own **account** (email, password and a second factor):

| Area | Address | Account role | Who |
|---|---|---|---|
| Booking admin | `<site>/?admin=1` | Booking admin (or Event setup) | Everyone who handles bookings: registration settings, bookings table, edits, CSV. The report and check-in tool at `<site>/report` uses the same sign-in. |
| Event setup | `<site>/?setup=1` | Event setup | One or two people who configure the event: event details, currencies, structure, room types, prices, room inventory, translations, API, admin users, data protection and event shutdown. |

**Dark or light theme.** The button at the top right of booking admin and event setup switches the colours. The choice is remembered in that browser; before you choose, it follows the setting of your computer or phone.

A booking admin account cannot change the event setup, so it can be given to the whole team. An event setup account also opens the booking admin.

## 1. Signing in and two-factor authentication

**First time (the person who installs the system).** Open `<site>/?setup=1`. On a fresh system you are asked for the *setup code*
(`SETUP_PASSWORD` in `.env`, or the random code printed in the server log, `docker compose logs app`, when it is empty or still a `change-me-...` placeholder; for hosted events it is in the welcome email), your name, email and a password (at least 12 characters).
That creates the first Event setup account. The setup code is only used for this first account; after that it opens nothing.

**Two-factor authentication is required for everyone.** Right after the first sign-in you choose how to confirm future sign-ins:

- **Authenticator app** (recommended): scan the QR code with Aegis, Google or Microsoft Authenticator, 1Password or similar.
- **Passkey**: fingerprint, face, screen lock or a security key.
- **Email code**: a 6-digit code to your account email (only if the server can send email; the weakest option, good as a backup).

You also get **10 recovery codes**. Each works once if you lose your phone or passkey. Save them in a password manager.

**Every later sign-in**: email and password, then the second factor. Sessions last 12 hours. **Log out** ends the session.
Codes from the authenticator app can be used only once. 5 wrong second-factor codes end the attempt, 5 wrong passwords lock the
account for 15 minutes, and 10 failed attempts from one address block that address for 15 minutes.

**My account and security** (first card on every admin page): change your password (this signs out your other devices), add or remove
a passkey, authenticator app or email code (always keep at least one), make new recovery codes, sign out other devices.

**Forgot the password?** Use "Forgot password?" on the sign-in form: a link is emailed (valid for one hour). The second factor stays the same.

## 1a. Admin users (setup page)

The **Admin users** card on the setup page is for Event setup accounts:

| Action | What it does |
|---|---|
| Create invitation | Enter email, name and role (**Booking admin** or **Event setup**). The person gets an email, and you also see the link (valid 7 days) to send yourself. They choose a password and set up 2FA. |
| Role | Changing it signs the person out. You cannot change your own role. |
| Disable / Enable | A disabled account cannot sign in and is signed out immediately. |
| Reset 2FA | For a lost phone: removes all second factors and recovery codes. The person signs in with the password and sets up a new second factor. |
| New invite link | For people who have not accepted their invitation yet. |
| Delete | Removes the account. There is always at least one active Event setup account. |

**Locked out completely?** Whoever runs the server can use the emergency tool:
`node scripts/admin-user.js list | reset-2fa <email> | unlock <email> | invite <email> [setup|admin]` (Docker: `docker compose exec app node scripts/admin-user.js ...`).
`invite` prints a one-time link that sets a new password for an existing account or creates a new one.

Sign-ins, failed attempts and account changes are written to the event log (`event_log` table) with the email address and IP.
The log is emptied at event shutdown.

## 1b. Event setup (setup page, first thing to do)

The setup page (`/?setup=1`) is a **tree of sections**: pick a section in the list on the left (on a phone it is a drop-down) and only that
section is shown. The sections are *Event* (What and where, When, Prices and payment, Languages), *Accommodation* (Room types, Room prices
and inventory, Camping), *Extras and vendors*, *Communication and privacy* (Contact and email, Privacy and data retention, Branding) and
*People and integrations* (Administrators, API and webhooks). A section about a module that is switched off (for example Camping) is greyed out.

Start with **Event -> What and where**: the **country** comes first and suggests the native currency, the default language and extra
currencies for guests. The event fields in that section identify your event: name, short name,
organizer, location, dates text, check-in/out texts, contact email and sender name,
logo URLs, accent color and home link. The values are stored in the database (`event_config` table) and used on the booking
page, emails, report tool and CSV file names.

On a fresh install the card opens by itself and visitors see a "booking is not open yet" page until you save it. Required:
event name, short name and organizer. Logo and home URLs must start with `http://` or `https://`; the accent color is a hex value.
Changes apply immediately (reload the booking page).

The **Privacy and data retention** group of the card holds the data controller (defaults to the organizer), an optional postal
address, the privacy contact email, an optional URL to your own privacy notice, the **last day of the event**, the **retention
period in days** (default 30) and a **retention hold**. These feed the privacy notice at `/privacy`, the statement on the booking
form and the deletion date shown to participants. See section 9 and [GDPR.md](GDPR.md).

**Event profile and modules.** The group *Event profile and modules* decides what the booking page offers. There are four switches:
*Rooms and single beds*, *Camping* (camper vans and tents), *Day attendance* (registration as a visitor for the event days) and
*Vendor spaces* (sales and flea market, see section 5c). The *Event profile* is only a starting point that sets the switches:
**Overnight event** (rooms, camping and day attendance), **One-day event** (day attendance only), **Hamfest / fair** (day attendance and
vendor spaces) and **Custom**. After choosing a profile you can change any switch, so mixed events work too, for example a hamfest with
camping or a meeting with a flea market. Changing a switch by hand moves the profile to the matching preset or to *Custom*. At least one
switch must stay on. Switching a module off hides it from the booking page and refuses new bookings of that kind; existing bookings stay.
When neither rooms nor camping is on, the event has no accommodation: the event days are all included for attendees, the availability bar
is hidden and the meeting fee is the only base price (set it to 0 for a free event). Event setups saved before this feature keep working:
*overnight* turns rooms, camping and day attendance on, *day* turns day attendance on.

**Payment info.** *How guests pay* is a short text shown on
the booking page and in the confirmation email, for example "Pay at the door by card or cash". To take payments, use the **Online payments** card in the same section; it guides you step by step (see [PAYMENTS.md](PAYMENTS.md)).

**Extras (setup page).** The **Extras** card lists optional things guests can add: a dinner, an excursion, a workshop. Each extra has
an id (letters, digits and "-"), a name, a description, a price (0 = free), a maximum quantity per booking, an optional capacity
(0 = unlimited) and an optional sign-up deadline. Disabled extras are hidden from guests. The name and price are copied into each
booking when it is made, so later price changes do not alter existing bookings until you use *Recalculate all prices*. Names and
descriptions can be translated in the translations card. Cancelled bookings free their capacity.

## 1c. Front page (setup page)

The address of your event (`<site>/`) shows a **front page**, not the booking form: the event name in large type, dates and venue, a welcome text, a main picture, highlight cards, a photo gallery, exhibitors and partner logos. Booking is one button away at `<site>/book`.

Set it up in **Front page** on the setup page:

* **Welcome and main picture**: a tagline (for example "Welcome to the best event in the world!"), a longer welcome text (blank line = new paragraph), the main picture behind the event name, and whether vendors who agreed to be listed are shown as exhibitors. **Open the front page** shows the result in a new tab. Translate the texts in *Languages and translations*.
* **Highlights**: cards with a picture, title, optional time and a short text: the magician, the bearded lady, the flea market. Order with the arrow buttons; untick *Shown* to hide a card without deleting it.
* **Gallery**: pictures in a grid. Clicking one opens it large.
* **Partners and ads**: sponsors and partner logos at the bottom of the page, grouped as Gold (large), Silver (medium) and Standard (small).

**Pictures.** PNG, JPEG or WebP only (SVG is refused). The browser shrinks the picture before upload; the server accepts at most 1.5 MB per picture and checks the real file content. Pictures are stored in the database and served from `/media/<id>`. An uploaded picture that is not saved anywhere is removed after an hour. Only use pictures you may publish, and take care with recognisable people.

**Selling advertising.** Under *Extras and vendors → Vendor spaces* add a space of type **Advertising slot** (the Vendor spaces module must be on). When a vendor books it, the confirmation page and email contain a private link `<site>/partner/<token>`. There the vendor fills in name, link, a short text and a logo. Nothing is shown until you approve it under *Partners and ads* (choose the tier, set *Shown*). If the vendor edits an approved ad it goes back to *Waiting for approval*. Ads of cancelled bookings are hidden, and erasing a booking removes its ad. You can also add partners yourself without any booking.

**Links.** Old links keep working: `/?join=…`, `/?bypass=…` and `/?public=1` redirect to `/book` with the same parameters, so emails already sent are fine. `/?admin=1`, `/?setup=1`, `/report` and `/privacy` are unchanged.

## 1e. Talk-in, contacts and safety plan (setup page, Front page)

- **Radio talk-in:** switch "Hand-held radio on the front page" on and write the talk-in frequency; the frequency for reaching the organizers is optional. Switching it off hides both. On wide screens the radio floats beside the front page title; on narrow screens it is shown below the date and place cards.
- **Organizer contacts:** phone, email, organizer website and free text, shown on `/contact`.
- **Safety plan:** upload a PDF (max 5 MB), give a link, or write the key information. The front page button opens the document directly, or `/safety` if there is text or both a PDF and a link.
- Everything here is public. PDF upload is switched off in the demo, which comes with an example site map.

## 1d. Programme (setup page, Event > Programme)
What happens, when and where. Guests see the shown entries at `/program`, grouped by day, with an "Add to your calendar" download and a calendar subscription (`webcal://`) that picks up later changes (how often depends on the calendar app); the front page gets a button when there is at least one entry.
- Every entry has a date, a start time and a title; end time, place, speaker and description are optional. An entry cannot run past midnight: split it.
- **Limited places:** create the item under Extras (places and price are set there) and pick it in "Sign-up through an extra". The programme then shows the places left and a sign-up button. New guests can pick the extra while booking.
- **Already registered guests** use `/signup`: they give the email address of their booking and get a personal link (valid 2 days). On that page they choose a quantity and press Confirm; they get a summary by email. Opening the link alone changes nothing.
- **Front page box:** tick "Highlight on front page" on the entries you want to promote. Before the event the box lists them (up to 4); while the event runs it shows what is on now and next, and after the last entry it disappears. "Coming up box" switches it off or shows it always. Set "Event time zone" so that "now" is right. The box floats beside the title on wide screens and sits below the date cards on narrow ones. It updates when the page is loaded again.
- **Invitations:** "Send invitation to registered guests" on a linked entry emails everyone who has not signed up for it (link valid 14 days). Nothing is reserved until the guest confirms. Email must be configured.
- **Payments:** if the booking was marked Paid and the sign-up costs money, it returns to Unpaid and the organizer comment says how much was paid and how much is still due. A guest cannot cancel something already paid; do that in booking admin.
- "Room size" is information only; nothing is counted.
- The editor warns when two entries share a place at the same time, but still saves them.
- Translate titles, places and descriptions under Languages > Translations.

## 5c. Vendor spaces (setup page)

For hamfests and fairs the **Vendor spaces** card lists spaces that sellers and exhibitors can reserve: a flea market table, a trunk sale
spot, a sales or demo booth, or anything you define yourself. The card is meant for events where the *Vendor spaces* switch in Event
setup is on (the card tells you if it is off). Each space has:

* an **id** (letters, digits and "-", fixed once saved; it must differ from the ids of your extras), a **name**, a **description** and a
  **type** (table, trunk sale, booth, other);
* a **day** (one event day, or all days) and optional **start and end times**;
* free **size**, **power** and **location** texts, shown to the booker;
* a **price** with a **pricing** mode: *per item* (price times quantity), *per metre* (the quantity is the number of metres) or *per day*
  (price times quantity times the number of event days, for spaces that are not tied to one day), and a **unit label** such as "table" or "metre";
* **max per booking**, **capacity** (0 = unlimited) and an optional **sign-up deadline**;
* a **question to the booker**, for example "What will you sell or show?", that can be required, and an **On** switch.

Guests use the spaces in two ways. The booking page has a **Vendor registration** card for vendors who need no accommodation: they pick one
or more spaces, answer the question and give one contact person. The same spaces also appear as an optional section in a normal booking
(a day visitor, a room or a camper booking can add a table). A vendor does not need a callsign: without one the booking gets a reference
beginning with V. A vendor booking has no meeting fee, so the total is the spaces and any extras. The booker can list **names for entry
tickets** (one per line, besides the contact person, at most 20). The information the vendor supplies is what the organizer works from:
in **Edit booking** you can change the quantity, the answer to the question and the ticket names. Entry tickets are not priced by
themselves; if you charge for them, add an extra such as "Entry ticket" to the Extras card.

The bookings table shows vendor bookings with a *VENDOR* tag, and the **Extras** column lists the spaces with the booker's answers and the number of ticket names.
The dashboard counts vendor bookings and the totals per space. Names, descriptions and questions can be translated in the Translations card.

## 2. Dashboard (top of the page)

Cards computed from the bookings table: total bookings, booked / total rooms per room type (with how many rooms are full
and which are still open, e.g. `OH2ABC-7 (2/3)`), single beds, camper vans, tent spots, day visitors, meal packages,
extra nights (one counter each) and estimated revenue (sum of stored prices).

Note: the cards count every row in the table, including `CANCELLED` bookings.

## 3. Registration settings

Change the values and press **Save settings**. Changes take effect immediately.

| Setting | What it does |
| --- | --- |
| Registration open | Switch registration on/off. |
| Registration closes | Date `YYYY-MM-DD`. Registration closes automatically at 23:59 on that date (server time zone, `TZ`). To reopen after the date has passed, move or clear the date. |
| Allow solo double room | Lets one person book a whole double room alone. They pay the full room price and nobody can join. |
| Allow single bed booking | Enables the single-bed option. It is only shown when all single rooms (`1S-W`, `1S-NW`) are full **and** a multi-person room has a free bed that is not marked solo. Also set the number of slots under Pricing. |
| Announcement banner | Highlighted message on the booking page. Empty = hidden. |
| Registration closed message | Text shown on the booking page when registration is closed. |
| Bypass link (secret registration link) | Anyone with the link can register even when registration is closed. **Regenerate** creates a new token and invalidates old links, **Clear** disables it. The full link (`<site>/?bypass=<token>`) is shown below the field. Press **Save settings** after changing it. |
| Camper van info text / Tent info text | Shown when the guest picks that option and included in their confirmation email. |
| Price disclaimer | Shown under prices and in emails. Empty = hidden. |
| Tent spots enabled | Hide/disable tent bookings. |

Join links (`<site>/book?join=<booking ref>`; older `/?join=` links redirect there) always work, also when registration is closed, so roommates can still join
an existing booking.

## 4. Pricing (setup page)

Edit and press **Save pricing**: full board per person, camper van per night (2 nights are charged), tent (weekend),
single bed price and number of single-bed slots (0 = off), meeting fee for the full weekend and for a single day, and the
price of each room type (whole room). Amounts are in the event's native currency (see 4b).

**Existing bookings keep their stored price.** After changing prices, press **Recalculate prices** above the bookings
table to recalculate all active bookings (`CONFIRMED`, `CHECKED_IN`, `NEEDS_ATTENTION`). The guests are not emailed by
this action. Editing a single booking recalculates only that booking.

How prices are built: room price divided by the room's persons per guest (the whole price for a solo room), plus the
meeting fee, plus the meal package if chosen. Each extra night costs the room price divided by the nights included in the room price, divided the same way.

## 4b. Currencies (setup page)

The event has one **native currency** (**Event setup -> What and where -> Country and currency**: pick the country and the currency follows; default EUR). Enter all prices in it; it is what guests
pay and what appears in emails, the report and the CSV export. Existing prices are **not** converted when you change it.

To help guests from other countries, add **extra currencies** (for example `USD, GBP`) in the same group. A guest can then
pick one on the booking form and sees an approximate total marked with ≈; the booking and the payment stay in the native
currency, and the guest's confirmation email repeats the approximate amount with the rate used. Set the rates in the
**Currencies** card (1 native unit = X of the other currency): type them in, or press **Fetch ECB rates** to load the
European Central Bank's daily reference rates. Rates you typed by hand and marked **Keep (manual)** are not overwritten
by the fetch. A currency without a rate is not offered to guests. See [CURRENCIES.md](CURRENCIES.md).

## 5b. Event structure (setup page)

The **Event structure** card defines the shape of your event:

- **Event days**: the core period from the first to the last day (1-7 days), each with a long and a short label. Day visitors choose among these days.
- **Nights included in the room price**: normally the number of days. Room, camper and single-bed prices cover this many nights.
- **Extra nights** (optional): nights before or after the core period, e.g. "Thursday night". Room and single-bed guests can add them; each costs the room price divided by the nights included. Joiners always get the extra nights of the room they join.
- **Meal package**: switch it on or off, set the one-line summary and the contents (one item per line). The price is set under Pricing.

Days and extra nights that already have bookings cannot be removed. Press **Save event structure**; the page reloads.
**Per-night mode.** Set *How are rooms booked?* to *Per night* to let guests pick which nights of the event they stay. Each event day then has exactly one night, the number of core nights follows the number of days, and the room price is split evenly across the nights (a partial stay costs `room price x nights stayed / core nights`, rounded). Availability is counted per night, so a room type can be full on one night and still open on another. Rules:

- Applies to rooms and single beds only; camper and tent bookings stay whole-event.
- Roommates inherit the primary booker's nights and extra nights.
- Choosing every night is the same as the default whole-event stay.
- You cannot switch back to *Whole period* while any booking has specific nights, and you cannot remove a day or extra night that bookings use.
- In the booking edit dialog the *Nights* field appears only in per-night mode. Changing the primary booker's nights does not update roommates automatically.

Individually priced meals are not supported; use the meal package.

## 5a. Room types (setup page)

The **Room types** card (top of the panel, below Event setup) defines the accommodation you offer. Each row has an **Id**
(short code such as `2S`; fixed after saving), a **Description**, **Persons** per room, **Count** of rooms and **Price** per
room. Write the description in English; other languages are added in **Translations -> Event content**, like all other
event texts. Use **+ Add room type**, the arrows to reorder and the cross to delete, then press **Save room types**; the
page reloads.

Rules: a room type that already has bookings cannot be deleted (set its count to 0) and its capacity cannot be changed.
Single-person types drive the "single bed" rule and two-person types can allow solo use.

## 5. Room inventory (setup page)

Set how many rooms of each type exist, plus the number of camper van and tent spots, then press **Save inventory**.
Lowering a number below what is already booked does not cancel anything; it only stops new bookings.

## 6. The bookings table

Rooms are shown as groups: the primary booker (house icon) with the joiners (arrow) beneath. Camper vans are grouped
the same way. Column headers sort the table; **Clear sort** returns to the grouped view. **Export CSV** downloads
all rows with all fields.

Careful with the CSV: it contains names, emails and phone numbers. Keep it off shared drives and out of Git. Opening
it in a spreadsheet can execute formulas that start with `=`, so open it in a text editor first if in doubt.

The **Extras** column shows what each booking chose and the **Payment** column shows UNPAID, PAID or WAIVED (a booking whose total is 0 is
WAIVED automatically). Click the payment badge to toggle between unpaid and paid, for example when a guest has paid at the door. The
dashboard shows totals per extra (how many to order for catering). In **Edit booking** you can change the chosen extras; the price is
recalculated and the capacity limit is not enforced for the organizer.

Each row has two buttons: one for **Edit booking** and one for **Change accommodation**. Status colors: `CANCELLED` and
`NEEDS_ATTENTION` rows are highlighted.

### 6.1 Edit booking

Opens a form for one booking. Editable: callsign, name, email, phone, country, status (`CONFIRMED`, `CANCELLED`,
`NEEDS_ATTENTION`), day-visitor days, dietary requirements, meal package, extra nights, solo room, publish consent,
staff flag, room number, additional information, organizer comment.

- **Export data (JSON)** downloads everything stored about this booking (access / portability request). **Erase data…** permanently deletes the booking and related log entries (see section 9).
- **Send change notification email to guest** (ticked by default): emails the guest the updated services and total.
- Changing the meal package, extra nights, day-visitor days, solo room (or the booking type/room) **recalculates that booking's price**.
- **Room number** is copied to everyone in the same room. It is for organizers only and is not shown to guests.
- **Organizer comment** is internal only.
- **Staff** shows an organizer badge on the public "Who's coming?" page; **Publish consent** controls whether the guest
  appears there at all (callsign and first name only).
- Setting the status to **CANCELLED** on a room's primary booker flags every other active person in that room as
  `NEEDS_ATTENTION`, writes a note in their organizer comment and emails them asking them to contact the organizers.
  Reassign them (see Change role) or cancel them too.
- A callsign can only have one active booking. Reusing a callsign that already has one gives an error.

**Change role** (room and single-bed bookings only):
- *Joiner -> primary booker*: pick a free room type. The person becomes the holder of a new room and the price is
  recalculated. Fails when no room of that type is left.
- *Primary booker -> joiner*: pick another room (by booking reference) with a free bed. The person moves in; anyone who
  was in their old room is flagged `NEEDS_ATTENTION` so you can reassign them. The dialog warns about this.

### 6.2 Change accommodation

Moves a guest to another type: hotel room (choose room type), camper van, tent, single bed or day visitor. The dialog shows
the current and the new accommodation with capacity and the price difference. It refuses when no room of the chosen type is
left, or when the room's current joiners would not fit the new type. Tick **Send change notification email to guest** to
email the old/new accommodation, the price difference and the new breakdown (organizers are in BCC). The price is
recalculated.

## 6b. Languages and translations (setup page)

Enable languages in **Event setup -> Languages** and edit texts in the **Translations** card (below the privacy card).
Guests pick their language on the booking pages and get emails in it. See [LANGUAGES.md](LANGUAGES.md). Remember to
translate your own texts (announcement, day labels, package texts, room type names) under **Event content**, and have the
privacy notice translations checked before you rely on them. The admin panel and this report stay in English.

## 6c. API and webhooks (setup page)

To connect other systems (accounting, a club register, a web shop, your own website) first switch **API for other systems** on in *Event setup* (group Integrations). The **API and webhooks** card then lets you:

- **Create API keys**: one per system, with only the permissions it needs (*stats* = counts without personal data, *bookings:read*, *bookings:write*) and an optional validity. The key is shown once; copy it into the other system. Revoke a key at any time; the list shows when it was last used.
- **Add webhooks**: addresses (https) that are called when a booking is created, changed, cancelled, paid or erased. Choose whether to send the full booking or no personal data. *Send test* checks the address; *Log* shows recent deliveries and errors.

Everything the other system may do, with examples, is in [API.md](API.md). The API is off by default; hosted events too.

## 7. Report and check-in tool (`/report`)

Sign in with your admin account (the same one as on the admin page). The views open in English. When the event has more
than one language enabled, the language list in the top bar shows them in any of those languages. Top buttons:

| Button | Use |
| --- | --- |
| Hotel list | Guests grouped by room, with room numbers, extra nights and meals. Print or save as PDF for the hotel before the event. |
| Check-in | Search a guest by callsign/name/booking reference and open a printable confirmation slip with what they owe at arrival. **Check in and print confirmation** sets the status to `CHECKED_IN` and opens the slip; **Print confirmation** only prints the slip without checking in. |
| Summary | Totals and meal counts for catering. |
| CSV | Download of the guest list (spreadsheet formulas are neutralized). |
| PDF | Opens the browser's print dialog; choose **Save as PDF**. |

The printed confirmation is in English, followed by the language chosen in the list or, when English is chosen, the
language the guest booked in (if it is enabled).

Payment is taken at the venue (cash, Visa, Mastercard).

## 8. Operations

**Change another secret (database, SMTP, session signing).** Edit `.env`, then re-create the container so it reads the file:
`docker compose up -d` (native install: restart `node src/server.js` with the new environment). Changing `SESSION_SECRET` also makes every
registered authenticator app unusable (the secrets are stored encrypted with a key derived from it): reset 2FA for the accounts afterwards. Admin passwords are
changed in **My account and security**, not in `.env`.

**Typical tasks**

| Task | How |
| --- | --- |
| Open/close registration | Registration settings: toggle and/or set the closing date, Save settings. |
| Let a late guest register | Give them the bypass link (Regenerate first if the old one was shared widely). |
| Raise a price | Pricing: change and Save pricing, then Recalculate prices. |
| Add rooms | Room inventory: raise the number, Save inventory. |
| Guest cancels | Edit booking: status `CANCELLED`. If it was a room's primary booker, deal with the flagged roommates. |
| Guest wants another room or a camper van | Change accommodation. |
| Assign hotel room numbers | Edit booking on any occupant: enter the room number; the whole room gets it. |
| Mark organizers | Edit booking: tick **Staff**. |
| Remove someone from the public list | Edit booking: untick **Publish consent**. |

**Troubleshooting**

| Symptom | Likely cause |
| --- | --- |
| "Not logged in" / the panel stops loading | Session expired (12 h) or `SESSION_SECRET` changed. Log in again. |
| Guests do not get emails | `SMTP_HOST` is empty or wrong. With SMTP disabled the app only writes the emails to its log. Failures are recorded in the `event_log` table (`email_failed`). The booking itself is saved either way. |
| Registration closed earlier or later than expected | Check the closing date and the `TZ` setting. |
| Prices look old | Existing bookings keep their stored price; run Recalculate prices. |
| Numbers in the dashboard are too high | Cancelled bookings are counted (see section 2). |

Logs: `docker compose logs -f app` (Docker) or the terminal running Node. For the database structure, backups and
queries see [DATABASE.md](DATABASE.md).

## 9. Data protection and event shutdown (setup page)

The **Data protection and event shutdown** card (top of the panel) shows the retention deadline (last day of the event plus the
retention period, 30 days by default), how much personal data is stored, and the shutdown tool. A banner at the very top of the
panel turns amber 7 days before the deadline and red when it has passed. Full background: [GDPR.md](GDPR.md).

### 9.1 Requests from one person

Open the booking (Edit) and use:

- **Export data (JSON)**: downloads everything stored about the booking and related log entries. Send it to the booking's email address.
- **Erase data…**: type the callsign to confirm. You are asked whether to send the person a final email ("your data is being erased"). The email is sent first; if it cannot be sent (or email is not configured) the erasure still happens and you are told. The booking row and every log entry mentioning the callsign, booking reference or email are deleted. A neutral log line without personal data is added.
- A primary booker whose room or spot is still shared by active roommates cannot be erased alone: move or erase the roommates first.
- To remove someone from the public list only, untick **Publish consent** in Edit booking.

### 9.2 Event shutdown

After the event (and when no dispute or other matter is open), run **Event shutdown**:

1. Download what you still need, e.g. the CSV from the report tool. Delete that file later.
2. Tick whether to send a final notice email to everyone.
3. If the event has not ended, tick the extra box. Type `ERASE ALL DATA` and press the red button.

The tool deletes all bookings and log entries, revokes all API keys, switches webhooks off, closes registration, removes the deleted rows from the database files and shows a verification table (all rows should be green). Failed notice emails are listed once on screen.
Then delete backups, exported files, print-outs and mail copies yourself: the app cannot reach those.

If a dispute or other matter is open, enter a short reason in **Retention hold** (Event setup). Reminders pause and the shutdown is blocked until you clear it; erase the data as soon as the matter is closed.
