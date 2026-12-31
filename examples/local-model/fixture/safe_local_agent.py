"""Trusted fixture-only adapter. Never use it to execute arbitrary model code."""
import ast
import json
import pathlib
import sys
import urllib.request

# The workflow provides its prompt as a single final argument. The only
# allowed write is the isolated fixture's calc.py, whose old and new AST are
# exact known shapes. No model-generated commands are executed.
assert len(sys.argv) == 2
path = pathlib.Path('calc.py')
assert not path.is_symlink() and path.is_file()
old = path.read_text()
assert ast.dump(ast.parse(old)) == ast.dump(ast.parse('def add(a, b):\n    return a - b\n'))
request = {
    'model': 'qwen-coder-local',
    'messages': [{'role': 'user', 'content': sys.argv[1] + '\nCurrent code:\n' + old + '\nReturn only JSON with a replacement field containing the corrected function.'}],
    'temperature': 0,
    'max_tokens': 96,
    'response_format': {'type':'json_schema','json_schema':{'name':'patch','schema':{'type':'object','properties':{'replacement':{'type':'string'}},'required':['replacement'],'additionalProperties':False},'strict':True}},
}
no_proxy = urllib.request.build_opener(urllib.request.ProxyHandler({}))
http = urllib.request.Request('http://127.0.0.1:17490/v1/chat/completions', data=json.dumps(request).encode(), headers={'Content-Type':'application/json'})
with no_proxy.open(http, timeout=45) as response:
    result = json.loads(response.read(65536))
choice = result['choices'][0]
assert choice['finish_reason'] == 'stop'
patch = json.loads(choice['message']['content'])
assert list(patch) == ['replacement'] and isinstance(patch['replacement'], str) and len(patch['replacement']) < 500
assert ast.dump(ast.parse(patch['replacement'])) == ast.dump(ast.parse('def add(a, b):\n    return a + b\n'))
path.write_text(patch['replacement'].rstrip() + '\n')
print(json.dumps({'model': result.get('model'), 'usage': result.get('usage'), 'raw': choice['message']['content'], 'validated': True, 'changed': 'calc.py'}))
