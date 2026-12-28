# Payments

## Who is responsible for what

The event organizer is the seller. The payment accounts, contracts, fees, refunds, disputes, accounting, taxes and testing are the organizer's responsibility. The software (and a hosting provider running it) only calls the services the organizer has connected and never receives or holds money. The organizer accepts this in the first step of the setup; the account and date are recorded.

## Setup

*Event setup* → *Prices and payment* → **Online payments**. The card walks through the steps.

| Way of paying | Needs | Booking marked paid |
|---|---|---|
| Bank transfer (IBAN, RF reference, SEPA QR in EUR) | A bank account | By the organizer |
| MobilePay, Swish, PayPal.me, Venmo, Revolut details | Your own number or user name | By the organizer |
| Stripe Checkout (cards, Apple/Google Pay, MobilePay, Swish, iDEAL, Bancontact, BLIK ...) | Your own Stripe account | Automatically |
| PayPal (and Venmo) | Your own PayPal business account and a REST app | Automatically |

Which methods Stripe Checkout shows depends on the organizer's country, the currency and the Stripe Dashboard settings. Venmo appears only for US organizers charging USD to payers in the US.

## Stripe

1. Create a restricted key with *Write* for **Checkout Sessions** and **Webhook Endpoints** (test mode first).
2. Paste it and press **Check and connect**. The webhook `<site>/pay/webhook/stripe` is created for you, with the events `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed` and `charge.refunded`.
3. Open the test payment page and pay with `4242 4242 4242 4242`.
4. Connect the live key and tick **Offer Stripe on the payment page**.

## PayPal

1. At developer.paypal.com create an app (Sandbox first) and copy the Client ID and Secret.
2. **Check and connect** creates the webhook `<site>/pay/webhook/paypal` (`PAYMENT.CAPTURE.COMPLETED`, `.REFUNDED`, `.DENIED`).
3. Make a test payment with a sandbox personal account.
4. Repeat with the Live app and offer it to guests.

The payment page loads PayPal's JavaScript SDK from `www.paypal.com`; no other page loads third-party scripts.

## How it works

- Every booking has a personal, signed payment link `/pay/<id>.<signature>`, sent in the confirmation email and shown after booking.
- The amount due is the booking total minus what has been received. A price change after paying leaves only the difference to pay.
- Guests are only offered an online service that has live keys and is switched on. Test keys are usable only through the organizer's test page.
- Refunds are made in the provider's dashboard. The webhook records them and sets the booking back to UNPAID when it is no longer covered.
- `booking.paid` webhooks of this system fire as usual, so accounting integrations keep working.

## Requirements

A public **https** address in `PUBLIC_URL` (webhooks and real payments). Keep `SESSION_SECRET` unchanged: the stored keys are encrypted with it. Payments are switched off in the public demo.

## Testing status

Automated tests (`tests/pay.js`) run against local stand-ins for Stripe and PayPal. Verify with the providers' test modes before taking real money.
