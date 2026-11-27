"""Render the Malayalam cast with Piper, ONNX Runtime, NumPy and soundfile.

Pass the directory containing the Arjun and Meera medium ONNX files and configs.
"""
import argparse
import hashlib
import json
from pathlib import Path
import numpy as np
import onnxruntime as ort
from piper import PiperVoice, SynthesisConfig
from piper.config import PiperConfig
import soundfile as sf
from voices import ROOT, cues

CAST={'Mother':('meera',1.04,1.00),'Father':('arjun',1.05,.96),
      'Toto':('arjun',1.04,1.20),'Joel':('meera',.99,1.10)}

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('directory',type=Path)
    folder=parser.parse_args().directory
    destination=ROOT/'client/public/voices'
    source=json.loads((ROOT/'shared/game-data/dialogue-ml.json').read_text())
    bank={}
    options=ort.SessionOptions()
    options.intra_op_num_threads=3
    options.inter_op_num_threads=1
    for model in ['arjun','meera']:
        path=folder/f'ml_IN-{model}-medium.onnx'
        config=PiperConfig.from_dict(json.loads(Path(str(path)+'.json').read_text()))
        voice=PiperVoice(config=config,session=ort.InferenceSession(str(path),options,providers=['CPUExecutionProvider']))
        for line,text in source.items():
            role=line.split(': ',1)[0]
            name,speed,pitch=CAST[role]
            if name!=model:continue
            chunks=[chunk.audio_float_array for chunk in voice.synthesize(text,SynthesisConfig(length_scale=speed))]
            silence=np.zeros(round(config.sample_rate*.14))
            raw=np.concatenate([segment for chunk in chunks for segment in (chunk,silence)])
            voiced=np.flatnonzero(abs(raw)>.008)
            if not len(voiced):raise ValueError('Empty performance: '+text)
            raw=raw[max(0,voiced[0]-560):voiced[-1]+1000]
            pcm=np.interp(np.arange(0,len(raw),pitch*config.sample_rate/24000),np.arange(len(raw)),raw)*.90
            file='ml-'+role.lower()+'-'+hashlib.sha256(text.encode()).hexdigest()[:10]+'.mp3'
            sf.write(destination/file,pcm,24000,format='MP3',bitrate_mode='VARIABLE',compression_level=.48)
            bank[line]={'file':file,'duration':round(len(pcm)/24000,3),'mouth':cues(pcm,24000)}
            print(file,bank[line]['duration'],flush=True)
    (ROOT/'client/src/game/audio/voice-bank-ml.json').write_text(json.dumps(bank,indent=1)+'\n')

if __name__=='__main__':main()
