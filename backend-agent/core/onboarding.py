"""Chat onboarding — first-login setup answered in plain text.

The wizard lives in the Chat page: the bot asks, the operator answers in
normal language, each answer is parsed and applied to the live settings
immediately.  Progress is stored PER USER (User.onboarding) so every new
client login gets the wizard — existing users were marked done in migration
0017 and are never hijacked.  Works with zero AI key (pure heuristics for
the standard steps; the ICP step uses the LLM when available for sharper
extraction, and falls back to storing the raw text).

    onboarding_status(user, settings)  → is the wizard active + current question
    onboarding_reply(text, user, settings) → parse one answer, apply, advance
"""

import json
import re

from .permissions import is_privileged
from .models import AppSettings, SearchProfile

# ------------------------------------------------------------------
# Country aliases — chat answers like "us, uk" must map onto the region
# names the discovery sweep actually knows (scraper.REGIONS).
# ------------------------------------------------------------------

COUNTRY_ALIASES = {
    'us': 'United States', 'usa': 'United States', 'u.s.': 'United States',
    'u.s.a.': 'United States', 'united states': 'United States',
    'united states of america': 'United States', 'america': 'United States',
    'uk': 'United Kingdom', 'u.k.': 'United Kingdom', 'britain': 'United Kingdom',
    'england': 'United Kingdom', 'great britain': 'United Kingdom',
    'united kingdom': 'United Kingdom',
    'germany': 'Germany', 'deutschland': 'Germany',
    'india': 'India', 'bharat': 'India',
    'uae': 'UAE', 'dubai': 'UAE', 'united arab emirates': 'UAE',
    'canada': 'Canada', 'australia': 'Australia', 'singapore': 'Singapore',
    'netherlands': 'Netherlands', 'holland': 'Netherlands',
    'france': 'France', 'spain': 'Spain', 'italy': 'Italy',
    'switzerland': 'Switzerland', 'austria': 'Austria', 'sweden': 'Sweden',
    'norway': 'Norway', 'denmark': 'Denmark', 'finland': 'Finland',
    'ireland': 'Ireland', 'poland': 'Poland', 'portugal': 'Portugal',
    'belgium': 'Belgium', 'israel': 'Israel', 'japan': 'Japan',
    'south africa': 'South Africa', 'new zealand': 'New Zealand',
    'saudi arabia': 'Saudi Arabia', 'qatar': 'Qatar',
}

WORLDWIDE_WORDS = {'worldwide', 'everywhere', 'anywhere', 'all', 'global',
                   'anywhere in the world', 'all countries', 'everywhere in the world'}

DOMAIN_RE = re.compile(r'\b((?:[a-z0-9-]+\.)+[a-z]{2,})\b', re.I)
EMAIL_RE = re.compile(r'[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}')

# ------------------------------------------------------------------
# Steps — (key, required, question, hint shown in the chat bubble)
# ------------------------------------------------------------------

STEPS = [
    ('services', True,
     'What do you sell?',
     'e.g. "web design and SEO for local businesses"'),
    ('audience', True,
     'Who do you sell to?',
     'e.g. "dental clinics in Austin, Texas" or "SaaS startups in the UK and US"'),
]

STEP_KEYS = [s[0] for s in STEPS]

KEEP_RE = re.compile(r'^(keep|yes|ok|okay|fine|use it|sure)$')
CHANGE_RE = re.compile(r'^(change|redo|start over|restart|set it up again)$')

# a key-shaped token anywhere in a sentence (known prefixes, or a long mixed token)
_KEY_IN_TEXT_RE = re.compile(
    r'(?<![A-Za-z0-9_-])(?:(?:sk-|AIza|ghp_|gsk_|xai-|rz-|gl-)[A-Za-z0-9_-]{12,}'
    r'|(?=[A-Za-z_-]*\d)(?=[A-Za-z0-9_-]*[A-Za-z])[A-Za-z0-9_-]{28,})')
_MAILBOX_PAIR_RE = re.compile(r'[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\s*:\s*\S+')

SKIP_WORDS = {'skip', 'skip it', 'later', 'not now', 'no', 'nah', 'nope',
              'skip for now', 'ill do it later', "i'll do it later", 'pass'}


def _load_state(user):
    return dict(getattr(user, 'onboarding', None) or {})


def _save_state(user, **patch):
    state = _load_state(user)
    state.update(patch)
    user.onboarding = state
    user.save(update_fields=['onboarding'])
    return state


def _existing_question(settings):
    services = ', '.join(settings.services or []) or 'no services listed'
    return (f'This workspace is already set up for {settings.company_name} ({services}). '
            'Reply "keep" to use it as is, or "change" to walk through setup again.')


def onboarding_status(user=None, settings=None):
    """Wizard state for the frontend: {needed, done, stepIndex, stepCount,
    stepKey, question, hint, progress} — needed=False once done/skipped."""
    settings = settings or AppSettings.load()
    if user is None or user.is_anonymous:
        return {'needed': False, 'done': True, 'stepIndex': 0, 'stepCount': len(STEPS),
                'stepKey': '', 'question': '', 'hint': '', 'progress': ''}
    state = _load_state(user)
    # the wizard writes workspace settings, keys and the mailbox — owner/admin
    # only, whether or not the workspace is configured yet
    if state.get('done') or not is_privileged(user):
        return {'needed': False, 'done': True, 'stepIndex': 0, 'stepCount': len(STEPS),
                'stepKey': '', 'question': '', 'hint': '', 'progress': ''}
    if not state.get('started') and (settings.company_name or '').strip():
        # a teammate can't reconfigure a set-up workspace, so never send them
        # into a wizard they can't use — the frontend redirects on needed=True
        if getattr(user, 'role', '') not in ('owner', 'admin'):
            return {'needed': False, 'done': False, 'stepIndex': 0, 'stepCount': len(STEPS),
                    'stepKey': '', 'question': '', 'hint': '', 'progress': ''}
        return {
            'needed': True,
            'done': False,
            'stepIndex': 0,
            'stepCount': len(STEPS),
            'stepKey': 'existing',
            'question': _existing_question(settings),
            'hint': '"keep" or "change"',
            'progress': 'Workspace already set up',
        }
    step = min(int(state.get('step') or 0), len(STEPS) - 1)
    key, _req, question, hint = STEPS[step]
    return {
        'needed': True,
        'done': False,
        'stepIndex': step,
        'stepCount': len(STEPS),
        'stepKey': key,
        'question': question,
        'hint': hint,
        'progress': f'Setup step {step + 1} of {len(STEPS)} — {key.replace("_", " ")}',
    }


# ------------------------------------------------------------------
# Answer parsers — heuristics, no AI needed
# ------------------------------------------------------------------

def _clean_name(text):
    t = ' '.join(text.split())
    t = re.sub(r'^(hi|hello|hey|vanakkam)[,!.\s]+', '', t, flags=re.I)
    t = re.sub(r"^(i am|i'm|we are|we're|it's|its|my company(?:'s)? (?:name)? ?is|"
               r"our company(?:'s)? ?is|this is|iam|im)\s+", '', t, flags=re.I)
    t = re.sub(r'\s*(thanks|thank you|please)\s*$', '', t, flags=re.I)
    t = t.strip(' .!,-"\'')
    return t[:60]


def _parse_services(text):
    parts = re.split(r'[,;\n]|\band\b', text)
    items = []
    for part in parts:
        part = _clean_name(part)
        if part and len(part) > 1 and part.lower() not in SKIP_WORDS:
            items.append(part[:60])
    return items[:6]


def _parse_website(text):
    m = DOMAIN_RE.search(text)
    if m:
        domain = m.group(1).lower()
        return domain[4:] if domain.startswith('www.') else domain
    return ''


def _parse_target(text):
    t = text.lower()
    if re.search(r'agenc|partner|white[- ]label|studio|software (shop|house|company)|outsourc|collab|sub ?contract', t):
        return 'agency'
    if re.search(r'buyer|business|compan|client|customer|clinic|saas|e-?commerce|brand|shop|store', t):
        return 'buyer'
    return None


def _parse_countries(text):
    t = text.lower().strip()
    if any(w in t for w in WORLDWIDE_WORDS):
        return []
    from .scraper import REGIONS
    known = {r.lower(): r for r in REGIONS}
    found = []
    for token in re.split(r'[,;\n]|\band\b', t):
        token = token.strip(' .')
        if not token:
            continue
        country = COUNTRY_ALIASES.get(token) or known.get(token)
        if not country:  # partial match, e.g. "united kin"
            country = next((r for k, r in known.items() if k.startswith(token)), None)
        if country and country not in found:
            found.append(country)
    return found


def _looks_like_key(text):
    t = text.strip()
    return bool(re.match(r'^(sk-|AIza|ghp_|gsk_|xai-|rz-|gl-|[A-Za-z0-9_-]{28,})', t)) and ' ' not in t


def _extract_key(text):
    """The API key in an answer — the whole text when it is just a key, or the
    key-shaped token inside a sentence ("my key is sk-...").  '' when none."""
    t = text.strip()
    if _looks_like_key(t):
        return t
    m = _KEY_IN_TEXT_RE.search(t)
    return m.group(0) if m else ''


_GLM_KEY_RE = re.compile(r'^[A-Za-z0-9]{16,}\.[A-Za-z0-9]{6,}$')

SUPPORTED_PROVIDERS = ('Gemini', 'OpenAI', 'Zhipu (GLM)', 'DeepSeek', 'Groq',
                       'Mistral', 'Ollama')
_PROVIDER_DISPLAY = {
    'openai': 'OpenAI', 'glm': 'Zhipu (GLM)', 'zhipu': 'Zhipu (GLM)',
    'deepseek': 'DeepSeek', 'groq': 'Groq', 'mistral': 'Mistral',
    'gemini': 'Gemini', 'google': 'Gemini', 'ollama': 'Ollama',
}


def _provider_for_key(key):
    """Provider by key shape — '' when the shape is not recognised (never guess:
    the key is sent as a Bearer token to whichever host this names)."""
    if key.startswith('sk-ant-') or key.startswith('sk-or-'):
        return ''  # Anthropic (unsupported) / OpenRouter (unsupported)
    if key.startswith('gsk_'):
        return 'Groq'
    if key.startswith('AIza'):
        return 'Gemini'
    if key.startswith('sk-'):
        return 'OpenAI'
    if _GLM_KEY_RE.match(key):
        return 'Zhipu (GLM)'
    return ''


def _provider_from_name(text):
    """'mistral' / 'Google AI' -> display name of a supported provider, else ''."""
    from .ai import resolve_provider
    if not (text or '').strip():
        return ''
    name = resolve_provider(text)
    return _PROVIDER_DISPLAY.get(name, '') if name else ''


def _parse_mailbox(text):
    """'hello@x.com:appword' / 'hello@x.com appword' / 'hello@x.com / appword'."""
    m = EMAIL_RE.search(text)
    if not m:
        return '', ''
    email = m.group(0).lower()
    rest = text[m.end():].lstrip(' :/|-')
    # Gmail app passwords are pasted as 4 groups of 4 — keep them all, joined
    password = ''.join(rest.split())
    return email, password


def redact_for_history(text, step_key):
    """What the chat history may store for an answer: secrets pasted into the
    wizard never land in ChatMessage (GET /api/chat/ returns it forever)."""
    if step_key == 'ai_key' and _extract_key(text):
        return '🔒 API key (hidden)'
    if step_key == 'email':
        email, password = _parse_mailbox(text)
        if email and password:
            return f'🔒 {email}:••••••'
    # a secret pasted at the wrong step must not be stored raw either
    if _looks_like_key(text) or _KEY_IN_TEXT_RE.search(text):
        return '🔒 API key (hidden)'
    if _MAILBOX_PAIR_RE.search(text):
        email = EMAIL_RE.search(text).group(0).lower()
        return f'🔒 {email}:••••••'
    return text


# ------------------------------------------------------------------
# ICP step — freeform text (typed or uploaded file content)
# ------------------------------------------------------------------

def _extract_audience_targeting(services_text, audience_text):
    """Use AI to turn ("What do you sell?", "Who do you sell to?") into
    (industries, cities, countries, icp_mode)."""
    industries, cities, countries, icp_mode = [], [], [], 'buyer'
    try:
        from .ai import llm_available, llm_complete
        if llm_available():
            raw = llm_complete(
                f'WHAT THEY SELL:\n{services_text[:1000]}\n\n'
                f'WHO THEY SELL TO:\n{audience_text[:3000]}\n\n'
                f'Turn these into search targeting. Respond with ONLY minified JSON: '
                f'{{"industries":["..."],"cities":["..."],"countries":["..."],"icp_mode":"buyer|agency"}} — '
                f'"industries" are concrete business types to search (e.g. "dental clinic", "SaaS startup"); '
                f'"cities" are specific city names if mentioned; '
                f'"countries" use full country names (e.g. "United States", "United Kingdom", "India"); '
                f'"icp_mode" is "agency" only if they want to partner with agencies/dev shops, else "buyer". '
                f'Empty lists if not stated. No markdown.',
                system='You convert plain-language sales targeting into structured industries, cities, and countries.',
                timeout=45,
                temperature=0,
            ) or ''
            m = re.search(r'\{.*\}', raw.replace('```', ''), re.S)
            data = json.loads(m.group(0)) if m else {}
            industries = [str(i).strip()[:60] for i in (data.get('industries') or []) if str(i).strip()][:8]
            cities = [str(c).strip()[:60] for c in (data.get('cities') or []) if str(c).strip()][:8]
            countries = [str(c).strip() for c in (data.get('countries') or []) if str(c).strip()][:6]
            if str(data.get('icp_mode') or '').strip().lower() == 'agency':
                icp_mode = 'agency'
    except Exception:
        pass
    return industries, cities, countries, icp_mode


def _apply_audience(services_text, audience_text, settings):
    """Store audience notes and populate target_industries, target_cities, target_countries."""
    settings.icp_notes = audience_text.strip()[:6000]
    parsed_industries, parsed_cities, parsed_countries, icp_mode = _extract_audience_targeting(
        services_text, audience_text
    )

    # Heuristic fallbacks when AI is unavailable or returned partial results
    mapped_countries = []
    country_sources = parsed_countries or re.split(r'[,;\n]|\b(?:in|and|from|across)\b', audience_text, flags=re.I)
    for c in country_sources:
        for real in _parse_countries(c):
            if real not in mapped_countries:
                mapped_countries.append(real)
    if mapped_countries:
        settings.target_countries = ', '.join(mapped_countries)

    if not parsed_industries:
        parsed_industries = [
            p.strip()[:60]
            for p in re.split(r'[,;\n]|\bin\b|\band\b', audience_text, flags=re.I)
            if p.strip() and p.strip().lower() not in COUNTRY_ALIASES and len(p.strip()) > 2
        ][:4]

    if not parsed_industries:
        from .icp import infer_buyer_industries
        parsed_industries = infer_buyer_industries(settings)[:8]

    if parsed_industries:
        settings.target_industries = ', '.join(parsed_industries)
    if parsed_cities:
        settings.target_cities = ', '.join(parsed_cities)
    if icp_mode == 'agency' or _parse_target(audience_text) == 'agency':
        settings.icp_mode = 'agency'
    else:
        settings.icp_mode = 'buyer'

    settings.save(update_fields=[
        'icp_notes', 'target_countries', 'target_industries',
        'target_cities', 'icp_mode', 'updated_at',
    ])
    return parsed_industries, parsed_cities, mapped_countries


# ------------------------------------------------------------------
# The wizard turn — parse the current answer, apply, advance
# ------------------------------------------------------------------

def _question_message(step_index, prefix=''):
    key, _req, question, hint = STEPS[step_index]
    text = f'{prefix}{question}\n({hint})' if hint else f'{prefix}{question}'
    return text


def _finish(settings, user):
    """Wizard complete: snapshot the chat-set targeting as the active
    profile so one-click switching starts from a true picture."""
    _save_state(user, done=True)
    answers = _load_state(user).get('answers') or {}
    profile, _ = SearchProfile.objects.get_or_create(
        name='Setup — chat wizard',
        defaults={'description': 'Targeting configured in the first-login chat setup.'})
    profile.target_countries = settings.target_countries
    profile.target_industries = settings.target_industries
    profile.target_cities = settings.target_cities
    profile.icp_mode = settings.icp_mode or 'buyer'
    SearchProfile.objects.exclude(pk=profile.pk).update(is_active=False)
    profile.is_active = True
    profile.save()
    return (
        'You\'re all set! Here\'s what I\'ll search for:\n'
        f'• Businesses: {settings.target_industries or "matching buyers"}\n'
        f'• Cities: {settings.target_cities or "any"}\n'
        f'• Country: {settings.target_countries or "worldwide"}\n\n'
        'Click "Find new customers" or tell me "find new customers" whenever you\'re ready to start. '
        'You can also set how often to search in Settings → How often to search.'
    )


def onboarding_reply(text, user, settings=None):
    """Handle one user message while the wizard is active for THIS user.
    Returns the bot's reply (never raises — any parse failure re-asks)."""
    settings = settings or AppSettings.load()
    if not is_privileged(user):   # defence in depth: never write settings for a member
        _save_state(user, done=True, kept_existing=True)
        return ('Setup is done by the workspace owner (Settings). You can ask me about leads and emails.')
    state = _load_state(user)
    answers = dict(state.get('answers') or {})
    step = min(int(state.get('step') or 0), len(STEPS) - 1)
    key = STEPS[step][0]
    lowered = text.strip().lower()

    # global escape hatch works at every step
    if re.search(r'\bskip\b.*\bsetup\b|skip\b.*(setup|wizard)|not now|do this later|cancel setup', lowered):
        _save_state(user, done=True, skipped=True)
        return ('No problem — setup skipped. Everything is also configurable in Settings, '
                'and I\'m here in chat whenever you need me.')

    if not state.get('started') and (settings.company_name or '').strip():
        # only the workspace owner/admin may re-run the wizard over a configured
        # workspace; everyone else gets it read-only and is never asked again
        if getattr(user, 'role', '') not in ('owner', 'admin'):
            _save_state(user, done=True, kept_existing=True)
            return ('This workspace is already set up by the owner, so you can just start '
                    'using it — ask me about leads, or say "find new customers". The owner can '
                    'change the setup any time in Settings.')
        answer = re.sub(r'[\s.!]+$', '', lowered)
        if KEEP_RE.match(answer):
            _save_state(user, done=True, kept_existing=True)
            return ('Great — keeping the existing setup as is. Ask me anything about your '
                    'leads, or say "find new customers" to start.')
        if CHANGE_RE.match(answer):
            _save_state(user, started=True, step=0)
            return _question_message(0)
        return _existing_question(settings)

    if not state.get('started'):
        _save_state(user, started=True)

    # ---------------- per-step parsing ----------------
    if key == 'services':
        if re.match(r'^\s*(hi|hello|hey|vanakkam)\b', lowered) and len(text.split()) <= 2:
            return _question_message(0, prefix='Hi! ')
        services = _parse_services(text)
        if not services:
            return 'Tell me what you sell — e.g. "web design and SEO for local businesses".'
        settings.services = services
        settings.company_description = text.strip()[:2000]
        settings.save(update_fields=['services', 'company_description', 'updated_at'])
        answers['services'] = services
        answers['services_raw'] = text.strip()
        _save_state(user, step=1, answers=answers)
        return _question_message(1, prefix='Got it! ')

    if key == 'audience':
        if len(text.strip()) < 3:
            return 'Tell me who you sell to — e.g. "dental clinics in Austin, Texas" or "SaaS startups in the UK".'
        services_raw = answers.get('services_raw') or ', '.join(settings.services or [])
        _apply_audience(services_raw, text, settings)
        answers['audience'] = text.strip()
        _save_state(user, step=len(STEPS), answers=answers)
        return _finish(settings, user)

    # unreachable guard
    _save_state(user, done=True)
    return _finish(settings, user)
