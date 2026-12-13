"""GitHub sourcing: find developers, read their public profile, turn it into text we can screen.
Set GITHUB_TOKEN to get a much higher rate limit (5000/hour instead of 60/hour)."""
import asyncio, os, re, time
from collections import Counter
import httpx

API = "https://api.github.com"
CACHE_SECONDS = 600
_cache = {}  # key -> (expires_at, value)


class GithubError(Exception):
    def __init__(self, message, status=502):
        super().__init__(message)
        self.status = status


def cache_get(key):
    hit = _cache.get(key)
    if hit and hit[0] > time.time():
        return hit[1]
    return None


def cache_set(key, value):
    if len(_cache) > 2000:  # keep memory small
        _cache.clear()
    _cache[key] = (time.time() + CACHE_SECONDS, value)
    return value


def headers():
    h = {"Accept": "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28"}
    if os.getenv("GITHUB_TOKEN"):
        h["Authorization"] = f"Bearer {os.environ['GITHUB_TOKEN']}"
    return h


def has_token():
    return bool(os.getenv("GITHUB_TOKEN"))


async def get(client, path, params=None):
    r = await client.get(API + path, params=params)
    if r.status_code in (403, 429) and r.headers.get("x-ratelimit-remaining") == "0":
        raise GithubError("GitHub rate limit reached. Wait a minute, or set GITHUB_TOKEN on the backend.", 429)
    if r.status_code == 404:
        raise GithubError("GitHub user not found.", 404)
    if r.status_code == 422:
        raise GithubError("GitHub did not accept this search. Try simpler keywords.", 422)
    if r.status_code >= 400:
        raise GithubError(f"GitHub error {r.status_code}.")
    return r.json()


async def fetch_profile(client, login):
    cached = cache_get("profile:" + login.lower())
    if cached:
        return cached
    user, repos = await asyncio.gather(
        get(client, f"/users/{login}"),
        get(client, f"/users/{login}/repos", {"sort": "pushed", "per_page": 30, "type": "owner"}),
    )
    repos = [r for r in repos if not r.get("fork")]
    languages = Counter(r["language"] for r in repos if r.get("language"))
    best = sorted(repos, key=lambda r: r["stargazers_count"], reverse=True)[:8]
    profile = {
        "login": user["login"],
        "name": user.get("name") or user["login"],
        "avatar": user.get("avatar_url", ""),
        "url": user.get("html_url", ""),
        "bio": user.get("bio") or "",
        "location": user.get("location") or "",
        "company": user.get("company") or "",
        "followers": user.get("followers", 0),
        "public_repos": user.get("public_repos", 0),
        "since": (user.get("created_at") or "")[:4],
        "languages": [{"name": n, "count": c} for n, c in languages.most_common(5)],
        "repos": [{"name": r["name"], "stars": r["stargazers_count"], "description": r.get("description") or "",
                   "language": r.get("language") or "", "topics": r.get("topics", []), "url": r["html_url"]}
                  for r in best],
    }
    return cache_set("profile:" + login.lower(), profile)


async def get_profiles(logins):
    gate = asyncio.Semaphore(5)
    async with httpx.AsyncClient(headers=headers(), timeout=20) as client:
        async def one(login):
            async with gate:
                return await fetch_profile(client, login)
        return await asyncio.gather(*[one(l) for l in logins])


async def search_users(q, language, location, min_followers, page, per_page=9):
    parts = [q.strip()] if q.strip() else []
    if language:
        parts.append(f"language:{language}")
    if location:
        parts.append(f'location:"{location}"')
    if min_followers:
        parts.append(f"followers:>={min_followers}")
    parts.append("type:user")
    query = " ".join(parts)
    key = f"search:{query}:{page}"
    cached = cache_get(key)
    if cached:
        return cached
    async with httpx.AsyncClient(headers=headers(), timeout=20) as client:
        data = await get(client, "/search/users", {"q": query, "per_page": per_page, "page": page})
        gate = asyncio.Semaphore(5)

        async def one(login):
            async with gate:
                return await fetch_profile(client, login)
        profiles = await asyncio.gather(*[one(i["login"]) for i in data["items"]])
    result = {"total": min(data["total_count"], 1000), "items": profiles}  # GitHub only serves 1000 results
    return cache_set(key, result)


def profile_text(p):
    """Plain text version of the profile. The screening quotes must come from this text."""
    lines = [f"{p['name']} (@{p['login']})", f"GitHub: {p['url']}"]
    if p["bio"]:
        lines.append(f"Bio: {p['bio']}")
    if p["location"]:
        lines.append(f"Location: {p['location']}")
    if p["company"]:
        lines.append(f"Company: {p['company']}")
    lines.append(f"Followers: {p['followers']}. Public repositories: {p['public_repos']}. On GitHub since {p['since']}.")
    if p["languages"]:
        lines.append("Top languages: " + ", ".join(f"{l['name']} ({l['count']} repos)" for l in p["languages"]))
    lines.append("Repositories:")
    for r in p["repos"]:
        extra = ", ".join(x for x in [r["language"], f"{r['stars']} stars"] if x)
        line = f"- {r['name']} ({extra})"
        if r["description"]:
            line += f": {r['description']}"
        if r["topics"]:
            line += ". Topics: " + ", ".join(r["topics"])
        lines.append(line)
    return "\n".join(lines)


STOP = set("""a an and or the of to in for with on at by from as is are be have has will can you we our your their this that
these those years year experience experienced strong good great excellent knowledge understanding ability able skills skill
working work worked using use used development developer engineer engineering software team teams proficiency proficient
familiarity familiar hands solid communication preferred required requirement plus least such etc other related field degree
bachelor senior junior role must nice have building build built production systems system tools tool services service""".split())


def words(text):
    found = re.findall(r"[a-z][a-z0-9+#.]*", text.lower())
    return {w.strip(".") for w in found if w.strip(".") not in STOP and len(w.strip(".")) >= 2}


def match_percent(requirements, text):
    """Quick keyword match: how many requirements share at least one keyword with the profile.
    This is only a preview. The real screening is done by the pipeline with verified quotes."""
    if not requirements:
        return 0
    have = words(text)
    hits = sum(1 for r in requirements if words(r) & have)
    return round(100 * hits / len(requirements))
