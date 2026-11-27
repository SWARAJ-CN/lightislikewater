import React, { useState } from 'react';
import { Compass, Check } from 'lucide-react';
import { correctBearing } from '../game/mechanics/interactions.js';
import { useGame } from '../store/game.js';
import { sound } from '../game/audio/sound.js';
import {useText} from '../i18n/useText.js';
export function Sextant() {
  const t=useText();
  const [angle, setAngle] = useState(18);
  const align = correctBearing(angle);
  return <><p>{t("Joel has marked the evening star at 68°. Turn the index arm until its brass point meets the star.")}</p>
 <div className="dial" aria-hidden="true"><Compass size={150} strokeWidth={.6} /><i className="dial-star" style={{
        transform: 'rotate(68deg)'
      }}>✦</i><i className="dial-arm" style={{
        transform: 'rotate(' + angle + 'deg)'
      }} /></div>
 <label className="row">{t("Index arm")} <b>{angle}°</b><input aria-label={t("Sextant angle")} type="range" min="0" max="120" value={angle} onChange={e => setAngle(+e.target.value)} /></label>
 <div className="dialog-actions"><button className="gold-button" disabled={!align} onClick={() => {
        const s = useGame.getState();
        if (s.save.level === 5 && s.save.step === 2 && correctBearing(angle)) {
          s.finishStep();
          sound('complete');
        }
      }}><Check size={15} />{t("Record bearing")}</button></div></>;
}
