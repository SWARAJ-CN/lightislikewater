import test from 'node:test';
import assert from 'node:assert/strict';
import {stat} from 'node:fs/promises';
import {languages,voiceCodes} from '../shared/game-data/languages.js';
import {cleanSettings} from '../shared/game-data/progress.js';
import {deviceLanguage,translate} from '../client/src/i18n/text.js';
import baseText from '../client/src/i18n/text.json' with {type:'json'};
import hindi from '../client/src/i18n/text-hi.json' with {type:'json'};
import french from '../client/src/i18n/text-fr.json' with {type:'json'};
import {voiceBanks} from '../client/src/game/audio/voiceBanks.js';
import {caption} from '../client/src/game/audio/captions.js';
import {openingVoices} from '../client/src/game/opening/openingVoices.js';
import {openingText} from '../client/src/game/opening/openingText.js';
import story from '../client/src/game/opening/story.json' with {type:'json'};
import {creditsStory} from '../client/src/i18n/creditsStory.js';

test('device locale matching respects priority and saved text and speech choices are independent',()=>{
  assert.equal(deviceLanguage(['ta-IN','hi-IN','fr-FR']),'हिन्दी');
  assert.equal(deviceLanguage(['fr-CA','en-US']),'Français');
  assert.equal(deviceLanguage(['ta-IN']),'English');
  assert.equal(cleanSettings({language:'Français'}).voiceLanguage,'ml');
  for(const language of Object.keys(languages))for(const voiceLanguage of voiceCodes){
    const settings=cleanSettings({language,voiceLanguage});
    assert.equal(settings.language,language);
    assert.equal(settings.voiceLanguage,voiceLanguage);
  }
});

test('Hindi and French cover all menu strings and preserve translated template arguments',()=>{
  const tokens=text=>text.match(/\{\w+\}/g)?.sort() ?? [];
  for(const [code,catalog] of Object.entries({hi:hindi,fr:french})){
    assert.deepEqual(Object.keys(catalog).sort(),Object.keys(baseText).sort());
    for(const [key,value] of Object.entries(catalog)){
      assert.ok(value.trim(),code+' '+key);
      assert.deepEqual(tokens(value),tokens(key),code+' '+key);
    }
    assert.ok(translate(code,'Continue as {name}',{name:'Joel'}).includes('Joel'));
  }
});

test('each selectable voice has a local spoken performance and timed mouth cues for every line',async()=>{
  const lines=Object.keys(voiceBanks.en).sort();
  const checkFile=async file=>{
    assert.ok((await stat(new URL('../client/public/voices/'+file,import.meta.url))).size>1000,file);
  };
  for(const code of voiceCodes){
    assert.deepEqual(Object.keys(voiceBanks[code]).sort(),lines);
    for(const line of lines){
      const subtitles=caption(line,code);
      assert.ok(subtitles.text && subtitles.speaker,line);
      if(code!=='en')assert.notEqual(subtitles.text,caption(line,'en').text,line);
    }
    assert.equal(openingVoices[code].length,story.length);
    for(const row of story){
      assert.ok(openingText(row,code));
      if(code!=='en')assert.notEqual(openingText(row,code),openingText(row,'en'));
    }
    for(const clip of [...Object.values(voiceBanks[code]),...openingVoices[code]]){
      await checkFile(clip.file);
      const mouthDuration=Buffer.from(clip.mouth,'base64').length/(3*25);
      assert.ok(Math.abs(clip.duration-mouthDuration)<.075,clip.file);
    }
    assert.equal(creditsStory[code].length,2);
    await checkFile('credits-story-'+code+'.mp3');
  }
});
