import argparse, json, pathlib, importlib.util, sys

def probe():
    return {'python':sys.version.split()[0], 'modules':{name:bool(importlib.util.find_spec(module)) for name,module in [('python-pptx','pptx'),('python-docx','docx'),('PyMuPDF','fitz'),('Pillow','PIL')]}}

def inspect(file):
    suffix=file.suffix.lower(); issues=[]
    if suffix=='.pptx':
        from pptx import Presentation
        from pptx.enum.shapes import MSO_SHAPE_TYPE
        prs=Presentation(str(file)); pages=[]; fonts=set(); colors=set()
        for i,slide in enumerate(prs.slides,1):
            texts=[]; images=0; shapes=[]; pageissues=[]
            for shape in slide.shapes:
                if shape.shape_type==MSO_SHAPE_TYPE.PICTURE: images+=1
                if hasattr(shape,'left') and (shape.left<0 or shape.top<0 or shape.left+shape.width>prs.slide_width+9144 or shape.top+shape.height>prs.slide_height+9144):
                    pageissues.append({'code':'outside_canvas','shape':shape.name,'severity':'warning'})
                if not shape.has_text_frame:continue
                text=shape.text_frame.text; texts.append(text)
                for paragraph in shape.text_frame.paragraphs:
                    for run in paragraph.runs:
                        if not run.text.strip():continue
                        if run.font.name:fonts.add(run.font.name)
                        if run.font.size and run.font.size.pt<14:pageissues.append({'code':'small_text','points':round(run.font.size.pt,1),'shape':shape.name,'severity':'warning'})
                        try:
                            if run.font.color.rgb:colors.add(str(run.font.color.rgb))
                        except (AttributeError,TypeError):pass
                shapes.append({'name':shape.name,'characters':len(text),'boundsInches':[round(float(x)/914400,3) for x in [shape.left,shape.top,shape.width,shape.height]]})
            chars=sum(len(t) for t in texts)
            if chars>1100:pageissues.append({'code':'dense_slide','characters':chars,'severity':'warning'})
            if not texts and images==0:pageissues.append({'code':'possibly_blank','severity':'warning'})
            pages.append({'page':i,'text':'\n'.join(texts)[:1800],'characters':chars,'images':images,'textShapes':shapes[:40],'issues':pageissues[:30]})
            issues.extend({'page':i,**issue} for issue in pageissues)
        if len(fonts)>4:issues.append({'code':'many_typefaces','fonts':sorted(fonts),'severity':'warning'})
        return {'format':'pptx','pageCount':len(pages),'canvasInches':[round(prs.slide_width/914400,3),round(prs.slide_height/914400,3)],'fonts':sorted(fonts),'colors':sorted(colors)[:30],'pages':pages[:100],'issues':issues[:200],'scope':'OOXML structure and heuristics; rendered pages still need visual review. Text overflow and aesthetics cannot be certified from structure alone.'}
    if suffix=='.docx':
        from docx import Document
        doc=Document(str(file));texts=[p.text for p in doc.paragraphs if p.text.strip()];fonts=sorted({r.font.name for p in doc.paragraphs for r in p.runs if r.font.name})
        return {'format':'docx','paragraphs':len(texts),'tables':len(doc.tables),'sections':len(doc.sections),'text':'\n'.join(texts)[:10000],'fonts':fonts,'issues':issues,'scope':'Document structure; pagination and text clipping require rendered-page review.'}
    if suffix=='.pdf':
        import fitz
        with fitz.open(str(file)) as doc:
            return {'format':'pdf','pageCount':len(doc),'pages':[{'page':i+1,'text':page.get_text()[:1800],'width':page.rect.width,'height':page.rect.height} for i,page in enumerate(doc) if i<100],'issues':issues,'scope':'PDF page content; rendered pages still need visual review.'}
    raise ValueError('Only PPTX, DOCX and PDF support structural inspection.')

def render_pdf(file,dest,maximum):
    import fitz
    dest.mkdir(parents=True,exist_ok=True)
    with fitz.open(str(file)) as doc:
        paths=[]
        for i in range(min(len(doc),maximum)):
            page=doc.load_page(i);scale=min(1.5,1400/max(page.rect.width,page.rect.height));pix=page.get_pixmap(matrix=fitz.Matrix(scale,scale),alpha=False);target=dest/f'page-{i+1:03}.png';pix.save(str(target));paths.append(target.name)
        return {'pageCount':len(doc),'renderedCount':len(paths),'images':paths,'partial':len(paths)<len(doc),'renderer':'PyMuPDF'}

p=argparse.ArgumentParser();p.add_argument('action',choices=['probe','inspect','render-pdf']);p.add_argument('--file');p.add_argument('--dest');p.add_argument('--max-pages',type=int,default=12);args=p.parse_args()
try:
    if args.action=='probe':result=probe()
    elif args.action=='inspect':result=inspect(pathlib.Path(args.file))
    else:result=render_pdf(pathlib.Path(args.file),pathlib.Path(args.dest),max(1,min(100,args.max_pages)))
    print(json.dumps(result,ensure_ascii=True))
except Exception as error:
    print(json.dumps({'error':type(error).__name__+': '+str(error)},ensure_ascii=True));sys.exit(1)
