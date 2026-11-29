import React from 'react';
import {HandCoins, Mail, MapPin, MessageCircle, Phone} from 'lucide-react';
import {useText} from '../i18n/useText.js';
import {asset} from '../services/assets.js';
import './developer-card.css';

export function DeveloperCard({onPay}) {
  const t = useText();
  const email = t('Email the developer');
  const message = t('Message on WhatsApp');
  const pay = t('Support the developer');

  return <div className="studio-card">
    <img className="studio-card-art" src={asset('/art/studio-postcard.webp')} alt="" draggable={false} />
    <div className="studio-card-footer">
      <div className="studio-card-signature">
        <h3>VEYLUVO STUDIOS</h3>
        <p><MapPin size={15} aria-hidden="true" />{t('Kallar, Kasaragod, India')}</p>
      </div>
      <div className="studio-card-actions">
        <a href="mailto:swarajcn774@gmail.com" title={email} aria-label={email}>
          <Mail size={21} aria-hidden="true" />
        </a>
        <a className="studio-card-chat" href="https://wa.me/918590053568" target="_blank" rel="noopener noreferrer" title={message} aria-label={message}>
          <MessageCircle size={24} aria-hidden="true" />
          <Phone className="studio-card-handset" size={11} aria-hidden="true" />
        </a>
        <button className="studio-card-pay" type="button" onClick={onPay} aria-haspopup="dialog" title={pay} aria-label={pay}>
          <HandCoins size={23} aria-hidden="true" />
        </button>
      </div>
    </div>
  </div>;
}
