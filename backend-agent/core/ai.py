"""
LLM helper — OpenAI-compatible chat completions.

Works with any provider that speaks the /chat/completions dialect
(OpenAI, GLM/Zhipu, DeepSeek, Groq, local Ollama, …).  Everything
degrades gracefully: with no key configured, callers get None and
fall back to built-in templates.
"""

import logging
import os
import time

import requests

from .models import AppSettings

log = logging.getLogger(__name__)

PROVIDER_BASE_URLS = {
    'openai': 'https://api.openai.com/v1',
    'glm': 'https://open.bigmodel.cn/api/paas/v4',
    'zhipu': 'https://open.bigmodel.cn/api/paas/v4',
    'deepseek': 'https://api.deepseek.com/v1',
    'groq': 'https://api.groq.com/openai/v1',
    'mistral': 'https://api.mistral.ai/v1',
    # Gemini's OpenAI-compatible dialect ('gemini' and 'Google AI' both match)
    'gemini': 'https://generativelanguage.googleapis.com/v1beta/openai',
    'google': 'https://generativelanguage.googleapis.com/v1beta/openai',
    'ollama': 'http://localhost:11434/v1',
}

DEFAULT_MODELS = {
    'openai': 'gpt-4o-mini',
    'glm': 'glm-4-flash',
    'zhipu': 'glm-4-flash',
    'deepseek': 'deepseek-chat',
    'groq': 'llama-3.3-70b-versatile',
    'mistral': 'mistral-small-latest',
    # free-tier Gemini throttles the bigger flash/pro tiers; the lite alias is the reliable default
    'gemini': 'gemini-flash-lite-latest',
    'google': 'gemini-flash-lite-latest',
    'ollama': 'llama3.1',
}

# Model-id prefixes each provider serves; an empty tuple = hosts many families,
# so accept whatever is configured.
MODEL_FAMILIES = {
    'openai': ('gpt-', 'o1', 'o3', 'o4', 'chatgpt'),
    'glm': ('glm',), 'zhipu': ('glm',),
    'deepseek': ('deepseek',),
    'mistral': ('mistral', 'open-mistral', 'codestral', 'ministral', 'pixtral'),
    'gemini': ('gemini',), 'google': ('gemini',),
    'groq': (), 'ollama': (),   # host many families — accept whatever is set
}


def resolve_provider(provider):
    """Free-text provider name (e.g. 'Google AI') → known provider key; None when
    we don't know where it lives (never fall back to OpenAI — that would send
    someone else's key there). Blank means the default, OpenAI."""
    key = (provider or '').strip().lower()
    if not key:
        return 'openai'
    for name in PROVIDER_BASE_URLS:
        if name in key:
            return name
    return None


def model_for(provider, requested):
    """The agent's configured model when it belongs to this provider, else
    the provider default (a GLM id sent to Gemini fails every call)."""
    requested = (requested or '').strip()
    families = MODEL_FAMILIES.get(provider, ())
    if requested and (not families or requested.lower().startswith(families)):
        return requested
    return DEFAULT_MODELS[provider]


def provider_base_url(provider):
    return PROVIDER_BASE_URLS[resolve_provider(provider) or 'openai']


def builtin_ai_config():
    """Server-level built-in AI (provider, key) from env, used when a workspace
    has not pasted its own key."""
    key = (os.environ.get('BUILTIN_AI_KEY') or '').strip()
    if key:
        provider = (os.environ.get('BUILTIN_AI_PROVIDER') or 'gemini').strip() or 'gemini'
        return resolve_provider(provider), key
    for env_name, prov in (('GEMINI_API_KEY', 'gemini'), ('OPENAI_API_KEY', 'openai')):
        val = (os.environ.get(env_name) or '').strip()
        if val:
            return prov, val
    ai_key = (os.environ.get('AI_KEY') or '').strip()
    if ai_key:
        ai_prov = (os.environ.get('AI_PROVIDER') or ('gemini' if ai_key.startswith('AIza') else 'openai')).strip()
        return resolve_provider(ai_prov), ai_key
    return None, ''


def has_builtin_ai():
    """True when the server has a built-in AI key configured."""
    prov, key = builtin_ai_config()
    return bool(prov and key)


def _effective_ai_config(settings=None):
    """Return (provider_key, api_key) for this workspace.

    A company's own key replaces the built-in server key when set; otherwise
    the server's built-in key is used if present.
    """
    settings = settings or AppSettings.load()
    own_key = (settings.ai_key or '').strip()
    if own_key:
        provider = resolve_provider(settings.ai_provider)
        return provider, own_key
    return builtin_ai_config()


def llm_available():
    """True when either the workspace has its own valid key or the server
    provides a built-in AI key."""
    provider, key = _effective_ai_config()
    return bool(key) and provider is not None


def llm_complete(prompt, system='', model='', timeout=45, temperature=0.7, history=None):
    """One chat completion. Returns the text, or None when unavailable/failed.
    Vetting/classification callers should pass temperature=0 so verdicts are
    deterministic instead of creative."""
    settings = AppSettings.load()
    provider, api_key = _effective_ai_config(settings)
    if not api_key:
        return None
    if provider is None:
        log.warning('Unsupported AI provider %r — AI disabled', settings.ai_provider)
        return None
    base = PROVIDER_BASE_URLS[provider]
    messages = [{'role': 'system', 'content': system}] if system else []
    if history:
        for msg in history:
            role = 'assistant' if msg.get('role') in ('ai', 'assistant') else 'user'
            content = (msg.get('content') or '').strip()
            if content:
                messages.append({'role': role, 'content': content})
    messages.append({'role': 'user', 'content': prompt})
    body = {
        'model': model_for(provider, model),
        'messages': messages,
        'temperature': temperature,
        'max_tokens': 700,
    }
    # Gemini's free tier intermittently answers 429/503 under load — retry once.
    for attempt in (1, 2):
        try:
            resp = requests.post(
                f'{base}/chat/completions',
                headers={'Authorization': f'Bearer {api_key}',
                         'Content-Type': 'application/json'},
                json=body,
                timeout=timeout,
            )
            if resp.status_code in (429, 503) and attempt == 1:
                time.sleep(2)
                continue
            resp.raise_for_status()
            data = resp.json()
            return (data['choices'][0]['message']['content'] or '').strip()
        except Exception as exc:
            log.warning('LLM call failed (%s): %s', base, exc)
            return None
    log.warning('LLM call failed (%s): still throttled after retry', base)
    return None
