import React from 'react';

export default function EvidenceDossierPage() {
  const htmlContent = `<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>MAA AI OS — Investor & Strategic Partnership Evidence Dossier</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@400;600&family=Inter:wght@300;400;600&display=swap">
<style>
:root{--gold:#e9b44c;--gold2:#f6dc9a;--blue:#3aa7ff;--bg:#0b0d10;--card:rgba(255,255,255,.04);--line:rgba(246,220,154,.18);--tx:#e9e6df;--mut:#9a9a9f;box-sizing:border-box;padding-top:env(safe-area-inset-top,0px);padding-bottom:env(safe-area-inset-bottom,0px);color-scheme:dark}
*{box-sizing:border-box}html{scroll-behavior:smooth;scroll-padding-top:70px}
body{margin:0;background:var(--bg);color:var(--tx);font:300 16px/1.7 Inter,system-ui,sans-serif;overflow-x:hidden}
#bg{position:fixed;inset:0;z-index:-1}
.serif{font-family:'Cormorant Garamond',Georgia,serif}
nav{position:fixed;top:0;left:0;right:0;z-index:20;display:flex;gap:6px;justify-content:center;align-items:center;flex-wrap:wrap;padding:calc(10px + env(safe-area-inset-top,0px)) 12px 10px;background:rgba(11,13,16,.7);backdrop-filter:blur(14px);border-bottom:1px solid var(--line)}
nav a{color:var(--mut);text-decoration:none;font-size:12px;letter-spacing:.14em;text-transform:uppercase;padding:4px 10px;border-radius:20px;transition:.3s}
nav a:hover{color:var(--gold2);background:rgba(233,180,76,.1)}
nav a.ext-link{color:var(--gold);border:1px solid var(--gold);padding:4px 12px}
nav a.ext-link:hover{background:var(--gold);color:#111}
section{max-width:1100px;margin:0 auto;padding:90px 22px}
h1,h2,h3{font-family:'Cormorant Garamond',Georgia,serif;font-weight:400;margin:0}
h2{font-size:clamp(32px,5vw,54px);background:linear-gradient(90deg,var(--gold2),var(--gold),var(--blue));-webkit-background-clip:text;background-clip:text;color:transparent;margin-bottom:10px}
.eyebrow{letter-spacing:.35em;text-transform:uppercase;font-size:11px;color:var(--gold)}
#hero{min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding-top:110px}
.root{position:relative;display:flex;flex-direction:column;align-items:center;padding:56px 0}
.root::before{content:'';position:absolute;left:50%;top:50%;width:300px;height:300px;transform:translate(-50%,-52%);border-radius:50%;z-index:-1;background:radial-gradient(circle,rgba(255,138,31,.24) 0%,rgba(47,140,255,.14) 45%,transparent 72%);animation:corona 5s ease-in-out infinite}
@keyframes corona{0%,100%{transform:translate(-50%,-52%) scale(1);opacity:.85}50%{transform:translate(-50%,-52%) scale(1.16);opacity:1}}
.root img{width:170px;height:170px;border-radius:50%;object-fit:cover;background:#0d0f12;box-shadow:0 0 0 4px rgba(246,220,154,.5),0 0 55px 16px rgba(233,180,76,.5),0 0 110px 36px rgba(47,140,255,.4);border:3px solid rgba(255,222,170,.7);animation:pulse 2.6s ease-in-out infinite}
@keyframes pulse{0%,100%{filter:brightness(1) saturate(1)}50%{filter:brightness(1.28) saturate(1.2)}}
#procRing{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);animation:rs 34s linear infinite;pointer-events:none}
@keyframes rs{to{transform:translate(-50%,-50%) rotate(360deg)}}
#procRing text{font-family:'Trebuchet MS',sans-serif;font-size:11px;font-weight:700;letter-spacing:1.5px;fill:var(--gold2)}
#hero h1{font-size:clamp(38px,7vw,84px);line-height:1.05;margin-top:14px;background:linear-gradient(100deg,#fff,var(--gold2) 40%,var(--gold) 60%,#fff);background-size:200%;-webkit-background-clip:text;background-clip:text;color:transparent;animation:sh 7s linear infinite}
@keyframes sh{to{background-position:-200% 0}}
#hero p{max-width:640px;color:var(--mut)}
.scroll{margin-top:30px;width:22px;height:36px;border:1px solid var(--gold);border-radius:12px;position:relative}
.scroll::after{content:'';position:absolute;left:9px;top:6px;width:2px;height:7px;background:var(--gold);animation:dn 1.6s infinite}
@keyframes dn{to{transform:translateY(14px);opacity:0}}
.rv{opacity:0;transform:translateY(34px);transition:1s cubic-bezier(.2,.7,.2,1)}.rv.in{opacity:1;transform:none}
.lead{max-width:860px;color:#cfcbc2}
.stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:14px;margin:34px 0}
.stat{padding:22px 14px;border:1px solid var(--line);background:var(--card);border-radius:16px;text-align:center;transition:.4s;position:relative;overflow:hidden}
.stat:hover{transform:translateY(-6px);border-color:var(--gold);box-shadow:0 14px 40px rgba(233,180,76,.15)}
.stat b{display:block;font:600 40px 'Cormorant Garamond',serif;color:var(--gold2)}
.stat span{font-size:11px;letter-spacing:.14em;text-transform:uppercase;color:var(--mut)}
.ledger{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:16px}
.pane{padding:24px;border-radius:18px;border:1px solid var(--line);background:var(--card)}
.pane h3{font-size:26px;margin-bottom:8px}.pane ul{margin:0;padding-left:18px;color:#cfcbc2;font-size:14px}.pane li{margin:6px 0}
.yes h3{color:#8fe3b0}.no h3{color:#ff9d8a}
.hl{display:grid;gap:12px;margin-top:26px}
.hl div{padding:18px 20px 18px 54px;position:relative;border-left:2px solid var(--gold);background:linear-gradient(90deg,rgba(233,180,76,.08),transparent);border-radius:0 12px 12px 0;font-size:15px}
.hl div::before{content:attr(data-n);position:absolute;left:16px;top:12px;font:600 26px 'Cormorant Garamond',serif;color:var(--gold)}
.hl a,.foot a{color:var(--blue)}
.filters{display:flex;gap:8px;flex-wrap:wrap;margin:22px 0}
.chip{cursor:pointer;border:1px solid var(--line);background:none;color:var(--tx);padding:8px 18px;border-radius:30px;font:inherit;font-size:13px;letter-spacing:.1em;transition:.3s}
.chip.on,.chip:hover{background:linear-gradient(90deg,var(--gold),var(--gold2));color:#111;border-color:transparent}
.map{display:grid;gap:10px}
.row{display:grid;grid-template-columns:70px 1fr 1.4fr;gap:16px;padding:16px 20px;border:1px solid var(--line);border-radius:14px;background:var(--card);font-size:14px;transition:.4s}
.row:hover{border-color:var(--gold);transform:translateX(6px)}
.row .t{font:600 20px 'Cormorant Garamond',serif;color:var(--gold)}.row small{color:var(--mut);font-size:13px}
@media(max-width:700px){.row{grid-template-columns:1fr}}
.tier{margin-top:70px}
.tier>h3{font-size:clamp(26px,4vw,40px);color:var(--gold2);border-bottom:1px solid var(--line);padding-bottom:10px;margin-bottom:26px}
.ev{padding:28px;border:1px solid var(--line);border-radius:22px;background:var(--card);margin-bottom:28px;position:relative;overflow:hidden}
.ev::before{content:'';position:absolute;inset:0;background:radial-gradient(500px circle at var(--mx,50%) var(--my,0%),rgba(58,167,255,.1),transparent 60%);opacity:0;transition:.4s;pointer-events:none}
.ev:hover::before{opacity:1}
.ev h4{font:400 28px 'Cormorant Garamond',serif;margin:0 0 10px;color:#fff}
.ev p{margin:8px 0;color:#cfcbc2;font-size:15px}
.note{border-left:2px solid var(--blue);padding:8px 14px;background:rgba(58,167,255,.07);border-radius:0 10px 10px 0;font-size:14px!important}
.gal{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:14px;margin-top:18px}
figure{margin:0;cursor:zoom-in;border-radius:14px;overflow:hidden;border:1px solid var(--line);background:#111;transition:.4s}
figure:hover{transform:translateY(-6px) scale(1.02);border-color:var(--gold);box-shadow:0 18px 44px rgba(0,0,0,.6)}
figure img{width:100%;height:160px;object-fit:cover;object-position:top;display:block}
figcaption{padding:10px 12px;font-size:12px;color:var(--mut);line-height:1.4}
.lb{position:fixed;inset:0;z-index:50;background:rgba(5,6,8,.94);display:none;align-items:center;justify-content:center;flex-direction:column;padding:20px;cursor:zoom-out}
.lb.on{display:flex;animation:fi .4s}@keyframes fi{from{opacity:0}}
.lb img{max-width:94vw;max-height:80vh;border-radius:10px;box-shadow:0 0 80px rgba(233,180,76,.25)}
.lb p{color:var(--gold2);margin-top:14px;text-align:center;max-width:700px;font-size:14px}
.foot{text-align:center;border-top:1px solid var(--line)}
.soc{display:flex;gap:10px;flex-wrap:wrap;justify-content:center;margin:24px 0}
.soc a{color:var(--tx);text-decoration:none;border:1px solid var(--line);padding:8px 18px;border-radius:30px;font-size:13px;transition:.3s}
.soc a:hover{background:var(--gold);color:#111;transform:translateY(-3px)}
</style></head><body>
<canvas id="bg"></canvas>
<nav>
  <a href="#hero">Home</a>
  <a href="#summary">Summary</a>
  <a href="#highlights">Highlights</a>
  <a href="#map">Evidence Map</a>
  <a href="#tiers">Proofs</a>
  <a href="#contact">Contact</a>
  <a href="/our-intelligence-impact" class="ext-link">System Impact →</a>
  <a href="/pitch-deck" class="ext-link">Pitch Deck →</a>
</nav>

<section id="hero">
<div class="root"><img src="https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/Brand%20Logo.jpg" alt="MAA AI OS">
<svg id="procRing" width="270" height="270" viewBox="0 0 270 270"><defs><path id="ringPath" d="M 135,135 m -104,0 a 104,104 0 1,1 208,0 a 104,104 0 1,1 -208,0"/></defs><text><textPath href="#ringPath" startOffset="0%" textLength="654" lengthAdjust="spacing">UNDERSTAND  ──►  DISCOVER  ──►  DECIDE  ──►  CREATE  ──►  LEARN  ──►  SUCCEED  ──►  </textPath></text></svg></div>
<div class="eyebrow">Marketing As Art AI LLC</div>
<h1>Investor &amp; Strategic Partnership<br>Evidence Dossier</h1>
<p class="serif" style="font-size:24px;color:var(--gold2);margin:14px 0 6px">MAA AI OS — by AAAI Business Intelligence</p>
<p>Supporting evidence for the October 2026 NVIDIA Inception Capital Connect pre-seed deck</p>
<div class="scroll"></div>
</section>

<section id="summary">
<div class="eyebrow rv">Executive summary</div><h2 class="rv">A governed decision-intelligence platform</h2>
<p class="lead rv">Marketing As Art AI LLC (“MAA”) is building MAA AI OS, a governed decision-intelligence platform that turns model output into business decisions, starting with marketing and growth. Recommendations are grounded in an owned knowledge base, scored through a ten-check validation matrix, and delivered with a validation result and scoring disclosure.</p>
<p class="lead rv">MAA is founder-built, self-funded and at pre-seed stage. The core product has been live in beta since 1 July 2026. The current product scope is marketing and growth decisions.</p>
<div class="stats rv" id="stats"></div>
<div class="ledger">
<div class="pane yes rv"><h3>What the record shows</h3><ul>
<li>Signed SHOPLINE merchant-app agreement — in integration testing, not launched</li>
<li>11-model router; NVIDIA-hosted Nemotron models are the primary path, other providers as availability fallback</li>
<li>Validation live on strategy and content generation in enhance mode: scores outputs and triggers one guided rewrite</li></ul></div>
<div class="pane no rv"><h3>What is not claimed</h3><ul>
<li>$0 revenue and $0 raised to date</li>
<li>Blocking mode is off pending calibration; distinctiveness and confidence calibration are defined but not yet measured</li>
<li>The system recommends actions; it does not move budget</li>
<li>Automatic learning from outcomes remains roadmap</li></ul></div></div>
</section>

<section id="highlights">
<div class="eyebrow rv">Investment-relevant</div><h2 class="rv">Highlights</h2>
<div class="hl">
<div class="rv" data-n="1">Signed SHOPLINE agreement for a merchant-facing iOS app distributed through the SHOPLINE App Store on a revenue share, subject to contract terms and qualifying paid subscriptions.</div>
<div class="rv" data-n="2">SHOPLINE reports an ecosystem of 600,000+ merchants. This is distribution reach, not MAA customers, users, activated merchants, or committed buyers.</div>
<div class="rv" data-n="3">Product and workflow screenshots plus the technical repository provide implementation context: <a href="https://github.com/maaaiapp/maa-shopline" target="_blank" rel="noopener">github.com/maaaiapp/maa-shopline</a></div>
<div class="rv" data-n="4">Google Cloud Marketplace vendor-registration and partner-listing evidence is included — vendor registration, not a signed marketplace agreement or confirmed co-selling entitlement.</div>
<div class="rv" data-n="5">Snowflake Partner Network onboarding/portal evidence and a technical connection-string approval email are included. Not product certification unless separately documented.</div>
<div class="rv" data-n="6">OpenAI Partner Network onboarding completed, NVIDIA Inception membership and a Capital Connect profile, Meta Technology Provider status, Apple Developer records, and D-U-N-S issuance — each described by the status evidenced, not as a customer, revenue commitment, investment, or endorsement.</div>
</div>
<h3 class="rv" style="font-size:30px;margin-top:50px;color:var(--gold2)">How to read this dossier</h3>
<p class="lead rv">Evidence is organized by relevance to the deck’s investment thesis. The dossier distinguishes a signed channel agreement from proven adoption, ecosystem reach from customers, program/onboarding status from certification, and modeled targets from achieved results. The deck states no customer outcome figures, no revenue collected and no funding raised to date.</p>
</section>

<section id="map">
<div class="eyebrow rv">Priority</div><h2 class="rv">Evidence map</h2>
<div class="filters rv" id="filters"></div><div class="map" id="mapRows"></div>
</section>

<section id="tiers"><div class="eyebrow rv">The proofs</div><h2 class="rv">Evidence, tier by tier</h2><div id="tierWrap"></div></section>

<section class="foot" id="contact">
<img src="https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/Brand%20Logo.jpg" alt="" width="84" height="84" style="border-radius:50%;box-shadow:0 0 40px rgba(233,180,76,.5)">
<h2 style="margin-top:16px">Marketing As Art AI LLC</h2>
<p><a href="https://www.biaaai.com/" target="_blank" rel="noopener">www.biaaai.com</a> · <a href="mailto:contact@biaaai.com">contact@biaaai.com</a></p>
<div class="soc">
<a href="https://linkedin.com/company/marketting-as-art-ai" target="_blank" rel="noopener">LinkedIn</a>
<a href="https://x.com/marketingasart" target="_blank" rel="noopener">X</a>
<a href="https://www.instagram.com/marketingasartai" target="_blank" rel="noopener">Instagram</a>
<a href="https://www.youtube.com/channel/UCY8cUGJHGUMYDiZeiOwfJjA" target="_blank" rel="noopener">YouTube</a>
<a href="https://www.tiktok.com/@marketingasart" target="_blank" rel="noopener">TikTok</a>
<a href="https://www.facebook.com/share/1CGSjfmHgD/?mibextid=wwXIfr" target="_blank" rel="noopener">Facebook</a></div>
<small style="color:var(--mut)">Understand → Discover → Decide → Create → Learn → Succeed</small>
</section>

<div class="lb" id="lb"><img id="lbi" alt=""><p id="lbc"></p></div>

<script>
const B='https://infmnibutxeqeqooohhz.supabase.co/storage/v1/object/public/proofs/';
const e=n=>B+encodeURIComponent(n).replace(/%2F/g,'/');
const I=(f,c)=>[B+f,c];
const stats=[[26,'Screens fully live'],[27,'Partly live'],[10,'Labelled roadmap'],[10,'Connectors built'],[12,'Languages in generation'],[11,'Model router'],[0,'Revenue ($)'],[0,'Raised ($)']];
document.getElementById('stats').innerHTML=stats.map(s=>\`<div class="stat"><b data-t="\${s[0]}">0</b><span>\${s[1]}</span></div>\`).join('');
const map=[
['Tier 1','SHOPLINE signed agreement + app screenshots','Signed distribution relationship, contractual revenue-share model, and implementation status; not adoption or revenue.'],
['Tier 1','Google Cloud vendor-registration/partner listing','Google Cloud ecosystem presence as described in the deck; not a signed marketplace agreement or proven co-selling.'],
['Tier 2','Snowflake technical connection approval + SPN portal','Technical connection approval and partner onboarding/portal status shown in records.'],
['Tier 2','OpenAI Partner Portal / onboarding record','OpenAI Partner Network onboarding status described in the deck; not investment or product endorsement.'],
['Tier 2','NVIDIA Inception + Capital Connect','Inception membership and investor-profile presence; not NVIDIA investment or guaranteed introductions.'],
['Tier 3','Meta Technology Provider email','The verification status and scope stated in Meta’s confirmation.'],
['Tier 3','Apple Developer records','Developer account/company profile and agreement views shown in supplied records.'],
['Tier 4','D-U-N-S confirmation','Business identity administration; not a market differentiator.']];
const fl=document.getElementById('filters'),mr=document.getElementById('mapRows');
['All','Tier 1','Tier 2','Tier 3','Tier 4'].forEach((t,i)=>{const b=document.createElement('button');b.className='chip'+(i?'':' on');b.textContent=t;b.onclick=()=>{fl.querySelectorAll('.chip').forEach(c=>c.classList.remove('on'));b.classList.add('on');draw(t)};fl.appendChild(b)});
function draw(t){mr.innerHTML=map.filter(m=>t=='All'||m[0]==t).map(m=>\`<div class="row"><div class="t">\${m[0]}</div><div>\${m[1]}</div><small>\${m[2]}</small></div>\`).join('')}draw('All');
const tiers=[
['Tier 1 — Signed distribution and commercial model',[
['1. Signed SHOPLINE commercial agreement',['MAA has a signed commercial agreement with SHOPLINE relating to the MAA AI OS merchant-facing iOS app. The agreement provides a revenue-share mechanism under which MAA may receive 25% of qualifying paid subscription amounts, subject to the agreement’s terms and actual paid subscriptions. The app is built and remains in integration testing; it has not launched.'],'Commercial interpretation: this is evidence of a signed distribution relationship and a contractual monetization mechanism. It is not evidence of merchant adoption, committed buyer volume, guaranteed revenue, or revenue already received.',[I('SHOPLINE%20agreement%201.jpg.png','SHOPLINE agreement execution page showing signatures.'),I('SHOPLINE%20agreement%202.jbg.png','SHOPLINE agreement excerpt covering referral model and fee provisions.'),I('SHOPLINE%20agreement%203.jbg.png','Additional agreement terms excerpt relevant to the commercial arrangement.')]],
['2. Product and integration evidence',['The supplied product screens illustrate the SHOPLINE-facing mobile app, including Marketing Health Check, Voice of Customer, Growth Advisor and Campaign Planner. The deck states that the app is built and in integration testing; launch depends on completion of that testing.','Technical repository: <a href="https://github.com/maaaiapp/maa-shopline" target="_blank" rel="noopener">github.com/maaaiapp/maa-shopline</a>'],'',[I('SHOPLINE%20app1.jpg.png','MAA Intelligence × SHOPLINE product screens.'),I('SHOPLINE%20app%202.jpg.png','Additional product workflow and intelligence screens.')]],
['3. Google Cloud vendor-registration and partner-listing evidence',['The supplied materials include a Google Cloud partner/vendor portal view and a public Google Cloud Partner Finder listing. The deck describes Google Cloud status as vendor registration in Google Cloud Marketplace.','Public listing: <a href="https://cloud.google.com/find-a-partner/partner/marketing-as-art-ai-llc" target="_blank" rel="noopener">Google Cloud Partner Finder</a>'],'Do not describe this as a signed Marketplace agreement, committed co-selling, or marketplace-generated sales unless separately documented.',[I('Google%20Cloud%20proof%201.jpg.png','Google Cloud partner portal / account evidence.'),I('Google%20Cloud%20proof%202.jpg.png','Public Google Cloud Partner Finder listing.')]]]],
['Tier 2 — Technical ecosystem and onboarding credentials',[
['4. Snowflake Partner Network — onboarding and technical connection approval',['The supplied records include a Snowflake Partner Network email stating that the connection string was reviewed and approved by Snowflake technical resources, together with SPN portal/dashboard screenshots. The pitch deck lists Snowflake partner onboarding as completed. These materials support the documented technical connection approval and portal/onboarding status; they do not by themselves establish that MAA AI OS is Snowflake-certified, product-validated, or receiving referrals or revenue from Snowflake.'],'Recommended wording: “Snowflake Partner Network onboarding completed; technical connection-string approval documented.” Avoid “Snowflake-certified,” “validated product,” or claims of performance benchmarking or co-selling unless separately documented.',[I('snowflake%201.jpg.png','Snowflake Partner Network program-update email: technical connection-string review and approval.'),I('snowflake%202.jpg.png','Snowflake Partner Network — My Program Dashboard / data cloud services view.'),I('snowflake%203.jpg.png','Snowflake Partner Network — My Program Dashboard / competencies and specializations view.'),I('snowflake%204.jpg.png','Snowflake partner portal account and program context.')]],
['5. OpenAI Partner Network onboarding',['The supplied screenshot shows OpenAI Partner Portal access. The pitch deck lists OpenAI Partner Network onboarding as completed. Use that exact status; do not infer a paid partnership, product endorsement, exclusive relationship, or investment.'],'',[I('openai1.jpg.png','OpenAI Partner Portal screenshot supplied by MAA.')]],
['6. NVIDIA Inception and Capital Connect',['The supplied screenshots document NVIDIA Inception membership and a Capital Connect profile. The pitch deck identifies MAA as an NVIDIA Inception member. These are relevant AI ecosystem and investor-discovery credentials, but they are not evidence of NVIDIA investment, a funding commitment, or guaranteed investor introductions.'],'',[I('nvidia%201.jpg.png','NVIDIA Inception portal evidence.'),I('nvidia2.jpg.png','NVIDIA Capital Connect profile evidence.')]]]],
['Tier 3 — Platform and developer credentials',[
['7. Meta Technology Provider verification',['The supplied email screenshot supports the Meta Technology Provider status stated in Meta’s confirmation. Describe only the verification scope stated by Meta; do not imply approval across every Meta product, API, or messaging channel.'],'',[I('meta%201.jpg.png','Meta Technology Provider verification email.')]],
['8. Apple Developer documentation',['The supplied records show Apple Developer Program communications, a company profile and an account/agreement view. These support the developer-account and company-profile details visible in the screenshots. The deck does not claim an Apple Enterprise Developer License; do not use that label unless the specific license is evidenced.'],'',[I('apple%201.jpg.png','Apple Developer Program email / account communication.'),I('apple%202.jpg.jpg','Apple Developer account/company context screenshot.'),I('apple%203.jpg.png','Apple Developer agreements view.')]]]],
['Tier 4 — Business identity administration',[
['9. D-U-N-S registration evidence',['The D-U-N-S issuance confirmation supports business-identification administration. Keep this in the supporting appendix rather than presenting it as a market differentiator.'],'',[I('dun%201.jpg.png','D-U-N-S issuance confirmation.')]]]]];
document.getElementById('tierWrap').innerHTML=tiers.map(t=>\`<div class="tier"><h3 class="rv">\${t[0]}</h3>\${t[1].map(v=>\`<div class="ev rv"><h4>\${v[0]}</h4>\${v[1].map(p=>\`<p>\${p}</p>\`).join('')}\${v[2]?\`<p class="note">\${v[2]}</p>\`:''}<div class="gal">\${v[3].map(g=>\`<figure data-s="\${g[0]}" data-c="\${g[1]}"><img loading="lazy" src="\${g[0]}" alt="\${g[1]}"><figcaption>\${g[1]}</figcaption></figure>\`).join('')}</div></div>\`).join('')}</div>\`).join('');
const lb=document.getElementById('lb');
document.addEventListener('click',x=>{const f=x.target.closest('figure');if(f){lbi.src=f.dataset.s;lbc.textContent=f.dataset.c;lb.classList.add('on')}else if(lb.classList.contains('on'))lb.classList.remove('on')});
document.addEventListener('keydown',x=>{if(x.key=='Escape')lb.classList.remove('on')});
document.querySelectorAll('.ev').forEach(c=>c.addEventListener('pointermove',x=>{const r=c.getBoundingClientRect();c.style.setProperty('--mx',x.clientX-r.left+'px');c.style.setProperty('--my',x.clientY-r.top+'px')}));
const io=new IntersectionObserver(es=>es.forEach(x=>{if(x.isIntersecting){x.target.classList.add('in');x.target.querySelectorAll&&x.target.querySelectorAll('[data-t]').forEach(c=>{if(c.dataset.d)return;c.dataset.d=1;const T=+c.dataset.t;if(!T){c.textContent='0';return}let n=0;const i=setInterval(()=>{n++;c.textContent=n;if(n>=T)clearInterval(i)},900/T)});io.unobserve(x.target)}}),{threshold:.12});
document.querySelectorAll('.rv').forEach(x=>io.observe(x));
const cv=document.getElementById('bg'),cx=cv.getContext('2d');let W,H,P=[];
function rs(){W=cv.width=innerWidth;H=cv.height=innerHeight;P=Array.from({length:Math.min(70,W/18|0)},()=>({x:Math.random()*W,y:Math.random()*H,vx:(Math.random()-.5)*.35,vy:(Math.random()-.5)*.35}))}rs();addEventListener('resize',rs);
const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
(function f(){cx.clearRect(0,0,W,H);P.forEach((a,i)=>{if(!reduce){a.x=(a.x+a.vx+W)%W;a.y=(a.y+a.vy+H)%H}cx.fillStyle='rgba(246,220,154,.7)';cx.fillRect(a.x,a.y,1.6,1.6);for(let j=i+1;j<P.length;j++){const b=P[j],d=Math.hypot(a.x-b.x,a.y-b.y);if(d<130){cx.strokeStyle=\`rgba(58,167,255,\${.16*(1-d/130)})\`;cx.beginPath();cx.moveTo(a.x,a.y);cx.lineTo(b.x,b.y);cx.stroke()}}});requestAnimationFrame(f)})();
</script></body></html>`;

  return <div dangerouslySetInnerHTML={{ __html: htmlContent }} />;
}