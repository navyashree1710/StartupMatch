import type { CompanyType } from "../src/types.ts";

export type AtsProvider = "greenhouse" | "lever" | "ashby";

export interface StartupBoardConfig {
  name: string;
  ats: AtsProvider;
  slug: string;
  companyType: CompanyType;
  website?: string;
}

/**
 * Editable starter list of Indian startups (20) with public Greenhouse, Lever, or Ashby job boards.
 * Edit, add, or remove entries here to customize the default India job scan.
 *
 * - greenhouse -> https://boards-api.greenhouse.io/v1/boards/<slug>/jobs
 * - lever      -> https://api.lever.co/v0/postings/<slug>?mode=json
 * - ashby      -> https://api.ashbyhq.com/posting-api/job-board/<slug>
 */
export const INDIAN_STARTUP_BOARDS: StartupBoardConfig[] = [
  // Greenhouse
  { name: "Razorpay", ats: "greenhouse", slug: "razorpaysoftwareprivatelimited", companyType: "startup", website: "https://razorpay.com" },
  { name: "Groww", ats: "greenhouse", slug: "groww", companyType: "startup", website: "https://groww.in" },
  { name: "Druva", ats: "greenhouse", slug: "druva", companyType: "startup", website: "https://www.druva.com" },
  { name: "slice", ats: "greenhouse", slug: "slice", companyType: "startup", website: "https://www.sliceit.com" },
  { name: "DevRev", ats: "greenhouse", slug: "devrev", companyType: "startup", website: "https://devrev.ai" },
  { name: "Observe.AI", ats: "greenhouse", slug: "observeai", companyType: "startup", website: "https://www.observe.ai" },

  // Lever
  { name: "CRED", ats: "lever", slug: "cred", companyType: "startup", website: "https://cred.club" },
  { name: "Meesho", ats: "lever", slug: "meesho", companyType: "startup", website: "https://www.meesho.io" },
  { name: "Hevo Data", ats: "lever", slug: "hevodata", companyType: "startup", website: "https://hevodata.com" },
  { name: "FamApp", ats: "lever", slug: "fampay", companyType: "startup", website: "https://www.famapp.in" },
  { name: "Mindtickle", ats: "lever", slug: "mindtickle", companyType: "startup", website: "https://www.mindtickle.com" },
  { name: "Zeta", ats: "lever", slug: "zeta", companyType: "startup", website: "https://www.zeta.tech" },

  // Ashby
  { name: "Sarvam AI", ats: "ashby", slug: "sarvam", companyType: "startup", website: "https://www.sarvam.ai" },
  { name: "Atlan", ats: "ashby", slug: "atlan", companyType: "startup", website: "https://atlan.com" },
  { name: "Composio", ats: "ashby", slug: "composio", companyType: "startup", website: "https://composio.dev" },
  { name: "Headout", ats: "ashby", slug: "headout", companyType: "startup", website: "https://www.headout.com" },
  { name: "SigNoz", ats: "ashby", slug: "signoz", companyType: "startup", website: "https://signoz.io" },
  { name: "Atlys", ats: "ashby", slug: "atlys", companyType: "startup", website: "https://www.atlys.com" },
  { name: "Bolna", ats: "ashby", slug: "bolna", companyType: "startup", website: "https://www.bolna.ai" },
  { name: "Smallest AI", ats: "ashby", slug: "smallest", companyType: "startup", website: "https://smallest.ai" },
];

/**
 * Editable starter list of established companies (20) that actively hire in India via public ATS boards.
 * Additional established employers' career pages are searched via Google Search grounding.
 */
export const LARGE_COMPANY_BOARDS: StartupBoardConfig[] = [
  // Greenhouse
  { name: "Okta", ats: "greenhouse", slug: "okta", companyType: "large", website: "https://www.okta.com" },
  { name: "MongoDB", ats: "greenhouse", slug: "mongodb", companyType: "large", website: "https://www.mongodb.com" },
  { name: "Zscaler", ats: "greenhouse", slug: "zscaler", companyType: "large", website: "https://www.zscaler.com" },
  { name: "Stripe", ats: "greenhouse", slug: "stripe", companyType: "large", website: "https://stripe.com" },
  { name: "Databricks", ats: "greenhouse", slug: "databricks", companyType: "large", website: "https://www.databricks.com" },
  { name: "Rubrik", ats: "greenhouse", slug: "rubrik", companyType: "large", website: "https://www.rubrik.com" },
  { name: "InMobi", ats: "greenhouse", slug: "inmobi", companyType: "large", website: "https://www.inmobi.com" },
  { name: "Glean", ats: "greenhouse", slug: "gleanwork", companyType: "large", website: "https://www.glean.com" },
  { name: "Netskope", ats: "greenhouse", slug: "netskope", companyType: "large", website: "https://www.netskope.com" },
  { name: "GitLab", ats: "greenhouse", slug: "gitlab", companyType: "large", website: "https://about.gitlab.com" },
  { name: "Toast", ats: "greenhouse", slug: "toast", companyType: "large", website: "https://pos.toasttab.com" },
  { name: "Twilio", ats: "greenhouse", slug: "twilio", companyType: "large", website: "https://www.twilio.com" },
  { name: "Elastic", ats: "greenhouse", slug: "elastic", companyType: "large", website: "https://www.elastic.co" },
  { name: "Airbnb", ats: "greenhouse", slug: "airbnb", companyType: "large", website: "https://www.airbnb.com" },
  { name: "Agoda", ats: "greenhouse", slug: "agoda", companyType: "large", website: "https://www.agoda.com" },
  { name: "Datadog", ats: "greenhouse", slug: "datadog", companyType: "large", website: "https://www.datadoghq.com" },
  { name: "Harness", ats: "greenhouse", slug: "harnessinc", companyType: "large", website: "https://www.harness.io" },
  { name: "Coinbase", ats: "greenhouse", slug: "coinbase", companyType: "large", website: "https://www.coinbase.com" },

  // Lever
  { name: "Paytm", ats: "lever", slug: "paytm", companyType: "large", website: "https://paytm.com" },

  // Ashby
  { name: "Snowflake", ats: "ashby", slug: "snowflake", companyType: "large", website: "https://www.snowflake.com" },
];

export const ALL_COMPANY_BOARDS: StartupBoardConfig[] = [
  ...INDIAN_STARTUP_BOARDS,
  ...LARGE_COMPANY_BOARDS,
];

export const STARTER_BOARD_COUNT = ALL_COMPANY_BOARDS.length;

const LARGE_BOARD_NAME_KEYS = new Set(
  LARGE_COMPANY_BOARDS.map((b) => b.name.toLowerCase().replace(/[^a-z0-9]/g, ""))
);

const KNOWN_LARGE_COMPANY_PATTERN =
  /\b(?:ey|ernst\s*(?:&|and)\s*young|deloitte|pwc|pricewaterhousecoopers|kpmg|accenture|tcs|tata\s+consultancy|tata\s+digital|tata\s+steel|tata\s+motors|tata\s+power|tata\s+elxsi|infosys|wipro|hcl\s*(?:tech|technologies)?|cognizant|capgemini|tech\s+mahindra|mahindra\s*&\s*mahindra|ltimindtree|l&t|larsen\s*&\s*toubro|mphasis|persistent\s+systems|ibm|google|microsoft|amazon|aws|meta|facebook|apple|netflix|oracle|sap|cisco|adobe|salesforce|vmware|broadcom|intel|nvidia|amd|qualcomm|texas\s+instruments|samsung|sony|lg\s+soft|bosch|siemens|honeywell|ge\s+(?:healthcare|vernova|aerospace|digital)|dell|hewlett\s+packard|\bhp\b|\bhpe\b|flipkart|myntra|swiggy|zomato|phonepe|paytm|ola|byju|nykaa|uber|airbnb|booking\.com|expedia|agoda|walmart|target\s+corporation|lowes|lowe's|goldman\s+sachs|jpmorgan|jp\s+morgan|jpmc|morgan\s+stanley|bank\s+of\s+america|barclays|citibank|\bciti\b|hsbc|deutsche\s+bank|ubs|wells\s+fargo|american\s+express|amex|visa|mastercard|paypal|blackrock|fidelity|standard\s+chartered|natwest|societe\s+generale|bny\s+mellon|state\s+street|s&p\s+global|moody's|mckinsey|boston\s+consulting|\bbcg\b|bain\s*(?:&|and)\s*company|zs\s+associates|mu\s+sigma|fractal\s+analytics|genpact|wns|exl|atlassian|intuit|servicenow|workday|freshworks|zoho|okta|mongodb|zscaler|stripe|databricks|rubrik|inmobi|glean|netskope|gitlab|twilio|elastic|datadog|harness|coinbase|snowflake|cloudflare|palo\s+alto\s+networks|crowdstrike|fortinet|juniper|arista|red\s+hat|shell|bp\b|schlumberger|slb|reliance|jio|airtel|bharti\s+airtel|hdfc|icici|axis\s+bank|kotak|bajaj\s+finserv|bajaj\s+auto|hero\s+motocorp|maruti\s+suzuki|adani|mercedes[\s-]benz|bmw|volvo|ford|general\s+motors|stellantis|continental|schneider\s+electric|philips|abb|ericsson|nokia|spotify|linkedin|yahoo|ebay|shopify|autodesk|synopsys|cadence|micron|applied\s+materials|marvell|western\s+digital|sandisk|citrix|akamai|verizon|at&t|comcast|optum|unitedhealth|ey\s+gds|grant\s+thornton|bdo|rsm|capco|publicis\s+sapient|epam|globant|thoughtworks|nagarro|hexaware|coforge|kpit|cyient|birlasoft|zensar|apollo\s+hospitals|fortis\s+healthcare|max\s+healthcare|manipal\s+hospitals|narayana\s+health|cipla|sun\s+pharma|dr\.?\s*reddy|lupin|biocon|aurobindo\s+pharma|itc\s+limited|hindustan\s+unilever|\bhul\b|nestle|britannia|dabur|marico|godrej|asian\s+paints|titan\s+company|dmart|avenue\s+supermarts|trent|taj\s+hotels|ihcl|oberoi|marriott|hyatt|hilton|state\s+bank\s+of\s+india|\bsbi\b|\blic\b|isro|drdo|bhel|ntpc|ongc|iocl|indian\s+oil|coal\s+india|gail|sail|indigo|air\s+india|blue\s+dart|delhivery|upgrad|unacademy|vedantu)\b/i;

export function isKnownLargeCompany(companyName: string): boolean {
  const trimmed = (companyName || "").trim();
  if (!trimmed) return false;
  const compact = trimmed.toLowerCase().replace(/[^a-z0-9]/g, "");
  if (compact && LARGE_BOARD_NAME_KEYS.has(compact)) return true;
  return KNOWN_LARGE_COMPANY_PATTERN.test(trimmed);
}

const VALID_SLUG_REGEX = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$/;
export const MAX_CUSTOM_BOARDS = 12;

export interface ParsedCustomBoardEntry {
  raw: string;
  ats: AtsProvider | null;
  candidateSlugs: string[];
  displayName: string;
}

function toTitleCase(input: string): string {
  return input
    .replace(/[-_]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .split(" ")
    .map((word) => (word ? word[0].toUpperCase() + word.slice(1) : ""))
    .join(" ");
}

export function isValidBoardSlug(slug: string): boolean {
  return VALID_SLUG_REGEX.test(slug);
}

export function parseCustomBoardInput(rawInput: string): ParsedCustomBoardEntry[] {
  const tokens = rawInput
    .split(/[,\n;]+/)
    .map((token) => token.trim())
    .filter(Boolean)
    .slice(0, MAX_CUSTOM_BOARDS);

  const entries: ParsedCustomBoardEntry[] = [];
  const seenKeys = new Set<string>();

  for (const token of tokens) {
    if (/^https?:\/\//i.test(token)) {
      try {
        const parsed = new URL(token);
        const host = parsed.hostname.toLowerCase();
        const firstSeg = parsed.pathname.split("/").filter(Boolean)[0] ?? "";
        let ats: AtsProvider | null = null;
        if (host === "boards.greenhouse.io" || host === "job-boards.greenhouse.io") {
          ats = "greenhouse";
        } else if (host === "jobs.lever.co") {
          ats = "lever";
        } else if (host === "jobs.ashbyhq.com") {
          ats = "ashby";
        }
        if (ats && isValidBoardSlug(firstSeg)) {
          const key = `${ats}:${firstSeg.toLowerCase()}`;
          if (!seenKeys.has(key)) {
            seenKeys.add(key);
            entries.push({
              raw: token,
              ats,
              candidateSlugs: [firstSeg],
              displayName: toTitleCase(firstSeg),
            });
          }
          continue;
        }
      } catch {
        // Fall through to plain slug parsing.
      }
    }

    const prefixMatch = /^(greenhouse|lever|ashby)\s*:\s*([a-zA-Z0-9_-]{1,80})$/i.exec(token);
    if (prefixMatch) {
      const ats = prefixMatch[1].toLowerCase() as AtsProvider;
      const slug = prefixMatch[2];
      if (isValidBoardSlug(slug)) {
        const key = `${ats}:${slug.toLowerCase()}`;
        if (!seenKeys.has(key)) {
          seenKeys.add(key);
          entries.push({
            raw: token,
            ats,
            candidateSlugs: [slug],
            displayName: toTitleCase(slug),
          });
        }
      }
      continue;
    }

    const cleaned = token.replace(/[^a-zA-Z0-9\s_-]/g, "").trim();
    if (!cleaned) continue;

    const compact = cleaned.replace(/[\s_-]+/g, "").toLowerCase();
    const hyphenated = cleaned.replace(/[\s_]+/g, "-").toLowerCase();
    const candidateSlugs = Array.from(new Set([compact, hyphenated])).filter(isValidBoardSlug);
    if (candidateSlugs.length === 0) continue;

    const key = `any:${compact}`;
    if (!seenKeys.has(key)) {
      seenKeys.add(key);
      entries.push({
        raw: token,
        ats: null,
        candidateSlugs,
        displayName: cleaned.length <= 3 ? cleaned.toUpperCase() : toTitleCase(cleaned),
      });
    }
  }

  return entries;
}
