"""Offline attachment extraction. Reads one supplied file; no model/API uploads."""
import base64, io, json, os, re, subprocess, sys, tempfile
from pathlib import Path

def ocr(image, helper):
    from PIL import Image, ImageOps
    image=ImageOps.exif_transpose(image).convert('RGB')
    image.thumbnail((2400,2400))
    with tempfile.TemporaryDirectory(prefix='atelier-ocr-') as tmp:
        p=Path(tmp)/'image.png';image.save(p)
        r=subprocess.run(['powershell.exe','-NoLogo','-NoProfile','-NonInteractive','-File',str(helper),'-ImagePath',str(p)],capture_output=True,timeout=45,creationflags=subprocess.CREATE_NO_WINDOW)
        if r.returncode: raise RuntimeError('Windows OCR failed or is unavailable.')
        return json.loads(r.stdout.decode('utf-8-sig'))

def speech(file, model_path):
    from faster_whisper import WhisperModel
    # A fixed local path avoids accidental downloads, API keys or GPU contention.
    if not (Path(model_path)/'model.bin').exists():raise RuntimeError('Local Whisper model is not installed.')
    model=WhisperModel(str(model_path),device='cpu',compute_type='int8',cpu_threads=2,num_workers=1,local_files_only=True)
    segments,info=model.transcribe(str(file),beam_size=1,vad_filter=True,condition_on_previous_text=False)
    text=[]
    for s in segments:
        text.append('[%.1fs - %.1fs] %s'%(s.start,s.end,s.text.strip()))
        if sum(len(x) for x in text)>180000:break
    return {'text':'\n'.join(text),'language':info.language,'duration':info.duration}

def run(req):
    file=Path(req['file']);kind=req['kind'];helper=Path(req['ocrHelper']);model=req['modelPath']
    result={'text':'','notes':[],'images':[]}
    if kind=='image':
        from PIL import Image
        with Image.open(file) as image:
            result['width'],result['height']=image.size
            if image.width*image.height>80000000:raise RuntimeError('Image dimensions exceed 80 megapixels.')
            image=image.convert('RGB');image.thumbnail((2000,2000))
            b=io.BytesIO();image.save(b,format='JPEG',quality=86)
            result['images']=[{'mime':'image/jpeg','data':base64.b64encode(b.getvalue()).decode()}]
            try:result['text']=ocr(image,helper)['text']
            except Exception as e:result['notes'].append(str(e))
        result['notes'].append('SQL receives extracted OCR text only, not visual understanding of the image. OCR may miss handwriting, layout or non-English text.')
    elif kind=='pdf':
        import pymupdf
        document=pymupdf.open(file)
        if document.is_encrypted:raise RuntimeError('PDF requires a password; attach an unlocked copy.')
        texts=[]
        for i in range(min(len(document),100)):
            page=document[i];text=page.get_text()
            if len(text.strip())<15 and i<5:
                pix=page.get_pixmap(matrix=pymupdf.Matrix(1.5,1.5));from PIL import Image
                try:text=ocr(Image.open(io.BytesIO(pix.tobytes('png'))),helper)['text']
                except Exception as e:result['notes'].append(str(e))
            texts.append('Page %d:\n%s'%(i+1,text))
            if sum(len(x) for x in texts)>220000:break
        result['text']='\n\n'.join(texts);result['pages']=len(document)
        if len(document)>len(texts):result['notes'].append('Only the first %d pages were extracted.'%len(texts))
        document.close()
    elif kind in ('audio','video'):
        import av
        with av.open(str(file)) as container:
            duration=(container.duration or 0)/1000000
            has_audio=bool(container.streams.audio);has_video=bool(container.streams.video)
        result['duration']=duration
        if duration>3600:raise RuntimeError('Media exceeds the one-hour local extraction limit; split it before attaching.')
        if has_audio:
            try:
                transcription=speech(file,model);result['text']='Speech transcript ('+transcription['language']+'):\n'+transcription['text']
                if not transcription['text'].strip():result['notes'].append('No speech detected; background sounds were not interpreted.')
            except Exception as e:result['notes'].append(str(e))
        if kind=='video' and has_video:
            import imageio_ffmpeg
            # Representative frames; retain time labels and never claim to read all frames.
            with tempfile.TemporaryDirectory(prefix='atelier-frames-') as tmp:
                for i,fraction in enumerate((0,.25,.5,.75)):
                    moment=max(0,duration*fraction);target=Path(tmp)/('frame-%d.jpg'%i)
                    p=subprocess.run([imageio_ffmpeg.get_ffmpeg_exe(),'-v','error','-ss',str(moment),'-i',str(file),'-frames:v','1','-vf','scale=1280:720:force_original_aspect_ratio=decrease','-y',str(target)],capture_output=True,timeout=40,creationflags=subprocess.CREATE_NO_WINDOW)
                    if p.returncode or not target.exists():continue
                    from PIL import Image
                    with Image.open(target) as image:
                        try:frame_text=ocr(image,helper)['text']
                        except Exception:frame_text=''
                    result['images'].append({'mime':'image/jpeg','data':base64.b64encode(target.read_bytes()).decode(),'time':moment})
                    if frame_text:result['text']+='\nFrame %.1fs OCR:\n%s'%(moment,frame_text)
            result['notes'].append('Only four representative frames were sampled. SQL receives their OCR and the speech transcript; visual action and all other frames are not analyzed.')
        if not has_audio:result['notes'].append('This media has no audio stream.')
    else:raise RuntimeError('Unknown media task.')
    return result

if __name__=='__main__':
    try:print(json.dumps(run(json.loads(sys.stdin.read())),ensure_ascii=True))
    except Exception as e:print(json.dumps({'text':'','images':[],'notes':[str(e)],'failed':True},ensure_ascii=True))
