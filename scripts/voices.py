"""Bake English dialogue and 25 Hz facial animation cues with a local Kokoro model.

Usage: python scripts/voices.py /path/to/kokoro-int8-multi-lang-v1_0
Requires sherpa-onnx, soundfile (libsndfile with MP3), NumPy and Node.js.
Only the resulting voice clips and compact cues are needed by the game.
"""
import argparse
import base64
import hashlib
import json
from pathlib import Path
import subprocess
import numpy as np
import soundfile as sf

ROOT=Path(__file__).resolve().parents[1]
# Model voice ID, delivery tempo, playback pitch for the four fictional roles.
CAST={'Mother':(3,.96,1.), 'Father':(16,.94,.96),
      'Toto':(18,.97,1.21), 'Joel':(10,1.03,1.10)}

def cues(samples,rate):
    frames=[]
    n=max(256,round(rate*.045))
    freq=np.fft.rfftfreq(n,1/rate)
    window=np.hanning(n)
    padded=np.pad(samples,(n//2,n))
    rms=[]
    for start in range(0,len(samples),round(rate/25)):
        chunk=padded[start:start+n]
        power=np.abs(np.fft.rfft(chunk*window))**2
        bands=[power[(freq>=lo)&(freq<hi)].sum() for lo,hi in [(250,850),(850,1700),(1700,3600),(3600,8000)]]
        low,mid,high,hiss=bands/(np.sum(bands)+1e-12)
        rms.append(np.sqrt(np.mean(chunk**2)))
        frames.append([.30+.65*low+.22*mid,.85*mid+.33*low-.52*high,1.25*high+.38*hiss])
    energy=np.array(rms)
    gate=np.clip((energy-.006)/max(.02,np.percentile(energy,78)-.006),0,1)**.53
    values=np.clip(np.array(frames)*gate[:,None],0,1)
    return base64.b64encode(np.rint(values*255).astype('uint8').tobytes()).decode()

def main():
    import sherpa_onnx
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('model',type=Path)
    parser.add_argument('--force',action='store_true',help='Regenerate existing performances.')
    args=parser.parse_args()
    d=args.model
    output=ROOT/'client/public/voices'
    output.mkdir(parents=True,exist_ok=True)
    bankfile=ROOT/'client/src/game/audio/voice-bank.json'
    bank=json.loads(bankfile.read_text()) if bankfile.exists() else {}
    story_lexicon=Path(__file__).with_name('voice-lexicon.txt')
    config=sherpa_onnx.OfflineTtsKokoroModelConfig(model=str(d/'model.int8.onnx'),
        voices=str(d/'voices.bin'),tokens=str(d/'tokens.txt'),data_dir=str(d/'espeak-ng-data'),
        lexicon=str(story_lexicon)+','+str(d/'lexicon-us-en.txt'),lang='en-us')
    tts=sherpa_onnx.OfflineTts(sherpa_onnx.OfflineTtsConfig(model=sherpa_onnx.OfflineTtsModelConfig(kokoro=config,num_threads=3)))
    lines=json.loads(subprocess.check_output(['node',str(ROOT/'scripts/voice-lines.mjs')]))
    for line in lines:
        role,text=line.split(': ',1);sid,speed,pitch=CAST[role]
        if not args.force and line in bank and (output/bank[line]['file']).is_file():continue
        audio=tts.generate(text.replace('’',"'"),sid=sid,speed=speed)
        rate=24000
        raw=np.array(audio.samples,dtype=float)
        voiced=np.flatnonzero(abs(raw)>.004)
        raw=raw[max(0,voiced[0]-1000):voiced[-1]+1800]
        samples=np.interp(np.arange(0,len(raw),pitch*audio.sample_rate/rate),np.arange(len(raw)),raw)
        samples*=min(1.4,.91/max(.01,np.max(abs(samples))))
        filename=role.lower()+'-'+hashlib.sha256(line.encode()).hexdigest()[:9]+'.mp3'
        sf.write(output/filename,samples,rate,format='MP3',bitrate_mode='VARIABLE',compression_level=.48)
        bank[line]={'file':filename,'duration':round(len(samples)/rate,3),'mouth':cues(samples,rate)}
        bankfile.write_text(json.dumps(bank,indent=1)+'\n')
        print(role,filename,bank[line]['duration'],flush=True)
    bankfile.write_text(json.dumps({line:bank[line] for line in lines},indent=1)+'\n')

if __name__=='__main__':main()
