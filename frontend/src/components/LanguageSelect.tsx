import { Languages } from 'lucide-react';
import { useLocale } from '../locale';

export function LanguageSelect(){
  const {language,setLanguage,t}=useLocale();
  return <label className="language-select"><Languages size={15}/><span className="sr-only">{t('language')}</span><select aria-label={t('language')} value={language} onChange={event=>void setLanguage(event.target.value as 'en'|'te'|'hi').catch(()=>undefined)}><option value="en">{t('english')}</option><option value="te">{t('telugu')}</option><option value="hi">{t('hindi')}</option></select></label>;
}
