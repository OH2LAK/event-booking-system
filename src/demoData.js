'use strict';
// The fictional demo event and its fake bookings, used by `npm run seed-demo` and by the public demo mode (src/demo.js).
// Needs an empty database with the schema applied. All names are fictional, callsigns start with DEMO, emails use
// example.com, and no email is sent.
const fs = require('fs');
const path = require('path');
const eventConfig = require('./eventConfig');
const frontpage = require('./frontpage');
const schedule = require('./schedule');
const structure = require('./structure');
const currency = require('./currency');
const service = require('./service');
const addons = require('./addons');

const person = (n, call, country) => ({ callsign: call, name: n, email: call.toLowerCase() + '@example.com', country, phone: '' });

// Uploads one of the illustrations in demo-assets/ the same way an organizer's picture is stored
async function picture(name) {
  const r = await frontpage.storeImage(fs.readFileSync(path.join(__dirname, 'demo-assets', name + '.png')));
  if (r.error) throw new Error(`${name}: ${r.error}`);
  return r.id;
}

// Front page: highlight cards, gallery and partners. All companies are fictional.
// The example site map as the safety plan PDF (uploading is switched off in the public demo, so it is seeded)
async function safetyMap() {
  const r = await frontpage.storePdf(fs.readFileSync(path.join(__dirname, 'demo-assets', 'safety-map.pdf')));
  if (r.error) throw new Error('safety map: ' + r.error);
  return String(r.id);
}

async function seedFrontPage() {
  const check = r => { if (!r.success) throw new Error(r.error); };
  const highlights = [
    ['field-station', 'Field station and antenna demos', 'Portable HF and VHF stations on the lawn. Bring your own radio or try ours.', 'Fri-Sat'],
    ['talks', 'Talks and workshops', 'Propagation, remote stations, digital voice and data modes over HF and VHF.', 'Saturday'],
    ['flea-market', 'Flea market', 'Buy, sell and swap radios, parts and measurement gear. Book a table or do a trunk sale.', 'Saturday 9-15'],
    ['banquet', 'Saturday banquet', 'Three-course dinner and a relaxed evening with friends old and new.', 'Saturday 19:00'],
  ];
  const cards = [];
  for (const [img, title, body, when] of highlights) cards.push({ title, body, when, imageId: await picture(img) });
  check(await frontpage.saveItems('highlight', cards));
  const gallery = [];
  for (const [img, title] of [['sunset', 'Evening at the antenna field'], ['field-station', 'Field station camp'], ['flea-market', 'Flea market stalls'], ['talks', 'Lecture hall'], ['banquet', 'Banquet evening']]) {
    gallery.push({ title, imageId: await picture(img) });
  }
  check(await frontpage.saveItems('gallery', gallery));
  const partners = [
    ['gold', 'Example Antenna Works', 'logo-antenna', 'Antennas and masts for every band.'],
    ['silver', 'Sampletown Radio Shop', 'logo-shop', 'Your local radio dealer.'],
    ['standard', 'Mock Coax Co', 'logo-coax', ''],
    ['standard', 'Demo Solar Power', 'logo-solar', ''],
  ];
  for (const [tier, name, logo, blurb] of partners) {
    check(await frontpage.savePartner({ tier, name, blurb, url: 'https://example.com', imageId: await picture(logo), status: 'approved' }));
  }
}

// Programme: the banquet and the tour are sign-ups through extras, the rest is open to all. Call after the extras exist.
async function seedSchedule() {
  const [FRI, SAT, SUN] = ['2027-05-14', '2027-05-15', '2027-05-16'];
  const e = (day, starts, ends, title, location, more) => ({ day, starts, ends, title, location, enabled: true, ...more });
  const r = await schedule.save([
    e(FRI, '15:00', '18:00', 'Check-in and field station setup', 'Lawn'),
    e(FRI, '19:00', '20:00', 'Welcome and opening', 'Main hall', { speaker: 'Example Radio Club', seats: 120, featured: true }),
    e(SAT, '09:00', '15:00', 'Flea market', 'Sports hall', { body: 'Tables and trunk sales. Vendors can set up from 8:00.', featured: true }),
    e(SAT, '10:00', '11:00', 'HF propagation this solar cycle', 'Main hall', { speaker: 'A. Speaker', body: 'What to expect on the higher bands and how to plan for it.', seats: 120 }),
    e(SAT, '10:00', '12:00', 'Antenna demonstrations', 'Lawn', { body: 'Portable HF and VHF antennas, measured on the spot.', featured: true }),
    e(SAT, '13:00', '14:30', 'Remote stations over IP', 'Room B', { speaker: 'B. Presenter', seats: 40 }),
    e(SAT, '19:00', '23:00', 'Saturday banquet', 'Restaurant', { body: 'Three-course dinner and a relaxed evening.', addonId: 'banquet', featured: true }),
    e(SUN, '10:00', '12:00', 'Guided tour to the radio museum', 'Meet at the hotel lobby', { addonId: 'tour' }),
  ]);
  if (!r.success) throw new Error(r.error);
}

async function seed() {
  // The retention clock needs a date in the future, so a long-running demo never shows an overdue warning.
  const endDate = new Date(Date.now() + 200 * 86400000).toISOString().slice(0, 10);
  const smtp = process.env.SMTP_HOST;
  process.env.SMTP_HOST = '';
  try {
    const cfg = await eventConfig.save({
      EVENT_NAME: 'Example Radio Meeting 2027', EVENT_SHORT: 'ExampleMeet', ORGANIZER: 'Example Radio Club', ORGANIZER_SHORT: 'ERC',
      LOCATION: 'Example Hotel, Sampletown', LOCATION_SHORT: 'Sampletown', DATES_TEXT: '13-16 May 2027',
      CHECKIN_TIME: 'Check-in from 15:00 on Thursday or Friday', CHECKOUT_TIME: 'Check-out by 12:00 on Sunday',
      REPLY_TO_EMAIL: 'organizer@example.com', EMAIL_SENDER_NAME: 'Example Radio Club', ACCENT_COLOR: '#0f766e',
      HOME_URL: 'https://example.com', HOME_LABEL: 'example.com',
      TALKIN_SHOW: 'yes', TALKIN_TEXT: '145.600 MHz\n-600 kHz, CTCSS 123.0\nExample Radio Club talk-in repeater', STAFF_FREQ: '433.450 MHz simplex',
      CONTACT_PHONE: '+358 00 000 0000', CONTACT_URL: 'https://example.com', UPNEXT_SHOW: 'auto', EVENT_TIMEZONE: 'Europe/Helsinki', SAFETY_FILE: await safetyMap(), CONTACT_INFO: 'Info desk in the hotel lobby, Friday to Sunday 09:00-18:00.',
      SAFETY_TEXT: 'Emergency number: 112\nAssembly points: A1 main car park, A2 beside the antenna field\nFirst aid: at the info desk',
      TAGLINE: 'A long weekend of radio, antennas and good company',
      WELCOME_TEXT: 'Welcome to the Example Radio Meeting! Three days of talks, demonstrations and a flea market for radio amateurs and friends.\n\nThis is a fictional event: try booking a room, a flea market table or an advertising slot.',
      // a hybrid event: accommodation, day visitors and vendor spaces at the same time
      EVENT_PROFILE: 'custom', MOD_ROOMS: 'yes', MOD_CAMPING: 'yes', MOD_DAYVISITOR: 'yes', MOD_VENDORS: 'yes',
      CONTROLLER_NAME: 'Example Radio Club', PRIVACY_CONTACT_EMAIL: 'privacy@example.com', EVENT_END_DATE: endDate, RETENTION_DAYS: '30',
      LANGUAGES: 'en,fi,sv,no,da,is,et,lv,lt,pl,de,es,pt,it,fr,nl,el,uk,cs,hu', DEFAULT_LANGUAGE: 'en', CURRENCY: 'EUR', CURRENCIES: 'USD,SEK,NOK,DKK,GBP',
    });
    if (!cfg.success) throw new Error(cfg.error);
    await currency.load();
    await structure.load();
    const st = await structure.save({
      days: [{ label: 'Friday 14 May', short: 'Fri 14.5.' }, { label: 'Saturday 15 May', short: 'Sat 15.5.' }],
      coreNights: 2,
      extraNights: [{ label: 'Thursday night (13 May)', includes: 'Includes Friday breakfast' }],
      package: { enabled: true, sub: 'Dinner Fri, lunch + dinner Sat', includes: 'Friday: dinner\nSaturday: lunch + dinner' },
    });
    if (!st.success) throw new Error(st.error);
    const ad = await addons.save([
      { id: 'banquet', name: 'Saturday banquet dinner', description: 'Three-course dinner with the other guests', price: 45, max_qty: 2, capacity: 60, closes: '', enabled: true },
      { id: 'tour', name: 'Sunday guided tour', description: 'Visit to the local radio museum, 2 hours', price: 15, max_qty: 4, capacity: 30, closes: '', enabled: true },
      { id: 'table', kind: 'vendor', space_type: 'table', name: 'Flea market table', description: 'Table 1.8 m in the sports hall', price: 20, max_qty: 4, capacity: 30, day_key: 'd2', starts: '09:00', ends: '15:00', size: '1.8 x 0.8 m', power: '230 V', location: 'Sports hall', pricing: 'item', unit: 'table', prompt: 'What will you sell?', prompt_required: true, enabled: true },
      { id: 'company', kind: 'vendor', space_type: 'booth', name: 'Company sales table', description: 'Stand for a company or shop in the sports hall', price: 80, max_qty: 4, capacity: 10, day_key: 'd2', starts: '09:00', ends: '15:00', size: '1.8 x 0.8 m', power: '230 V', location: 'Sports hall', pricing: 'item', unit: 'table', prompt: 'What will you show or sell?', prompt_required: true, enabled: true },
      { id: 'trunk', kind: 'vendor', space_type: 'trunk', name: 'Trunk sale', description: 'Sell from your car in the parking area', price: 10, max_qty: 1, capacity: 20, day_key: 'd2', starts: '09:00', ends: '13:00', location: 'Parking area', pricing: 'item', enabled: true },
      { id: 'advert', kind: 'vendor', space_type: 'advert', name: 'Advertising slot', description: 'Your logo and link on the event front page', price: 100, max_qty: 1, capacity: 10, pricing: 'item', enabled: true },
    ]);
    if (!ad.success) throw new Error(ad.error);
    // fixed example rates (manual, so the demo never needs a network connection)
    const cr = await currency.saveRates([{ code: 'USD', rate: 1.10 }, { code: 'SEK', rate: 11.1 }, { code: 'NOK', rate: 10.6 }, { code: 'DKK', rate: 7.46 }, { code: 'GBP', rate: 0.83 }]);
    if (cr && cr.success === false) throw new Error(cr.error);
    const [FRI, SAT] = ['d1', 'd2'];

    const book = async (p, extra) => {
      const r = await service.submitBooking({ privacyAck: true, publishConsent: true, ...p, ...extra });
      if (!r.success) throw new Error(`${p.callsign}: ${r.error}`);
      return r;
    };
    const d1 = await book(person('Alice Example', 'DEMO01', 'FI'), { type: 'room', roomId: '2S', fullBoard: true, addons: [{ id: 'banquet', qty: 2 }] });
    await book(person('Bob Sample', 'DEMO02', 'SE'), { type: 'room', joinExisting: true, roomRef: d1.bookingRef, fullBoard: true });
    const d2 = await book(person('Carol Test', 'DEMO03', 'NO'), { type: 'room', roomId: '3S', extraNights: ['x1'] });
    await book(person('Dan Demo', 'DEMO04', 'DK'), { type: 'room', joinExisting: true, roomRef: d2.bookingRef });
    await book(person('Eve Mock', 'DEMO05', 'FI'), { type: 'room', roomId: '1S-W', fullBoard: true });
    await book(person('Frank Fake', 'DEMO06', 'EE'), { type: 'room', roomId: '4S' });
    await book(person('Grace Placeholder', 'DEMO07', 'FI'), { type: 'camper' });
    await book(person('Heidi Sample', 'DEMO08', 'SE'), { type: 'tent', addons: [{ id: 'tour', qty: 1 }] });
    await book(person('Ivan Example', 'DEMO09', 'LV'), { type: 'dayvisitor', visitorDays: [FRI] });
    await book(person('Judy Demo', 'DEMO10', 'FI'), { type: 'dayvisitor', visitorDays: [FRI, SAT], fullBoard: true });
    const k = await book(person('Karl Mock', 'DEMO11', 'DE'), { type: 'room', roomId: '2S' });
    await book(person('Liam Sample', 'DEMO12', 'FI'), { type: 'vendor', addons: [{ id: 'table', qty: 2, note: 'Used transceivers and antenna parts' }], tickets: ['Mia Helper'] });
    await seedFrontPage();
    await seedSchedule();
    await service.updateBooking(d1.bookingRef, { RoomNumber: '101', Status: 'CHECKED_IN' }, false);
    await service.updateBooking(d2.bookingRef, { RoomNumber: '102' }, false);
    await service.updateBooking(k.bookingRef, { Status: 'CANCELLED' }, false);
  } finally {
    if (smtp === undefined) delete process.env.SMTP_HOST; else process.env.SMTP_HOST = smtp;
  }
}

module.exports = { seed };
