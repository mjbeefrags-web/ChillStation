from django import template

register = template.Library()


@register.filter
def mmss(seconds):
    """213.4 -> '3:33'"""
    try:
        seconds = int(round(float(seconds)))
    except (TypeError, ValueError):
        return ""
    if seconds <= 0:
        return ""
    hours, rest = divmod(seconds, 3600)
    minutes, secs = divmod(rest, 60)
    return f"{hours}:{minutes:02d}:{secs:02d}" if hours else f"{minutes}:{secs:02d}"


@register.filter
def runtime(seconds):
    """Total length in words: '47 min', '1 hr 12 min'."""
    try:
        minutes = int(round(float(seconds) / 60))
    except (TypeError, ValueError):
        return ""
    if minutes <= 0:
        return ""
    hours, minutes = divmod(minutes, 60)
    return f"{hours} hr {minutes} min" if hours else f"{minutes} min"


@register.simple_tag
def asset(path):
    """Static URL with the file's modified time attached, so browsers never
    pair new pages with a cached old stylesheet or script."""
    import os

    from django.contrib.staticfiles import finders
    from django.templatetags.static import static

    found = finders.find(path)
    version = int(os.path.getmtime(found)) if found else 0
    return f"{static(path)}?v={version}"
