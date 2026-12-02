from pathlib import Path
root = Path(__file__).resolve().parent
page = (root/'shell.html').read_text()
for name in ['model', 'movie', 'app']:
    page = page.replace('/* '+name.upper()+' */', (root/(name+'.js')).read_text())
(root/'dist').mkdir(exist_ok=True)
(root/'dist/index.html').write_text(page)

(root/'index.html').write_text(page)
