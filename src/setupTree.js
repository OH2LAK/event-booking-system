'use strict';
// The structure of the "Event setup" page: a tree of sections shown in a sidebar, one section at a time.
// Each leaf lists what it contains:
//   { group: 'Name' }  the event fields of that group (rendered by public/admin-event.js, see eventConfig.js FIELDS)
//   { host: 'id' }     a card rendered by another public/admin-*.js script into <div id="id">
//   { block: 'id' }    a block of controls built into the page (see BLOCKS in pages.js)
// module: the event module (ROOMS, CAMPING, DAYVISITOR, VENDORS) a section is about; the tree marks it "off" when the module is off.
const TREE = [
  { id: 'event', title: 'Event', icon: '🎪', children: [
    { id: 'basics', title: 'What and where', lead: 'Country and currency first: they decide the currency of every price below. Then the name, venue and the kind of event.',
      items: [{ group: 'Country and currency' }, { group: 'Event' }, { group: 'Event profile and modules' }] },
    { id: 'when', title: 'When', lead: 'Dates, check-in and the days and nights of the event.',
      items: [{ group: 'Dates and times' }, { host: 'event-structure' }] },
    { id: 'programme', title: 'Programme', lead: 'What happens, when and where. Guests see it at /program.', items: [{ group: 'Programme on the front page' }, { host: 'schedule-card' }] },
    { id: 'money', title: 'Prices and payment', lead: 'Meal package, meeting fees, how guests pay and the rates for the extra currencies. Room, camping and extras prices are in their own sections.',
      items: [{ block: 'fees' }, { group: 'Payments' }, { host: 'payments-card' }, { host: 'currencies' }, { block: 'recalc' }] },
    { id: 'languages', title: 'Languages', lead: 'Which languages guests can use, and your own translations of the event texts.',
      items: [{ group: 'Languages' }, { host: 'translations' }] },
  ] },
  { id: 'frontpage', title: 'Front page', icon: '🏠', children: [
    { id: 'hero', title: 'Welcome and main picture', lead: 'The first page visitors see at the address of your event: the name, a welcome line and text, and a big picture. Booking is one button away.',
      items: [{ block: 'fp-link' }, { group: 'Front page' }] },
    { id: 'onsite', title: 'Talk-in, contacts and safety', lead: 'On the front page: the talk-in frequency, how to reach the organizers and the safety plan.',
      items: [{ group: 'Radio talk-in' }, { group: 'Organizer contacts' }, { group: 'Safety plan' }] },
    { id: 'highlights', title: 'Highlights', lead: 'What is going on: attractions, shows, talks, the flea market.', items: [{ host: 'fp-highlights' }] },
    { id: 'gallery', title: 'Gallery', lead: 'Pictures from earlier years or of the venue.', items: [{ host: 'fp-gallery' }] },
    { id: 'partners', title: 'Partners and ads', lead: 'Sponsors, partners and the advertisements vendors have booked.', items: [{ host: 'fp-partners' }] },
  ] },
  { id: 'accommodation', title: 'Accommodation', icon: '🏨', children: [
    { id: 'rooms', title: 'Room types', module: 'ROOMS', lead: 'The kinds of rooms guests can book.', items: [{ host: 'room-catalog' }] },
    { id: 'room-prices', title: 'Room prices and inventory', module: 'ROOMS', lead: 'What each room type costs and how many rooms there are, plus single beds.',
      items: [{ block: 'room-prices' }, { block: 'single-bed' }, { block: 'room-counts' }] },
    { id: 'camping', title: 'Camping', module: 'CAMPING', lead: 'Camper van and tent spots: prices and how many there are.', items: [{ block: 'camping' }] },
  ] },
  { id: 'extras', title: 'Extras and vendors', icon: '🛍️', children: [
    { id: 'addons', title: 'Extras', lead: 'Optional items guests can add to a booking: dinners, T-shirts, entry tickets and so on.', items: [{ host: 'addons-card' }] },
    { id: 'vendors', title: 'Vendor spaces', module: 'VENDORS', lead: 'Tables, trunk sales, booths and other sales spaces.', items: [{ host: 'vendors-card' }] },
  ] },
  { id: 'communication', title: 'Communication and privacy', icon: '✉️', children: [
    { id: 'contact', title: 'Contact and email', items: [{ group: 'Contact and email' }] },
    { id: 'privacy', title: 'Privacy and data retention', lead: 'Who is responsible for the data, how long it is kept, and shutting the event down.',
      items: [{ group: 'Privacy and data retention' }, { host: 'event-privacy' }] },
    { id: 'branding', title: 'Branding', items: [{ group: 'Branding' }] },
  ] },
  { id: 'people', title: 'People and integrations', icon: '👥', children: [
    { id: 'users', title: 'Administrators', lead: 'Who can sign in to the booking admin and to this setup.', items: [{ host: 'users-card' }] },
    { id: 'api', title: 'API and webhooks', lead: 'Let other systems read counts and bookings, and receive events.', items: [{ group: 'Integrations' }, { host: 'api-card' }] },
  ] },
];

const leaves = () => TREE.reduce((a, s) => a.concat(s.children), []);

module.exports = { TREE, leaves };
