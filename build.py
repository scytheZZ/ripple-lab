from pathlib import Path
root = Path(__file__).resolve().parent
page = (root/'shell.html').read_text(encoding='utf-8')
for name in ['model', 'movie', 'camera', 'app']:
    page = page.replace('/* '+name.upper()+' */', (root/(name+'.js')).read_text(encoding='utf-8'))
(root/'dist').mkdir(exist_ok=True)
(root/'dist/index.html').write_text(page, encoding='utf-8', newline='\n')

(root/'index.html').write_text(page, encoding='utf-8', newline='\n')

