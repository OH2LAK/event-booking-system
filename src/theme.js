'use strict';
// Shared look of the guest pages, matching the front page (src/frontpagePage.js).
// It is added after a page's own <style> block and only overrides the appearance, never what is shown or hidden.
const { CONFIG } = require('./config');

// The organizer's accent colour. The historical default (amber) maps to the coral of the front page.
function accent() {
  const c = String(CONFIG.ACCENT_COLOR || '');
  return /^#[0-9a-fA-F]{6}$/.test(c) && c.toLowerCase() !== '#b45309' ? c : '#ff6b5b';
}

const base = () => `
  :root{--accent:${accent()};--accent2:#0a7f86;--text:#10303a;--muted:#4b6a73;--bg:#f2fbf9;--border:#d3ece8;
    --sans:ui-rounded,"SF Pro Rounded","Nunito","Quicksand",system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;--mono:var(--sans)}
  body{line-height:1.55}
  a:focus-visible,button:focus-visible{outline:4px solid #ffc43d;outline-offset:3px}
`;

const header = () => `
  .header{position:relative;overflow:hidden;color:#fff;border:none;border-radius:28px;padding:2rem 1.25rem 1.75rem;margin-bottom:1.5rem;
    background:linear-gradient(135deg,#0fb5ae 0%,#3aa7ff 55%,#7c5cff 100%);--muted:rgba(255,255,255,.95);--border:rgba(255,255,255,.55)}
  .header::before{content:"";position:absolute;width:220px;height:220px;border-radius:50%;background:#ffc43d;top:-110px;right:-60px}
  .header>*{position:relative}
  .header-badge{display:inline-block;color:#fff;background:rgba(255,255,255,.22);border-radius:999px;padding:.25rem 1rem;font-weight:800;letter-spacing:.06em}
  .header .logos:has(img){background:#fff;border-radius:18px;padding:.6rem 1.2rem;width:fit-content;max-width:100%;margin-left:auto;margin-right:auto}
  .header h1.event-name{font-size:clamp(1.7rem,6vw,2.8rem);line-height:1.1;font-weight:900;margin:.8rem 0 .5rem;overflow-wrap:anywhere;text-shadow:0 3px 14px rgba(0,0,0,.18)}
  .header .sub{color:#fff;font-weight:700;font-size:1.15rem;text-shadow:0 2px 10px rgba(0,0,0,.18)}
  .date-pill{color:#fff;border:none;background:rgba(255,255,255,.24);border-radius:999px}
`;

const booking = () => `${base()}${header()}
  .avail-bar,.card,.choice-card{border-radius:20px;box-shadow:0 8px 24px rgba(16,48,58,.09)}
  .avail-bar{border:none;border-top:7px solid #0fb5ae}
  .avail-bar h3{font-weight:800}
  .avail-item{border-radius:999px;font-weight:600}
  .card{border:none}
  .card h2,#gdpr-section .section-title{font-size:1.3rem;font-weight:900;line-height:1.2}
  .card h2{border-bottom:none}
  .card h2::after{content:"";display:block;width:56px;height:6px;border-radius:9px;margin-top:.45rem;background:linear-gradient(90deg,#0fb5ae,#ffc43d,var(--accent))}
  #gdpr-section.visible{background:#fff;border-radius:20px;box-shadow:0 8px 24px rgba(16,48,58,.09);padding:1.5rem;margin-bottom:1.5rem}
  #gdpr-section .section-title{margin-bottom:.75rem}

  .choice-card{border:3px solid transparent;border-top:7px solid #0fb5ae;transition:transform .12s,box-shadow .15s,border-color .15s}
  #card-join{border-top-color:var(--accent)} #card-dayvisitor{border-top-color:#ffc43d} #card-vendor{border-top-color:#7c5cff} #card-who{border-top-color:#3aa7ff}
  .choice-card:hover{transform:translateY(-3px);border-left-color:var(--border);border-right-color:var(--border);border-bottom-color:var(--border)}
  .choice-card.selected{border-color:var(--accent);box-shadow:0 8px 24px rgba(16,48,58,.16)}
  .choice-title{font-weight:900}
  #card-who{grid-column:1/-1}

  .field input,.field select,.field textarea,#join-ref-input,#tickets-text{border:2px solid var(--border);border-radius:12px;background:#fff}
  #free-text{border-color:var(--border)!important;border-radius:12px!important}
  .field input:focus,.field select:focus,.field textarea:focus{border-color:#0fb5ae;box-shadow:0 0 0 3px rgba(15,181,174,.28)}
  .radio-option,.check-option{border:2px solid var(--border);border-radius:14px;background:#fff}
  .radio-option input,.check-option input{accent-color:var(--accent)}
  .radio-option:hover,.check-option:hover{border-color:#0fb5ae;background:#f2fbf9}
  .radio-option.selected,.check-option.selected{border-color:var(--accent);background:#f2fbf9}
  .warn-box,.info-box,.msg{border-radius:12px}
  .price-box{background:#fff;border:3px solid var(--accent);border-radius:20px}

  .submit-btn{border-radius:999px;font-weight:900;font-size:1.15rem;box-shadow:0 6px 0 rgba(0,0,0,.16);transition:transform .12s,filter .15s}
  .submit-btn:hover{background:var(--accent);filter:brightness(.93);transform:translateY(-2px)}
  .submit-btn:disabled{transform:none}
  .back-btn{border:2px solid var(--border);border-radius:999px;background:#fff;font-weight:800}
  #join-ref-entry button,#success-screen>button{border-radius:999px!important;font-weight:800!important}
  .success-screen{background:#fff;border-radius:24px;box-shadow:0 8px 24px rgba(16,48,58,.09)}
  .success-ref{background:#f2fbf9;border-width:3px;border-radius:16px;font-weight:900}
  #announcement-banner{background:#ffc43d!important;color:#3b2d00!important;border:none!important;border-radius:16px!important;font-weight:700}
  #loading{background:rgba(242,251,249,.9)}

  @media(max-width:600px){
    .header{border-radius:20px;padding:1.25rem .75rem}
    .choice-card{border-top-width:3px;border-left:7px solid #0fb5ae;display:grid;grid-template-columns:auto 1fr;column-gap:.85rem;align-content:center}
    .choice-icon{grid-row:1/span 2;align-self:center}
    #card-join{border-left-color:var(--accent)} #card-dayvisitor{border-left-color:#ffc43d} #card-vendor{border-left-color:#7c5cff} #card-who{border-left-color:#3aa7ff}
    #gdpr-section.visible{padding:.9rem .85rem}
  }
  @media (prefers-reduced-motion:reduce){*{transition:none!important}}
`;

// "Who's coming?"
const publicList = () => `${base()}${header()}
  .count-bar,.guest-card{border:none;border-radius:20px;box-shadow:0 8px 24px rgba(16,48,58,.09)}
  .count-bar{border-top:7px solid #0fb5ae}
  .count-num{font-weight:900}
  .guest-card{border-top:5px solid #0fb5ae;transition:transform .12s}
  .guest-card:nth-child(5n+2){border-color:var(--accent)} .guest-card:nth-child(5n+3){border-color:#ffc43d}
  .guest-card:nth-child(5n+4){border-color:#7c5cff} .guest-card:nth-child(5n){border-color:#3aa7ff}
  .guest-card:hover{transform:translateY(-3px)}
  .guest-callsign{font-weight:900}
  .guest-type{font-weight:700}
  .refresh-btn{border:2px solid var(--border);border-radius:999px;font-weight:800}
  @media(max-width:600px){.header{border-radius:20px;padding:1.25rem .75rem;margin-bottom:1rem}.guest-card{border-radius:14px}}
  @media (prefers-reduced-motion:reduce){*{transition:none!important}}
`;

// Registration closed
const closed = () => `${base()}
  body{flex-direction:column}
  .box{margin:auto 0}
  @media(max-width:520px){.box{padding-left:1rem;padding-right:1rem}.box .lang-switch{white-space:normal!important}}
  #demo-banner{align-self:stretch;margin:-2rem -2rem 0}
  .box{border:none;border-top:10px solid #0fb5ae;border-radius:28px;box-shadow:0 12px 34px rgba(16,48,58,.12)}
  .badge{display:inline-block;background:#f2fbf9;border-radius:999px;padding:.3rem 1rem;font-weight:800;color:var(--accent2)}
  h1{font-size:1.9rem;font-weight:900;line-height:1.15;margin-bottom:.9rem;overflow-wrap:anywhere}
  .contact{border:none;border-radius:999px;font-weight:800}
`;

// Privacy notice and "not set up yet": plain text pages
const plain = () => `${base()}
  body{font-family:var(--sans);background:var(--bg);color:var(--text)}
  .card,.box{background:#fff;border:none;border-top:10px solid #0fb5ae;border-radius:24px;box-shadow:0 8px 24px rgba(16,48,58,.09)}
  h1{font-weight:900;font-size:1.7rem;line-height:1.2}
  h2{color:var(--text);font-weight:900;font-size:1.15rem}
  h2::after{content:"";display:block;width:44px;height:5px;border-radius:9px;margin-top:.3rem;background:linear-gradient(90deg,#0fb5ae,#ffc43d,var(--accent))}
  a{color:var(--accent2)}
  .back{font-weight:800;text-decoration:none}
`;

// Programme: a day-by-day list
const programme = () => `${base()}
  *{box-sizing:border-box}
  body{margin:0;background:var(--bg);color:var(--text);font:17px/1.5 var(--sans)}
  .wrap{max-width:760px;margin:0 auto;padding:1rem 1rem 3rem}
  .header{text-align:center;padding:1.8rem 1rem;margin:.6rem 0 1rem}
${header()}
  .back,.ics a{color:var(--accent2);font-weight:800;text-decoration:none}
  .ics{text-align:center}.ics a{display:inline-block;margin:.2rem .5rem}.ics.feed{font-size:.85rem;opacity:.8}.ics code{overflow-wrap:anywhere;user-select:all}
  h2{font-weight:900;font-size:1.35rem;margin:1.8rem 0 .8rem;text-transform:capitalize}
  h2::after{content:"";display:block;width:56px;height:6px;border-radius:9px;margin-top:.3rem;background:linear-gradient(90deg,#0fb5ae,#ffc43d,var(--accent))}
  ol{list-style:none;margin:0;padding:0}
  .item{display:grid;grid-template-columns:4.6rem 1fr;gap:.9rem;background:#fff;border-radius:18px;border-left:7px solid #0fb5ae;box-shadow:0 8px 24px rgba(16,48,58,.09);padding:.9rem 1.1rem;margin-bottom:.8rem}
  .item:nth-child(4n+2){border-color:var(--accent)} .item:nth-child(4n+3){border-color:#ffc43d} .item:nth-child(4n){border-color:#7c5cff}
  .time{font-weight:900;font-size:1.15rem} .time small{display:block;font-size:.85rem;font-weight:700;color:var(--muted)}
  .what{min-width:0;overflow-wrap:anywhere} h3{margin:0 0 .2rem;font-size:1.15rem;line-height:1.3}
  .where,.who{color:var(--muted);font-weight:700;font-size:.92rem} .what p{margin:.4rem 0 0}
  .places{margin-top:.5rem;display:flex;gap:.6rem;flex-wrap:wrap;align-items:center}
  .pill{background:#fff3c4;color:#3b2d00;border-radius:999px;padding:.1rem .75rem;font-weight:800;font-size:.85rem} .pill.full{background:#ffe0dc;color:#8a1c10}
  .book{background:var(--accent);color:#fff;border-radius:999px;padding:.3rem 1rem;font-weight:900;font-size:.9rem;text-decoration:none}
  .empty{text-align:center;color:var(--muted)}
`;

// Programme sign-up: ask for a link, choose and confirm
const signup = () => `${programme()}
  .card{background:#fff;border-radius:20px;border-top:7px solid #0fb5ae;box-shadow:0 8px 24px rgba(16,48,58,.09);padding:1.1rem 1.3rem;margin-bottom:1rem}
  .card h2{margin:.1rem 0 .5rem;text-transform:none;font-size:1.2rem} .card h2::after{display:none}
  .reminder{background:#fff3c4;color:#3b2d00;border-radius:14px;padding:.6rem .9rem;font-weight:700}
  label{display:block;font-weight:800;margin:.6rem 0 .25rem}
  input,select{font:inherit;border:2px solid var(--border);border-radius:12px;padding:.55rem .7rem;background:#fff;color:var(--text)}
  input{width:100%} select{margin-left:auto;min-width:5rem}
  button,.btn{display:inline-block;margin-top:.9rem;padding:.7rem 1.6rem;border:0;border-radius:999px;background:var(--accent);color:#fff;font:inherit;font-weight:900;text-decoration:none;cursor:pointer}
  button:disabled{opacity:.6}
  .row{display:flex;gap:.8rem;align-items:center;flex-wrap:wrap;margin-top:.6rem}
  .who{font-weight:800;color:var(--muted);text-align:center} .total{font-weight:900;font-size:1.15rem} #msg{font-weight:800}
`;

module.exports = { booking, publicList, closed, plain, programme, signup };
