'use strict';
// Payment methods without any integration: the guest pays from their own app or bank, the organizer marks the booking paid.
const qrcode = require('qrcode-generator');

const FIELDS = [
  { key: 'iban', label: 'Bank transfer: IBAN', max: 42, test: v => validIban(v), hint: 'Guests get a reference number and, in EUR, a QR code their bank app can read (SEPA).' },
  { key: 'holder', label: 'Bank transfer: account holder name', max: 70 },
  { key: 'bic', label: 'Bank transfer: BIC (optional)', max: 11, test: v => /^[A-Z0-9]{8}([A-Z0-9]{3})?$/.test(v) },
  { key: 'mobilepay', label: 'MobilePay number or box', max: 20, test: v => /^[0-9A-Z ]{3,20}$/i.test(v) },
  { key: 'swish', label: 'Swish number', max: 20, test: v => /^[0-9 +-]{6,20}$/.test(v) },
  { key: 'paypalme', label: 'PayPal.me name', max: 40, test: v => /^[A-Za-z0-9._-]{1,40}$/.test(v), url: v => 'https://paypal.me/' + v },
  { key: 'venmo', label: 'Venmo user name (without @)', max: 40, test: v => /^[A-Za-z0-9_-]{2,40}$/.test(v), url: v => 'https://venmo.com/u/' + v },
  { key: 'revolut', label: 'Revolut user name (without @)', max: 40, test: v => /^[A-Za-z0-9._-]{2,40}$/.test(v), url: v => 'https://revolut.me/' + v },
];

function mod97(s) {
  let r = 0;
  for (const ch of s) { const v = /\d/.test(ch) ? ch : String(ch.charCodeAt(0) - 55); for (const d of v) r = (r * 10 + Number(d)) % 97; }
  return r;
}
function validIban(v) {
  const s = String(v).replace(/\s+/g, '').toUpperCase();
  return /^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(s) && mod97(s.slice(4) + s.slice(0, 4)) === 1;
}
// ISO 11649 creditor reference (RF..) from the booking number
function rfReference(n) {
  const body = String(n).padStart(4, '0');
  const check = String(98 - mod97(body + 'RF00')).padStart(2, '0');
  return 'RF' + check + body;
}
// EPC069-12 "SEPA credit transfer" QR code, only meaningful for euros
function epcQr({ holder, iban, bic, amount, reference }) {
  const payload = ['BCD', '002', '1', 'SCT', bic || '', holder.slice(0, 70), iban.replace(/\s+/g, '').toUpperCase(), 'EUR' + amount.toFixed(2), '', reference, '', ''].join('\n');
  const q = qrcode(0, 'M');
  qrcode.stringToBytes = qrcode.stringToBytesFuncs['UTF-8'];
  q.addData(payload, 'Byte');
  q.make();
  return q.createSvgTag({ cellSize: 4, margin: 16, scalable: true });
}

module.exports = { FIELDS, validIban, rfReference, epcQr };
