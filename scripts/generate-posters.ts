import fs from 'fs';
import path from 'path';
import os from 'os';
import { spawn, type ChildProcess } from 'child_process';
import { fileURLToPath } from 'url';
import {
  CHIT_PLANS_SUMMARY,
  OFFICIAL_CHIT_CATALOG,
  CHIT_10_MONTH_PLANS,
  OFFICIAL_10_MONTH_TIER_CATALOG,
} from '../src/data/chitPlansData';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

const OUTPUT_ROOT = path.join(ROOT_DIR, 'generated-plan-posters');
const DIR_21M = path.join(OUTPUT_ROOT, '21-month-plans');
const DIR_10M = path.join(OUTPUT_ROOT, '10-month-plans');
const LOGO_PATH = path.join(ROOT_DIR, 'public', 'logo.png');

interface ScheduleRow {
  monthNumber: number;
  label: string;
  amount: string;
  isCompany: boolean;
  isFinal: boolean;
}

interface PosterPlanSpec {
  durationMonths: 21 | 10;
  chitValueFormatted: string;
  numericValue: number;
  dailyPayable: string;
  weeklyPayable: string;
  monthlyPayable: string;
  schedule: ScheduleRow[];
  outputFilePath: string;
}

function get21mCatalogKey(
  numericValue: number
): 'plan50k' | 'plan100k' | 'plan200k' | 'plan300k' | 'plan400k' | 'plan500k' {
  switch (numericValue) {
    case 50000:
      return 'plan50k';
    case 100000:
      return 'plan100k';
    case 200000:
      return 'plan200k';
    case 300000:
      return 'plan300k';
    case 400000:
      return 'plan400k';
    case 500000:
      return 'plan500k';
    default:
      throw new Error(`Unsupported 21m chit value: ${numericValue}`);
  }
}

function get10mCatalogKey(
  numericValue: number
): 'plan10k' | 'plan20k' | 'plan30k' | 'plan50k' | 'plan100k' | 'plan200k' {
  switch (numericValue) {
    case 10000:
      return 'plan10k';
    case 20000:
      return 'plan20k';
    case 30000:
      return 'plan30k';
    case 50000:
      return 'plan50k';
    case 100000:
      return 'plan100k';
    case 200000:
      return 'plan200k';
    default:
      throw new Error(`Unsupported 10m chit value: ${numericValue}`);
  }
}

function formatCatalogAmount(raw: string): { display: string; isCompany: boolean } {
  if (raw.trim().toLowerCase() === 'company') {
    return { display: 'Company Chit', isCompany: true };
  }
  const normalized = raw.startsWith('₹') ? raw : `₹${raw}`;
  return { display: normalized, isCompany: false };
}

function buildAllPosterSpecs(): PosterPlanSpec[] {
  const specs: PosterPlanSpec[] = [];

  // 21-Month Plans from CHIT_PLANS_SUMMARY + OFFICIAL_CHIT_CATALOG
  for (const plan of CHIT_PLANS_SUMMARY) {
    const colKey = get21mCatalogKey(plan.numericValue);
    const schedule: ScheduleRow[] = OFFICIAL_CHIT_CATALOG.map((row) => {
      const formatted = formatCatalogAmount(row[colKey]);
      return {
        monthNumber: row.sNo,
        label: `Month ${row.sNo}`,
        amount: formatted.display,
        isCompany: formatted.isCompany,
        isFinal: row.sNo === 21,
      };
    });

    specs.push({
      durationMonths: 21,
      chitValueFormatted: plan.value,
      numericValue: plan.numericValue,
      dailyPayable: plan.dailyContribution,
      weeklyPayable: plan.weeklyContribution,
      monthlyPayable: plan.monthlyContribution,
      schedule,
      outputFilePath: path.join(DIR_21M, `21m-${plan.numericValue}.png`),
    });
  }

  // 10-Month Plans from CHIT_10_MONTH_PLANS + OFFICIAL_10_MONTH_TIER_CATALOG
  for (const plan of CHIT_10_MONTH_PLANS) {
    const colKey = get10mCatalogKey(plan.numericValue);
    const schedule: ScheduleRow[] = OFFICIAL_10_MONTH_TIER_CATALOG.map((row) => {
      const formatted = formatCatalogAmount(row[colKey]);
      return {
        monthNumber: row.sNo,
        label: `Month ${row.sNo}`,
        amount: formatted.display,
        isCompany: formatted.isCompany,
        isFinal: row.sNo === 10,
      };
    });

    specs.push({
      durationMonths: 10,
      chitValueFormatted: plan.totalPlan,
      numericValue: plan.numericValue,
      dailyPayable: plan.daily,
      weeklyPayable: plan.weekly,
      monthlyPayable: plan.monthly,
      schedule,
      outputFilePath: path.join(DIR_10M, `10m-${plan.numericValue}.png`),
    });
  }

  return specs;
}

function renderScheduleRowsHtml(rows: ScheduleRow[]): string {
  return rows
    .map((r, idx) => {
      const rowClasses = [
        'sched-row',
        idx % 2 === 0 ? 'row-even' : 'row-odd',
        r.isCompany ? 'row-company' : '',
        r.isFinal ? 'row-final' : '',
      ]
        .filter(Boolean)
        .join(' ');

      return `
        <div class="${rowClasses}">
          <span class="m-label">${r.label}</span>
          <span class="m-val">${r.isCompany ? '<span class="company-badge">Company Chit</span>' : r.amount}</span>
        </div>
      `;
    })
    .join('');
}

function renderPosterHtml(spec: PosterPlanSpec, logoDataUri: string, embeddedFontsCss: string): string {
  const is21 = spec.durationMonths === 21;
  const headingText = `${spec.durationMonths} MONTHS PLAN &mdash; ${spec.chitValueFormatted} PLAN`;
  const subtitleText = `${spec.durationMonths} INSTALLMENTS`;
  const scheduleTitle = is21
    ? '1ST MONTH TO 21ST MONTH WITHDRAWAL SCHEDULE'
    : '1ST MONTH TO 10TH MONTH WITHDRAWAL SCHEDULE';

  const leftRows = is21 ? spec.schedule.slice(0, 11) : spec.schedule;
  const rightRows = is21 ? spec.schedule.slice(11, 21) : [];

  const tableBodyHtml = is21
    ? `
      <div class="schedule-cols-2">
        <div class="sched-col">
          <div class="col-header">
            <span>INSTALLMENT</span>
            <span>WITHDRAWAL AMT</span>
          </div>
          ${renderScheduleRowsHtml(leftRows)}
        </div>
        <div class="sched-col">
          <div class="col-header">
            <span>INSTALLMENT</span>
            <span>WITHDRAWAL AMT</span>
          </div>
          ${renderScheduleRowsHtml(rightRows)}
        </div>
      </div>
    `
    : `
      <div class="schedule-cols-1">
        <div class="sched-col single">
          <div class="col-header">
            <span>INSTALLMENT MONTH</span>
            <span>WITHDRAWAL AMOUNT</span>
          </div>
          ${renderScheduleRowsHtml(leftRows)}
        </div>
      </div>
    `;

  // CSS canvas is 540x675 rendered at deviceScaleFactor=2 => exact 1080x1350px 4:5 PNG with 2x retina clarity
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<style>
  ${embeddedFontsCss}

  *, *::before, *::after {
    box-sizing: border-box;
    margin: 0;
    padding: 0;
  }

  html, body {
    width: 540px;
    height: 675px;
    overflow: hidden;
    background: #0B1526;
    font-family: 'Plus Jakarta Sans', 'Segoe UI', system-ui, sans-serif;
    color: #FFFFFF;
    -webkit-font-smoothing: antialiased;
  }

  .poster {
    position: relative;
    width: 540px;
    height: 675px;
    background:
      radial-gradient(ellipse 340px 130px at 50% 58px, rgba(255, 250, 235, 0.14) 0%, rgba(212, 175, 55, 0.06) 58%, transparent 100%),
      radial-gradient(circle at 50% 48%, rgba(24, 46, 82, 0.45) 0%, rgba(11, 21, 38, 0.98) 72%),
      #0B1526;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    padding: 18px 26px 20px 26px;
    overflow: hidden;
  }

  /* Subtle Architectural Gold Corner Pinstripe Overlay */
  .frame-outer {
    position: absolute;
    inset: 9px;
    border: 1px solid rgba(212, 175, 55, 0.42);
    border-radius: 3px;
    pointer-events: none;
  }

  .frame-inner {
    position: absolute;
    inset: 13px;
    border: 0.5px solid rgba(212, 175, 55, 0.18);
    pointer-events: none;
  }

  .corner-svg {
    position: absolute;
    inset: 0;
    width: 540px;
    height: 675px;
    pointer-events: none;
  }

  /* Header / Logo Zone */
  .header-logo-wrap {
    position: relative;
    z-index: 2;
    display: flex;
    justify-content: center;
    align-items: center;
    height: 86px;
    flex-shrink: 0;
    margin-bottom: 2px;
  }

  .logo-img {
    max-height: 86px;
    width: auto;
    object-fit: contain;
    filter:
      drop-shadow(0 0 1.4px rgba(255, 255, 255, 0.92))
      drop-shadow(0 1px 4px rgba(229, 193, 88, 0.45))
      drop-shadow(0 3px 10px rgba(0, 0, 0, 0.65));
  }

  /* Title & Subtitle Zone */
  .title-block {
    position: relative;
    z-index: 2;
    text-align: center;
    margin-bottom: 8px;
  }

  .plan-heading {
    font-family: 'Cinzel', Georgia, serif;
    font-weight: 800;
    font-size: 19.5px;
    line-height: 1.15;
    letter-spacing: 0.03em;
    color: #E5C158;
    text-shadow: 0 2px 8px rgba(0, 0, 0, 0.55);
    white-space: nowrap;
  }

  .title-rule {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    margin: 4px auto 4px auto;
    width: 270px;
  }

  .rule-line {
    flex: 1;
    height: 1px;
    background: linear-gradient(90deg, transparent, rgba(212, 175, 55, 0.85), transparent);
  }

  .rule-diamond {
    width: 5px;
    height: 5px;
    background: #D4AF37;
    transform: rotate(45deg);
    box-shadow: 0 0 6px rgba(212, 175, 55, 0.7);
  }

  .plan-subtitle {
    font-family: 'Montserrat', 'Plus Jakarta Sans', sans-serif;
    font-weight: 800;
    font-size: 10.8px;
    letter-spacing: 0.24em;
    text-transform: uppercase;
    color: #FFFFFF;
  }

  /* Payable Summary Bar */
  .payable-bar {
    position: relative;
    z-index: 2;
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    background: linear-gradient(135deg, rgba(16, 31, 56, 0.88) 0%, rgba(11, 21, 38, 0.94) 100%);
    border: 1px solid rgba(212, 175, 55, 0.78);
    border-radius: 10px;
    padding: 8px 6px;
    margin-bottom: 8px;
    box-shadow:
      0 8px 20px rgba(0, 0, 0, 0.42),
      inset 0 1px 0 rgba(229, 193, 88, 0.16);
  }

  .payable-col {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    text-align: center;
    padding: 0 6px;
    position: relative;
  }

  .payable-col:not(:last-child)::after {
    content: '';
    position: absolute;
    right: 0;
    top: 12%;
    height: 76%;
    width: 1px;
    background: linear-gradient(180deg, transparent, rgba(212, 175, 55, 0.55), transparent);
  }

  .payable-label {
    font-family: 'Plus Jakarta Sans', sans-serif;
    font-weight: 700;
    font-size: 8.2px;
    letter-spacing: 0.05em;
    color: #E5C158;
    text-transform: uppercase;
    margin-bottom: 2px;
    white-space: nowrap;
  }

  .payable-value {
    font-family: 'Plus Jakarta Sans', sans-serif;
    font-weight: 800;
    font-size: 15.2px;
    color: #FFFFFF;
    font-variant-numeric: tabular-nums;
    letter-spacing: 0.01em;
    white-space: nowrap;
  }

  /* Withdrawal Schedule Glassmorphic Card */
  .schedule-card {
    position: relative;
    z-index: 2;
    flex: 1 1 auto;
    min-height: 0;
    display: flex;
    flex-direction: column;
    background: linear-gradient(165deg, rgba(16, 30, 54, 0.85) 0%, rgba(10, 19, 34, 0.94) 100%);
    border: 1px solid rgba(212, 175, 55, 0.80);
    border-radius: 11px;
    padding: ${is21 ? '9px 13px 10px 13px' : '10px 24px 12px 24px'};
    box-shadow:
      0 10px 26px rgba(0, 0, 0, 0.45),
      inset 0 1px 0 rgba(229, 193, 88, 0.16);
    margin-bottom: 8px;
  }

  .schedule-header {
    text-align: center;
    padding-bottom: ${is21 ? '6px' : '7px'};
    margin-bottom: ${is21 ? '7px' : '8px'};
    border-bottom: 1px solid rgba(212, 175, 55, 0.35);
    flex-shrink: 0;
  }

  .schedule-title {
    font-family: 'Cinzel', Georgia, serif;
    font-weight: 700;
    font-size: 11.6px;
    letter-spacing: 0.08em;
    color: #E5C158;
    text-transform: uppercase;
  }

  /* 2-Column Layout for 21-Month Plans */
  .schedule-cols-2 {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 12px;
    flex: 1;
    align-items: start;
  }

  /* Single Column Layout for 10-Month Plans */
  .schedule-cols-1 {
    flex: 1;
    display: flex;
    flex-direction: column;
    justify-content: center;
    min-height: 0;
  }

  .sched-col {
    border: 0.8px solid rgba(212, 175, 55, 0.28);
    border-radius: 7px;
    overflow: hidden;
    background: rgba(8, 16, 30, 0.55);
  }

  .col-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: ${is21 ? '4.8px 10px' : '6px 18px'};
    background: rgba(212, 175, 55, 0.15);
    border-bottom: 1px solid rgba(212, 175, 55, 0.35);
    font-size: ${is21 ? '8px' : '9px'};
    font-weight: 800;
    letter-spacing: 0.08em;
    color: #E5C158;
    text-transform: uppercase;
  }

  .sched-row {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: ${is21 ? '4.5px 10px' : '5.3px 18px'};
    border-bottom: 0.5px solid rgba(212, 175, 55, 0.12);
    font-size: ${is21 ? '11.3px' : '12.8px'};
    line-height: 1.22;
    font-variant-numeric: tabular-nums;
  }

  .sched-row:last-child {
    border-bottom: none;
  }

  .row-even {
    background: rgba(255, 255, 255, 0.02);
  }

  .row-odd {
    background: rgba(255, 255, 255, 0.055);
  }

  .m-label {
    font-weight: 600;
    color: rgba(226, 232, 240, 0.92);
  }

  .m-val {
    font-weight: 700;
    color: #FFFFFF;
    letter-spacing: 0.01em;
  }

  .row-company {
    background: rgba(212, 175, 55, 0.09);
  }

  .company-badge {
    display: inline-block;
    padding: 1px 7px;
    border-radius: 4px;
    background: rgba(229, 193, 88, 0.16);
    border: 0.6px solid rgba(212, 175, 55, 0.55);
    color: #E5C158;
    font-size: ${is21 ? '9.3px' : '10.6px'};
    font-weight: 700;
    letter-spacing: 0.03em;
  }

  .row-final {
    background: linear-gradient(90deg, rgba(212, 175, 55, 0.16), rgba(229, 193, 88, 0.24));
    border-top: 0.8px solid rgba(212, 175, 55, 0.55);
  }

  .row-final .m-label {
    color: #E5C158;
    font-weight: 800;
  }

  .row-final .m-val {
    color: #E5C158;
    font-weight: 800;
  }

  /* Compliance & Contact Footer */
  .footer-zone {
    position: relative;
    z-index: 2;
    text-align: center;
    flex-shrink: 0;
  }

  .compliance-lines {
    margin-bottom: 6px;
    line-height: 1.42;
  }

  .compliance-line-1 {
    font-size: 9.6px;
    font-weight: 600;
    color: rgba(241, 245, 249, 0.94);
    letter-spacing: 0.04em;
  }

  .compliance-line-2 {
    font-size: 10.3px;
    font-weight: 600;
    color: #FFFFFF;
    letter-spacing: 0.02em;
  }

  .compliance-line-2 .gold-url {
    color: #E5C158;
    font-weight: 800;
  }

  .bottom-bar {
    background: rgba(16, 30, 54, 0.94);
    border-top: 1px solid rgba(212, 175, 55, 0.6);
    border-bottom: 1px solid rgba(212, 175, 55, 0.35);
    border-radius: 6px;
    padding: 5.5px 8px;
    font-family: 'Montserrat', 'Plus Jakarta Sans', sans-serif;
    font-size: 8.6px;
    font-weight: 700;
    letter-spacing: 0.02em;
    color: #FFFFFF;
    white-space: nowrap;
  }

  .bottom-bar .gold {
    color: #E5C158;
  }
</style>
</head>
<body>
  <div class="poster">
    <div class="frame-outer"></div>
    <div class="frame-inner"></div>

    <!-- Corner Gold Pinstripes -->
    <svg class="corner-svg" viewBox="0 0 540 675" fill="none" xmlns="http://www.w3.org/2000/svg">
      <!-- Top-Left Corner Pinstripes -->
      <path d="M9 36 L36 9 M9 24 L24 9" stroke="#D4AF37" stroke-width="0.9" stroke-opacity="0.55"/>
      <path d="M16 48 L16 16 L48 16" stroke="#D4AF37" stroke-width="1.2" stroke-opacity="0.7"/>
      <rect x="14.5" y="14.5" width="3" height="3" fill="#D4AF37" fill-opacity="0.8"/>
      <!-- Top-Right Corner Pinstripes -->
      <path d="M531 36 L504 9 M531 24 L516 9" stroke="#D4AF37" stroke-width="0.9" stroke-opacity="0.55"/>
      <path d="M524 48 L524 16 L492 16" stroke="#D4AF37" stroke-width="1.2" stroke-opacity="0.7"/>
      <rect x="522.5" y="14.5" width="3" height="3" fill="#D4AF37" fill-opacity="0.8"/>
      <!-- Bottom-Left Corner Pinstripes -->
      <path d="M9 639 L36 666 M9 651 L24 666" stroke="#D4AF37" stroke-width="0.9" stroke-opacity="0.55"/>
      <path d="M16 627 L16 659 L48 659" stroke="#D4AF37" stroke-width="1.2" stroke-opacity="0.7"/>
      <rect x="14.5" y="657.5" width="3" height="3" fill="#D4AF37" fill-opacity="0.8"/>
      <!-- Bottom-Right Corner Pinstripes -->
      <path d="M531 639 L504 666 M531 651 L516 666" stroke="#D4AF37" stroke-width="0.9" stroke-opacity="0.55"/>
      <path d="M524 627 L524 659 L492 659" stroke="#D4AF37" stroke-width="1.2" stroke-opacity="0.7"/>
      <rect x="522.5" y="657.5" width="3" height="3" fill="#D4AF37" fill-opacity="0.8"/>
    </svg>

    <!-- Header Emblem Logo -->
    <div class="header-logo-wrap">
      <img class="logo-img" src="${logoDataUri}" alt="ELITE GROUP SS CHIT FUNDS Logo" />
    </div>

    <!-- Plan Title & Subtitle -->
    <div class="title-block">
      <h1 class="plan-heading">${headingText}</h1>
      <div class="title-rule">
        <span class="rule-line"></span>
        <span class="rule-diamond"></span>
        <span class="rule-line"></span>
      </div>
      <div class="plan-subtitle">${subtitleText}</div>
    </div>

    <!-- Payable Summary Bar -->
    <div class="payable-bar">
      <div class="payable-col">
        <div class="payable-label">DAILY PAYABLE (25 DAYS):</div>
        <div class="payable-value">${spec.dailyPayable}</div>
      </div>
      <div class="payable-col">
        <div class="payable-label">WEEKLY PAYABLE:</div>
        <div class="payable-value">${spec.weeklyPayable}</div>
      </div>
      <div class="payable-col">
        <div class="payable-label">MONTHLY PAYABLE:</div>
        <div class="payable-value">${spec.monthlyPayable}</div>
      </div>
    </div>

    <!-- Month-by-Month Withdrawal Schedule Table -->
    <div class="schedule-card">
      <div class="schedule-header">
        <div class="schedule-title">${scheduleTitle}</div>
      </div>
      ${tableBodyHtml}
    </div>

    <!-- Compliance & Contact Footer -->
    <div class="footer-zone">
      <div class="compliance-lines">
        <div class="compliance-line-1">Govt. Registered &bull; Chit Funds Act 1982 Compliant</div>
        <div class="compliance-line-2">Check Live Schedule at <span class="gold-url">elitesschitfunds.in</span></div>
      </div>
      <div class="bottom-bar">
        <span class="gold">WhatsApp:</span> +91 73387 36352 <span class="gold">|</span> Mettupalayam <span class="gold">&bull;</span> Coimbatore <span class="gold">&bull;</span> Tiruppur <span class="gold">&bull;</span> Erode <span class="gold">&bull;</span> Nilgiris
      </div>
    </div>
  </div>
</body>
</html>`;
}

function findChromeBinary(): string {
  const candidates = [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  throw new Error('Could not locate Chrome or Edge binary on this system.');
}

class ChromeCdpSession {
  private proc: ChildProcess;
  private tmpDir: string;
  private ws!: WebSocket;
  private msgId = 1;
  private frameId = '';

  constructor(private port: number, chromePath: string) {
    this.tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'eg-posters-'));
    this.proc = spawn(chromePath, [
      '--headless=new',
      '--disable-gpu',
      '--no-first-run',
      '--no-default-browser-check',
      '--hide-scrollbars',
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${this.tmpDir}`,
      'about:blank',
    ]);
  }

  async connect(): Promise<void> {
    let targets: Array<{ type: string; id: string; webSocketDebuggerUrl: string }> = [];
    for (let i = 0; i < 40; i++) {
      try {
        const res = await fetch(`http://127.0.0.1:${this.port}/json/list`);
        if (res.ok) {
          targets = (await res.json()) as typeof targets;
          if (targets.some((t) => t.type === 'page')) break;
        }
      } catch {
        // retry
      }
      await new Promise((r) => setTimeout(r, 200));
    }

    const page = targets.find((t) => t.type === 'page');
    if (!page) throw new Error('Chrome CDP page target not available.');
    this.frameId = page.id;

    this.ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise<void>((resolve, reject) => {
      this.ws.onopen = () => resolve();
      this.ws.onerror = (err) => reject(err);
    });

    await this.send('Page.enable');
    await this.send('Emulation.setDeviceMetricsOverride', {
      width: 540,
      height: 675,
      deviceScaleFactor: 2, // Output: crisp 1080 x 1350 px
      mobile: false,
    });
  }

  send<T = any>(method: string, params: Record<string, unknown> = {}): Promise<T> {
    return new Promise((resolve, reject) => {
      const id = this.msgId++;
      const handler = (event: MessageEvent) => {
        const payload = JSON.parse(String(event.data));
        if (payload.id === id) {
          this.ws.removeEventListener('message', handler);
          if (payload.error) reject(new Error(payload.error.message || JSON.stringify(payload.error)));
          else resolve(payload.result as T);
        }
      };
      this.ws.addEventListener('message', handler);
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async renderHtmlToPng(
    html: string,
    outputPath: string
  ): Promise<{
    fontsLoaded: number;
    imgLoaded: boolean;
    scrollHeight: number;
    footerBottom: number;
    bottomBarOverflow: boolean;
  }> {
    await this.send('Page.setDocumentContent', {
      frameId: this.frameId,
      html,
    });

    const check = await this.send<{
      result: {
        value: {
          fontsLoaded: number;
          imgLoaded: boolean;
          scrollHeight: number;
          footerBottom: number;
          bottomBarOverflow: boolean;
        };
      };
    }>('Runtime.evaluate', {
      expression: `(async () => {
        const imgs = Array.from(document.images);
        await Promise.all(imgs.map(img => img.complete ? Promise.resolve() : new Promise(r => { img.onload = r; img.onerror = r; })));
        await document.fonts.ready;
        await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
        const poster = document.querySelector('.poster');
        const footer = document.querySelector('.footer-zone');
        const bottomBar = document.querySelector('.bottom-bar');
        const scheduleCard = document.querySelector('.schedule-card');
        const footerRect = footer ? footer.getBoundingClientRect() : { bottom: 0, top: 0 };
        const schedRect = scheduleCard ? scheduleCard.getBoundingClientRect() : { bottom: 0 };
        return {
          fontsLoaded: [...document.fonts].filter(f => f.status === 'loaded').length,
          imgLoaded: imgs.every(img => img.complete && img.naturalWidth > 0),
          scrollHeight: poster ? poster.scrollHeight : 0,
          footerBottom: Math.round(footerRect.bottom),
          bottomBarOverflow: (bottomBar ? bottomBar.scrollWidth > bottomBar.clientWidth + 1 : false) || (schedRect.bottom > footerRect.top + 1)
        };
      })()`,
      awaitPromise: true,
      returnByValue: true,
    });

    const shot = await this.send<{ data: string }>('Page.captureScreenshot', {
      format: 'png',
      fromSurface: true,
    });

    fs.mkdirSync(path.dirname(outputPath), { recursive: true });
    fs.writeFileSync(outputPath, Buffer.from(shot.data, 'base64'));
    return check.result.value;
  }

  async close(): Promise<void> {
    try {
      this.ws?.close();
    } catch {
      // ignore
    }
    try {
      this.proc.kill();
    } catch {
      // ignore
    }
    await new Promise((r) => setTimeout(r, 350));
    try {
      fs.rmSync(this.tmpDir, { recursive: true, force: true });
    } catch {
      // ignore
    }
  }
}

async function fetchEmbeddedGoogleFontsCss(): Promise<string> {
  const cssUrl =
    'https://fonts.googleapis.com/css2?family=Cinzel:wght@600;700;800&family=Montserrat:wght@600;700;800&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap';
  const res = await fetch(cssUrl, {
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    },
  });
  if (!res.ok) {
    throw new Error(`Failed to fetch Google Fonts CSS: HTTP ${res.status}`);
  }
  let css = await res.text();
  const urls = Array.from(new Set([...css.matchAll(/url\((https:\/\/[^)]+)\)/g)].map((m) => m[1])));
  const fontMap = new Map<string, string>();
  await Promise.all(
    urls.map(async (u) => {
      const fRes = await fetch(u);
      if (!fRes.ok) throw new Error(`Failed to fetch font ${u}: HTTP ${fRes.status}`);
      const buf = Buffer.from(await fRes.arrayBuffer());
      const mime = u.endsWith('.woff2') ? 'font/woff2' : 'font/ttf';
      fontMap.set(u, `data:${mime};base64,${buf.toString('base64')}`);
    })
  );
  for (const [origUrl, dataUri] of fontMap.entries()) {
    css = css.split(origUrl).join(dataUri);
  }
  return css;
}

async function main() {
  if (!fs.existsSync(LOGO_PATH)) {
    throw new Error(`Logo file not found at ${LOGO_PATH}`);
  }
  const logoBase64 = fs.readFileSync(LOGO_PATH).toString('base64');
  const logoDataUri = `data:image/png;base64,${logoBase64}`;
  const embeddedFontsCss = await fetchEmbeddedGoogleFontsCss();

  fs.mkdirSync(DIR_21M, { recursive: true });
  fs.mkdirSync(DIR_10M, { recursive: true });

  const specs = buildAllPosterSpecs();
  const chromePath = findChromeBinary();
  const cdp = new ChromeCdpSession(9333, chromePath);

  try {
    await cdp.connect();
    for (const spec of specs) {
      const html = renderPosterHtml(spec, logoDataUri, embeddedFontsCss);
      const status = await cdp.renderHtmlToPng(html, spec.outputFilePath);
      const rel = path.relative(ROOT_DIR, spec.outputFilePath).replace(/\\/g, '/');
      if (
        status.fontsLoaded === 0 ||
        !status.imgLoaded ||
        status.scrollHeight > 675 ||
        status.footerBottom > 662 ||
        status.bottomBarOverflow
      ) {
        throw new Error(`Layout/asset check failed for ${rel}: ${JSON.stringify(status)}`);
      }
      console.log(
        `Generated: ${rel} (fonts=${status.fontsLoaded}, img=${status.imgLoaded}, h=${status.scrollHeight}, footerY=${status.footerBottom})`
      );
    }
  } finally {
    await cdp.close();
  }
}

main().catch((err) => {
  console.error('Poster generation failed:', err);
  process.exit(1);
});
