import React, {useRef, useState} from 'react';
import {ArrowLeft, ArrowUpRight, Gem, Heart, Plus, QrCode, Sparkles, Star} from 'lucide-react';
import {useText} from '../../i18n/useText.js';
import {donationPresets, donationUri, supportsUpiApp} from './payment.js';
import qrImage from './qr.png';
import './donation.css';

const amountIcons = [Heart, Sparkles, Star, Gem];

export function DonateButton({onClick}) {
  const t=useText(), mobile=supportsUpiApp();
  return <button id="home-donate" type="button" className="home-donate" onClick={onClick}
    aria-haspopup="dialog" title={t('Support the developer')}>
    <Heart className="donate-heart" size={18} aria-hidden="true"/>
    <span>{t('Donate')}</span>
    {!mobile && <span className="donate-method"><QrCode size={15} aria-hidden="true"/>{t('Pay with QR')}</span>}
  </button>;
}

function CustomAmount() {
  const t=useText(), pay=useRef(null);
  const [amount,setAmount]=useState('');
  const uri=donationUri(amount);
  const invalid=amount.trim()!=='' && !uri;
  return <form className="donation-custom-form" onSubmit={event=>{
    event.preventDefault();
    if(uri) pay.current?.click();
  }}>
    <label htmlFor="donation-inr">{t('Custom amount in rupees')}</label>
    <div className="donation-entry">
      <span aria-hidden="true">₹</span>
      <input id="donation-inr" name="amount" type="text" inputMode="decimal" autoFocus autoComplete="off"
        enterKeyHint="go" value={amount} onChange={e=>setAmount(e.target.value)}
        aria-invalid={invalid || undefined} aria-describedby={invalid ? 'donation-amount-error' : undefined}/>
      {uri ? <a className="donation-pay" ref={pay} href={uri}>{t('Pay')}<ArrowUpRight size={17} aria-hidden="true"/></a>
        : <button type="submit" className="donation-pay" disabled>{t('Pay')}<ArrowUpRight size={17} aria-hidden="true"/></button>}
    </div>
    {invalid && <div id="donation-amount-error" className="donation-error" aria-live="polite">{t('Enter a positive amount with up to two decimal places.')}</div>}
  </form>;
}

export function Donation() {
  const t=useText(), mobile=supportsUpiApp();
  const [showQr,setShowQr]=useState(!mobile), [custom,setCustom]=useState(false);
  return <div className="donation-content">
    {showQr ? <figure className="donation-qr">
      <img alt={t('Donation QR code for your UPI app')} src={qrImage} width="1130" height="1130" draggable={false}/>
      <figcaption>{t('Scan with your UPI app and enter your amount.')}</figcaption>
    </figure> : <>
      <p className="donation-instruction">{t('Choose an amount to open your UPI app.')}</p>
      <div className="donation-amounts">
        {donationPresets.map((amount,i)=>{
          const Icon=amountIcons[i];
          return <a key={amount} href={donationUri(amount)} className="donation-amount">
            <Icon size={20} className="donation-amount-icon" aria-hidden="true"/>
            <strong>₹{amount}</strong><ArrowUpRight size={15} className="donation-arrow" aria-hidden="true"/>
          </a>;
        })}
      </div>
      <button type="button" className="donation-custom" aria-expanded={custom}
        onClick={()=>setCustom(!custom)}><Plus size={17} aria-hidden="true"/>{t('Custom')}</button>
      {custom && <CustomAmount/>}
    </>}
    {mobile && <button type="button" className="donation-mode" onClick={()=>setShowQr(!showQr)}>
      {showQr ? <ArrowLeft size={16} aria-hidden="true"/> : <QrCode size={16} aria-hidden="true"/>}
      {t(showQr ? 'Back to amounts' : 'Pay with QR')}
    </button>}
  </div>;
}
