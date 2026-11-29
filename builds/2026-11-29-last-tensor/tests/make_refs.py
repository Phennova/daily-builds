"""Generate reference renders with the real Python jinja2, configured like Hugging Face transformers'
apply_chat_template (trim_blocks, lstrip_blocks, loopcontrols, immutable sandbox, tojson ensure_ascii=False).
Run:  python tests/make_refs.py   (needs jinja2; output tests/refs.json is committed so node tests need nothing)."""
import json, os, datetime
import jinja2
from jinja2.sandbox import ImmutableSandboxedEnvironment

HERE = os.path.dirname(os.path.abspath(__file__))
NOW = datetime.datetime(2026, 11, 29, 9, 30)


def raise_exception(msg):
    raise jinja2.exceptions.TemplateError(msg)


def tojson(x, ensure_ascii=False, indent=None, separators=None, sort_keys=False):
    return json.dumps(x, ensure_ascii=ensure_ascii, indent=indent, separators=separators, sort_keys=sort_keys)


def env():
    e = ImmutableSandboxedEnvironment(trim_blocks=True, lstrip_blocks=True, extensions=['jinja2.ext.loopcontrols'])
    e.filters['tojson'] = tojson
    e.globals['raise_exception'] = raise_exception
    e.globals['strftime_now'] = lambda fmt: NOW.strftime(fmt)
    return e


def render(src, ctx):
    try:
        return {'ok': env().from_string(src).render(**ctx)}
    except Exception as ex:  # record the failure class; node only checks that it fails too
        return {'error': type(ex).__name__ + ': ' + str(ex)}


TOOLS = [{"type": "function", "function": {"name": "get_weather", "description": "Get the weather for a city",
          "parameters": {"type": "object", "properties": {"city": {"type": "string"}}, "required": ["city"]}}}]
CONVS = {
    'single': [{"role": "user", "content": "Hello! What is 2+2?"}],
    'system': [{"role": "system", "content": "You are terse."}, {"role": "user", "content": "Hi"},
               {"role": "assistant", "content": "Hello."}, {"role": "user", "content": "Name a planet."}],
    'think': [{"role": "user", "content": "Q1"}, {"role": "assistant", "content": "<think>\nhmm\n</think>\n\nA1"},
              {"role": "user", "content": "Q2 ünïcødé"}],
}

out = {'templates': [], 'snippets': []}
tdir = os.path.join(HERE, 'templates')
for fn in sorted(os.listdir(tdir)):
    if not fn.endswith('.jinja'):
        continue
    name = fn[:-6]
    src = open(os.path.join(tdir, fn), encoding='utf-8').read()
    toks = json.load(open(os.path.join(tdir, name + '.tokens.json'), encoding='utf-8'))
    for cname, msgs in CONVS.items():
        for tools in (None, TOOLS):
            ctx = {'messages': msgs, 'add_generation_prompt': True, 'bos_token': toks['bos'], 'eos_token': toks['eos']}
            if tools:
                ctx['tools'] = tools
            r = render(src, ctx)
            out['templates'].append({'template': name, 'conv': cname, 'tools': bool(tools), 'ctx': ctx, **r})

SNIPPETS = [
    ("{{ 'a' ~ 1 ~ none ~ true }}", {}),
    ("{{ [1, 'b', none, true] }}|{{ {'k': 'v', 'n': 2} }}", {}),
    ("{% for x in xs %}{{ loop.index }}{{ x }}{% if not loop.last %},{% endif %}{% endfor %}", {"xs": ["a", "b", "c"]}),
    ("{% for x in xs if x > 1 %}{{ x }}{{ loop.length }}{% else %}empty{% endfor %}", {"xs": [1, 2, 3]}),
    ("{% for x in [] %}x{% else %}empty{% endfor %}", {}),
    ("{{ xs[::-1] }}{{ xs[1:] }}{{ xs[-1] }}{{ 'hello'[1:4] }}{{ 'hello'[::-2] }}", {"xs": [1, 2, 3]}),
    ("{%- set ns = namespace(n=0) -%}{% for i in range(5) %}{% set ns.n = ns.n + i %}{% endfor %}{{ ns.n }}", {}),
    ("{% set n = 0 %}{% for i in range(3) %}{% set n = n + 1 %}{% endfor %}{{ n }}", {}),
    ("  {% if true %}\n    yes\n  {% endif %}\nend\n", {}),
    ("a\n  {%- if true -%}\n   b   \n  {%- endif -%}\n  c", {}),
    ("{{ ' x '|trim }}|{{ 'AbC'|lower }}|{{ 'abc'|upper }}|{{ [3,1,2]|sort|join(',') }}|{{ 'a,b'.split(',') }}", {}),
    ("{{ m.content.split('</think>')[-1].lstrip('\\n') }}", {"m": {"content": "<think>x</think>\n\nanswer"}}),
    ("{{ x is defined }}{{ y is defined }}{{ none is none }}{{ 'a' is string }}{{ 3 is number }}{{ d is mapping }}{{ l is iterable }}", {"x": 1, "d": {}, "l": []}),
    ("{{ d|tojson }}|{{ d|tojson(indent=2) }}|{{ 'ü'|tojson }}", {"d": {"a": [1, 2, {"b": None}], "c": True}}),
    ("{% macro greet(name, punct='!') %}Hi {{ name }}{{ punct }}{% endmacro %}{{ greet('Ann') }} {{ greet('Bo', '?') }}", {}),
    ("{{ 7 // 2 }} {{ -7 // 2 }} {{ 7 % 3 }} {{ -7 % 3 }} {{ 2 ** 10 }}", {}),
    ("{{ 'x' if false else 'y' }}{{ 'z' if true }}", {}),
    ("{% for k, v in d.items() %}{{ k }}={{ v }};{% endfor %}", {"d": {"a": 1, "b": 2}}),
    ("{{ users|map(attribute='name')|join(', ') }}|{{ users|selectattr('admin')|list|length }}|{{ users|rejectattr('admin')|map(attribute='name')|first }}", {"users": [{"name": "a", "admin": True}, {"name": "b", "admin": False}]}),
    ("{{ messages|length - 1 }}{{ not 'a' in 'abc' }}{{ 'a' not in 'abc' }}", {"messages": [1, 2, 3]}),
    ("{% for i in range(10) %}{% if i == 2 %}{% continue %}{% endif %}{% if i == 5 %}{% break %}{% endif %}{{ i }}{% endfor %}", {}),
    ("{%- if x -%}\n  A\n{%- elif y -%}\n  B\n{%- else -%}\n  C\n{%- endif -%}", {"x": False, "y": True}),
    ("{{ raise_exception('nope') }}", {}),
    ("{{ ''.__class__ }}", {}),
    ("{{ undefined_thing.attr }}", {}),
    ("{{ strftime_now('%d %b %Y') }}|{{ strftime_now('%Y-%m-%d %A') }}", {}),
    ("{% set x %}inner {{ 1 + 1 }}{% endset %}[{{ x }}]", {}),
    ("{{ \"it's\" }}{{ ['it\\'s', 'a\"b'] }}", {}),
    ("{{ 'ab' * 3 }}{{ [1] + [2] }}{{ 1.5 + 1 }}{{ 10 / 4 }}", {}),
    ("{{ 'hello world'.title() }}|{{ 'hello'.replace('l', 'L') }}|{{ 'a  b c'.split() }}|{{ '  x'.rstrip() }}|{{ 'xxaxx'.strip('x') }}", {}),
    ("{{ d.get('a') }}{{ d.get('zz', 'def') }}{{ d['a'] }}{{ d.a }}{{ d.missing is defined }}", {"d": {"a": 5}}),
    ("{{ x|default('dflt') }}{{ ''|default('e', true) }}{{ none|string }}", {}),
    ("{%- for m in msgs -%}{%- if (m.role == 'user') != (loop.index0 % 2 == 0) -%}bad{%- endif -%}{{ m.role[0] }}{%- endfor -%}", {"msgs": [{"role": "user"}, {"role": "assistant"}]}),
    ("{{ text|indent(2) }}|{{ text|indent(2, true) }}", {"text": "a\nb\n\nc"}),
    ("{# comment #}x{#- trim -#}  y", {}),
    ("{% raw %}{{ not rendered }}{% endraw %}", {}),
    ("{{ (1, 2) }}{{ [1, 2] == [1, 2] }}{{ {'a': 1} == {'a': 1} }}{{ 1 == true }}", {}),
    ("{{ 'a' < 'b' }}{{ 3 > 2 > 1 }}{{ 1 < 2 < 1 }}", {}),
    ("{{ [1,2,3]|reverse|list }}{{ 'abc'|reverse }}{{ [1,2,2,3]|unique|list }}{{ [1,5,3]|max }}", {}),
    ("{%- set tools = tools if tools is defined else none -%}{{ tools is none }}", {}),
    ("{% if messages[0]['role'] == 'system' %}{% set loop_messages = messages[1:] %}{% else %}{% set loop_messages = messages %}{% endif %}{{ loop_messages|length }}", {"messages": [{"role": "system"}, {"role": "user"}]}),
]
for src, ctx in SNIPPETS:
    out['snippets'].append({'src': src, 'ctx': ctx, **render(src, ctx)})

json.dump(out, open(os.path.join(HERE, 'refs.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print('templates:', len(out['templates']), 'snippets:', len(out['snippets']))
