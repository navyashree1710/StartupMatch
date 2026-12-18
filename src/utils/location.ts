export const INDIA_LOCATIONS = [
  "All India",
  "Remote",
  "Bengaluru",
  "Hyderabad",
  "Pune",
  "Mumbai",
  "Delhi NCR",
  "Chennai",
  "Kolkata",
  "Ahmedabad",
] as const;

export type IndiaLocation = (typeof INDIA_LOCATIONS)[number];

export function isIndiaLocation(value: unknown): value is IndiaLocation {
  return typeof value === "string" && (INDIA_LOCATIONS as readonly string[]).includes(value);
}

const CITY_PATTERNS: Array<{ city: Exclude<IndiaLocation, "All India" | "Remote">; pattern: RegExp }> = [
  { city: "Bengaluru", pattern: /\b(?:bengaluru|bangalore|blr)\b/i },
  { city: "Hyderabad", pattern: /\b(?:hyderabad|secunderabad)\b/i },
  { city: "Pune", pattern: /\bpune\b/i },
  { city: "Mumbai", pattern: /\b(?:mumbai|navi\s+mumbai|thane|bombay)\b/i },
  {
    city: "Delhi NCR",
    pattern: /\b(?:new\s+delhi|delhi|gurgaon|gurugram|noida|greater\s+noida|faridabad|ghaziabad|ncr)\b/i,
  },
  { city: "Chennai", pattern: /\b(?:chennai|madras)\b/i },
  { city: "Kolkata", pattern: /\b(?:kolkata|calcutta)\b/i },
  { city: "Ahmedabad", pattern: /\b(?:ahmedabad|gandhinagar)\b/i },
];

const OTHER_INDIA_PATTERN =
  /\b(?:india|indian|jaipur|kochi|cochin|indore|chandigarh|coimbatore|thiruvananthapuram|trivandrum|mysuru|mysore|surat|vadodara|baroda|nagpur|visakhapatnam|vizag|bhubaneswar|mohali|panchkula|mangalore|mangaluru|guwahati|lucknow|kanpur|patna|bhopal|nashik|rajkot|ludhiana|madurai|dehradun|udaipur|jodhpur|varanasi|vijayawada|guntur|warangal|raipur|ranchi|jamshedpur|siliguri|panaji|goa|puducherry|pondicherry|noida|gurugram|gurgaon|karnataka|maharashtra|telangana|tamil\s+nadu|haryana|uttar\s+pradesh|kerala|gujarat|west\s+bengal|rajasthan|andhra\s+pradesh|madhya\s+pradesh|punjab|odisha|assam|bihar|uttarakhand|jharkhand|chhattisgarh)\b/i;

const REMOTE_WORD_PATTERN = /\b(?:remote|work\s+from\s+home|wfh|distributed|anywhere)\b/i;

const REMOTE_INDIA_EXPLICIT_PATTERN =
  /\b(?:remote\s*(?:[-–/,|()]|\s+in|\s+from)?\s*india|india\s*(?:[-–/,|()])?\s*remote|remote\s*(?:[-–/,|()])?\s*(?:bengaluru|bangalore|hyderabad|pune|mumbai|delhi|gurgaon|gurugram|noida|chennai|kolkata|ahmedabad|ist)|wfh\s*(?:[-–/,|()])?\s*india)\b/i;

const WORLDWIDE_REMOTE_PATTERN =
  /\b(?:remote\s*(?:[-–/,|()])?\s*(?:worldwide|global|anywhere)|(?:worldwide|global)\s+remote|work\s+from\s+anywhere|100%\s+remote\s+worldwide)\b/i;

const NON_INDIA_ONLY_PATTERN =
  /\b(?:us[\s-]+only|u\.s\.[\s-]+only|usa[\s-]+only|united\s+states[\s-]+only|remote\s*(?:[-–/,|()]|\s+in)?\s*(?:us|u\.s\.|usa|united\s+states|north\s+america|canada|uk|u\.k\.|europe|eu|emea|latam|australia|germany|france)\b|europe[\s-]+only|eu[\s-]+only|uk[\s-]+only|emea[\s-]+only|canada[\s-]+only|north\s+america[\s-]+only|must\s+be\s+(?:located|based)\s+in\s+(?:the\s+)?(?:us|u\.s\.|usa|united\s+states|europe|eu|uk|canada|north\s+america)|authorized\s+to\s+work\s+in\s+(?:the\s+)?(?:us|u\.s\.|usa|united\s+states))\b/i;

const CITY_ALIAS_GROUPS: string[][] = [
  ["bengaluru", "bangalore", "blr"],
  ["hyderabad", "secunderabad"],
  ["mumbai", "navi mumbai", "thane", "bombay"],
  ["delhi", "new delhi", "delhi ncr", "ncr", "gurgaon", "gurugram", "noida", "greater noida", "faridabad", "ghaziabad"],
  ["chennai", "madras"],
  ["kolkata", "calcutta"],
  ["ahmedabad", "gandhinagar"],
  ["kochi", "cochin", "ernakulam"],
  ["thiruvananthapuram", "trivandrum"],
  ["mysuru", "mysore"],
  ["mangaluru", "mangalore"],
  ["vadodara", "baroda"],
  ["visakhapatnam", "vizag"],
  ["puducherry", "pondicherry"],
  ["gurugram", "gurgaon"],
  ["chandigarh", "mohali", "panchkula"],
];

export function sanitizeCustomCity(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return raw
    .replace(/[^a-zA-Z\s.'-]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 60);
}

export function getActiveLocationLabel(locationFilter: IndiaLocation, customCity = ""): string {
  const clean = sanitizeCustomCity(customCity);
  return clean ? clean : locationFilter;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function matchesCustomCity(locationText: string, customCity: string): boolean {
  const clean = sanitizeCustomCity(customCity).toLowerCase();
  if (!clean) return true;
  const target = (locationText || "").toLowerCase();
  if (!target) return false;

  const aliases = CITY_ALIAS_GROUPS.find((group) => group.includes(clean)) ?? [clean];
  return aliases.some((alias) => {
    const pattern = new RegExp(`\\b${escapeRegex(alias)}\\b`, "i");
    return pattern.test(target);
  });
}

export interface LocationClassification {
  isIndiaEligible: boolean;
  tags: IndiaLocation[];
  displayLabel: string;
}

export function classifyIndiaLocation(
  rawLocation: string,
  extraText = "",
  isRemoteHint = false
): LocationClassification {
  const loc = (rawLocation || "").trim();
  const combined = `${loc}\n${extraText}`.slice(0, 2_500);

  const matchedCities = new Set<Exclude<IndiaLocation, "All India" | "Remote">>();
  for (const { city, pattern } of CITY_PATTERNS) {
    if (pattern.test(loc)) {
      matchedCities.add(city);
    }
  }

  const locMentionsIndia = matchedCities.size > 0 || OTHER_INDIA_PATTERN.test(loc);
  const locIsRemote = isRemoteHint || REMOTE_WORD_PATTERN.test(loc);
  const locIsExplicitRemoteIndia = REMOTE_INDIA_EXPLICIT_PATTERN.test(loc) || (locIsRemote && locMentionsIndia);
  const locIsWorldwide = WORLDWIDE_REMOTE_PATTERN.test(loc) && !NON_INDIA_ONLY_PATTERN.test(loc);

  if (loc && !locMentionsIndia && NON_INDIA_ONLY_PATTERN.test(loc)) {
    return { isIndiaEligible: false, tags: [], displayLabel: loc };
  }

  let bodyMentionsIndia = false;
  let bodyIsExplicitRemoteIndia = false;
  let bodyIsWorldwide = false;

  if (!locMentionsIndia && !locIsWorldwide && extraText) {
    for (const { city, pattern } of CITY_PATTERNS) {
      if (pattern.test(extraText)) {
        matchedCities.add(city);
      }
    }
    bodyMentionsIndia = matchedCities.size > 0 || OTHER_INDIA_PATTERN.test(extraText);
    bodyIsExplicitRemoteIndia = REMOTE_INDIA_EXPLICIT_PATTERN.test(extraText);
    bodyIsWorldwide = WORLDWIDE_REMOTE_PATTERN.test(extraText) && !NON_INDIA_ONLY_PATTERN.test(combined);
  }

  if (!locMentionsIndia && !bodyMentionsIndia && NON_INDIA_ONLY_PATTERN.test(combined)) {
    return { isIndiaEligible: false, tags: [], displayLabel: loc || "Outside India" };
  }

  const isIndiaEligible =
    locMentionsIndia ||
    locIsExplicitRemoteIndia ||
    locIsWorldwide ||
    bodyMentionsIndia ||
    bodyIsExplicitRemoteIndia ||
    bodyIsWorldwide;

  if (!isIndiaEligible) {
    return { isIndiaEligible: false, tags: [], displayLabel: loc || "Outside India" };
  }

  const tags = new Set<IndiaLocation>(["All India"]);
  for (const city of matchedCities) {
    tags.add(city);
  }

  const isRemoteEligible =
    locIsExplicitRemoteIndia ||
    locIsWorldwide ||
    bodyIsExplicitRemoteIndia ||
    bodyIsWorldwide ||
    (locIsRemote && (locMentionsIndia || bodyMentionsIndia));

  if (isRemoteEligible) {
    tags.add("Remote");
  }

  const cityList = Array.from(matchedCities);
  let displayLabel = loc;
  if (!displayLabel) {
    if (isRemoteEligible && cityList.length === 0) {
      displayLabel = "Remote (India)";
    } else if (isRemoteEligible && cityList.length > 0) {
      displayLabel = `${cityList.join(", ")} · Remote`;
    } else if (cityList.length > 0) {
      displayLabel = `${cityList.join(", ")}, India`;
    } else {
      displayLabel = "India";
    }
  } else if (displayLabel.length > 72) {
    displayLabel = cityList.length > 0
      ? `${cityList.slice(0, 3).join(", ")}${isRemoteEligible ? " · Remote" : ", India"}`
      : isRemoteEligible
        ? "Remote (India)"
        : "India";
  }

  return {
    isIndiaEligible: true,
    tags: Array.from(tags),
    displayLabel,
  };
}

export function matchesLocationFilter(
  tags: IndiaLocation[],
  filter: IndiaLocation,
  customCity = "",
  rawLocationText = ""
): boolean {
  const cleanCity = sanitizeCustomCity(customCity);
  if (cleanCity) {
    const tagMatch = tags.some((tag) => matchesCustomCity(tag, cleanCity));
    return tagMatch || matchesCustomCity(rawLocationText, cleanCity);
  }
  if (filter === "All India") return true;
  return tags.includes(filter);
}

export function normalizeSelectedLocations(raw: unknown, fallback?: unknown): IndiaLocation[] {
  const valid = new Set<IndiaLocation>();
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (isIndiaLocation(item) && item !== "All India") {
        valid.add(item);
      }
    }
  }
  if (valid.size === 0 && isIndiaLocation(fallback) && fallback !== "All India") {
    valid.add(fallback);
  }
  return valid.size > 0 ? Array.from(valid) : ["All India"];
}

export function matchesLocations(
  tags: IndiaLocation[],
  selectedLocations: readonly IndiaLocation[],
  customCity = "",
  rawLocationText = ""
): boolean {
  const cleanCity = sanitizeCustomCity(customCity);
  const specific = selectedLocations.filter((loc) => loc !== "All India");

  if (specific.length === 0 && !cleanCity) {
    return true;
  }
  if (specific.some((loc) => tags.includes(loc))) {
    return true;
  }
  if (cleanCity) {
    const tagMatch = tags.some((tag) => matchesCustomCity(tag, cleanCity));
    if (tagMatch || matchesCustomCity(rawLocationText, cleanCity)) {
      return true;
    }
  }
  return false;
}

export function formatLocationsSummary(
  selectedLocations: readonly IndiaLocation[],
  customCity = ""
): string {
  const cleanCity = sanitizeCustomCity(customCity);
  const specific = selectedLocations.filter((loc) => loc !== "All India");
  const parts: string[] = [...specific];
  if (cleanCity && !parts.some((p) => p.toLowerCase() === cleanCity.toLowerCase())) {
    parts.push(cleanCity);
  }
  if (parts.length === 0) return "All India";
  return parts.join(", ");
}
