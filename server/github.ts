import type { GithubRepo } from "../src/types.ts";

const GITHUB_API_TIMEOUT_MS = 10_000;
const GITHUB_API_ORIGIN = "https://api.github.com";

export class GithubFetchError extends Error {
  statusCode: number;

  constructor(message: string, statusCode = 502) {
    super(message);
    this.name = "GithubFetchError";
    this.statusCode = statusCode;
  }
}

interface RawGithubRepo {
  name?: unknown;
  description?: unknown;
  language?: unknown;
  stargazers_count?: unknown;
  html_url?: unknown;
  fork?: unknown;
  updated_at?: unknown;
}

export async function fetchPublicGithubRepos(username: string): Promise<GithubRepo[]> {
  const endpoint = `${GITHUB_API_ORIGIN}/users/${encodeURIComponent(username)}/repos?per_page=100&sort=updated&type=owner`;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), GITHUB_API_TIMEOUT_MS);

  let response: Response;
  try {
    response = await fetch(endpoint, {
      method: "GET",
      headers: {
        Accept: "application/vnd.github+json",
        "User-Agent": "StartupMatch-ProfileBuilder",
        "X-GitHub-Api-Version": "2022-11-28",
      },
      signal: controller.signal,
    });
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      throw new GithubFetchError(
        "GitHub took too long to respond. Please try again in a moment.",
        504
      );
    }
    throw new GithubFetchError(
      "We couldn't reach GitHub right now. Please check your connection and try again.",
      502
    );
  } finally {
    clearTimeout(timeout);
  }

  if (response.status === 404) {
    throw new GithubFetchError(
      `GitHub user "${username}" was not found. Double-check the profile link and try again.`,
      404
    );
  }

  if (response.status === 403 || response.status === 429) {
    const remaining = response.headers.get("x-ratelimit-remaining");
    if (remaining === "0" || response.status === 429) {
      throw new GithubFetchError(
        "GitHub's public API rate limit has been reached. Please wait a few minutes and try again.",
        429
      );
    }
    throw new GithubFetchError(
      "GitHub declined the request for this profile. Please try again shortly.",
      403
    );
  }

  if (!response.ok) {
    throw new GithubFetchError(
      "GitHub returned an unexpected error while loading repositories. Please try again.",
      502
    );
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new GithubFetchError("GitHub returned an unreadable response. Please try again.", 502);
  }

  if (!Array.isArray(payload)) {
    throw new GithubFetchError("GitHub returned an unexpected repository list.", 502);
  }

  const repos: GithubRepo[] = [];
  for (const item of payload as RawGithubRepo[]) {
    if (!item || typeof item !== "object" || typeof item.name !== "string") {
      continue;
    }

    const rawUrl = typeof item.html_url === "string" ? item.html_url : "";
    const safeUrl = rawUrl.startsWith("https://github.com/")
      ? rawUrl
      : `https://github.com/${encodeURIComponent(username)}/${encodeURIComponent(item.name)}`;

    repos.push({
      name: item.name,
      description: typeof item.description === "string" && item.description.trim()
        ? item.description.trim()
        : null,
      language: typeof item.language === "string" && item.language.trim()
        ? item.language.trim()
        : null,
      stars: typeof item.stargazers_count === "number" && Number.isFinite(item.stargazers_count)
        ? Math.max(0, Math.floor(item.stargazers_count))
        : 0,
      url: safeUrl,
      isFork: Boolean(item.fork),
      updatedAt: typeof item.updated_at === "string" ? item.updated_at : "",
    });
  }

  // Prioritize original (non-fork) repositories, then stars descending, then most recently updated.
  repos.sort((a, b) => {
    if (a.isFork !== b.isFork) return a.isFork ? 1 : -1;
    if (b.stars !== a.stars) return b.stars - a.stars;
    return b.updatedAt.localeCompare(a.updatedAt);
  });

  return repos;
}
