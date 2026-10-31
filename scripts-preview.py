from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
from urllib.parse import urlsplit,parse_qs
import os,json
class Handler(SimpleHTTPRequestHandler):
 def __init__(self,*args,**kwargs):super().__init__(*args,directory='dist',**kwargs)
 def do_GET(self):
  parsed=urlsplit(self.path);path=parsed.path
  fixture=os.environ.get('MEEPLE_TEST_SESSION')
  if fixture and path=='/api/arena':
   s=json.loads(Path(fixture).read_text());body=s if 'session' in parse_qs(parsed.query) else {'schema':1,'status':'ready','sessions':[{'id':s['id'],'date':s['dateLabel'],'symbol':s['underlying'],'name':s['name'],'dataSource':'recorded'}]}
   self.send_response(200);self.send_header('Content-Type','application/json');self.end_headers();self.wfile.write(json.dumps(body).encode());return
  if path!='/' and not Path('dist'+path).suffix and Path('dist'+path+'.html').exists():self.path=path+'.html'
  super().do_GET()
 def log_message(self,*args):pass
ThreadingHTTPServer(('127.0.0.1',int(os.environ.get('MEEPLE_PREVIEW_PORT','4173'))),Handler).serve_forever()
