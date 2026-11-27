import { createContext, useContext, useEffect, useMemo, useState } from 'react';

export type Lang = 'en' | 'kn';

const dict: Record<string, { en: string; kn: string }> = {
  'app.work': { en: 'My work', kn: 'ನನ್ನ ಕೆಲಸ' },
  'app.earnings': { en: 'My earnings', kn: 'ನನ್ನ ಗಳಿಕೆ' },
  'app.alerts': { en: 'Alerts', kn: 'ಸೂಚನೆಗಳು' },
  'app.quality': { en: 'Quality feedback', kn: 'ಗುಣಮಟ್ಟದ ಪ್ರತಿಕ್ರಿಯೆ' },
  'app.hello': { en: 'Hello', kn: 'ನಮಸ್ಕಾರ' },
  'app.today': { en: 'Today', kn: 'ಇಂದು' },
  'app.pending_units': { en: 'units pending', kn: 'ಘಟಕಗಳು ಬಾಕಿ' },
  'app.due': { en: 'Due', kn: 'ಕೊನೆಯ ದಿನ' },
  'app.rate': { en: 'Rate', kn: 'ದರ' },
  'app.per_unit': { en: 'per unit', kn: 'ಪ್ರತಿ ಘಟಕ' },
  'app.completed': { en: 'completed', kn: 'ಪೂರ್ಣಗೊಂಡಿದೆ' },
  'app.update_progress': { en: 'Update progress', kn: 'ಪ್ರಗತಿ ನವೀಕರಿಸಿ' },
  'app.save_update': { en: 'Save update', kn: 'ಉಳಿಸಿ' },
  'app.saved': { en: 'Saved', kn: 'ಉಳಿಸಲಾಗಿದೆ' },
  'app.offline_saved': { en: 'Saved on this phone. It will sync when there is network.', kn: 'ಈ ಫೋನ್‌ನಲ್ಲಿ ಉಳಿಸಲಾಗಿದೆ. ನೆಟ್‌ವರ್ಕ್ ಬಂದಾಗ ಸಿಂಕ್ ಆಗುತ್ತದೆ.' },
  'app.listen': { en: 'Listen', kn: 'ಕೇಳಿ' },
  'app.stop': { en: 'Stop', kn: 'ನಿಲ್ಲಿಸಿ' },
  'app.replay': { en: 'Play again', kn: 'ಮತ್ತೆ ಕೇಳಿ' },
  'app.passbook': { en: 'Earnings passbook', kn: 'ಗಳಿಕೆ ಪುಸ್ತಕ' },
  'app.not_paid_yet': { en: 'Awaiting group approval', kn: 'ಗುಂಪಿನ ಅನುಮೋದನೆ ಬಾಕಿ' },
  'app.raise_question': { en: 'Ask a question', kn: 'ಪ್ರಶ್ನೆ ಕೇಳಿ' },
  'app.challenge': { en: 'Question this work', kn: 'ಈ ಕೆಲಸದ ಬಗ್ಗೆ ಪ್ರಶ್ನೆ' },
  'app.sent': { en: 'Sent to the leader', kn: 'ಗುಂಪಿನ ನಾಯಕಿಗೆ ಕಳುಹಿಸಲಾಗಿದೆ' },
  'app.no_tasks': { en: 'No work assigned right now', kn: 'ಈಗ ಯಾವುದೇ ಕೆಲಸ ನಿಗದಿಯಾಗಿಲ್ಲ' },
  'app.no_earnings': { en: 'No earnings recorded yet', kn: 'ಇನ್ನೂ ಗಳಿಕೆ ದಾಖಲಾಗಿಲ್ಲ' },
  'app.work_of': { en: 'work', kn: 'ಕೆಲಸ' },
  'app.reported': { en: 'Reported', kn: 'ವರದಿ ಮಾಡಿದೆ' },
  'app.accepted': { en: 'Accepted', kn: 'ಅಂಗೀಕೃತ' },
  'app.rejected': { en: 'Rejected', kn: 'ತಿರಸ್ಕೃತ' },
  'app.rework': { en: 'Rework needed', kn: 'ಮರುಕೆಲಸ ಬೇಕು' },
  'app.asked_leader': { en: 'Your questions', kn: 'ನಿಮ್ಮ ಪ್ರಶ್ನೆಗಳು' },
  'app.reply': { en: 'Leader reply', kn: 'ನಾಯಕಿಯ ಉತ್ತರ' },
  'app.pending_sync': { en: 'waiting to sync', kn: 'ಸಿಂಕ್ ಆಗಬೇಕಿದೆ' },
  'app.sync_now': { en: 'Sync now', kn: 'ಈಗ ಸಿಂಕ್ ಮಾಡಿ' },
  'app.availability': { en: 'My availability', kn: 'ನನ್ನ ಲಭ್ಯತೆ' },
  'app.available': { en: 'Available', kn: 'ಲಭ್ಯ' },
  'app.unavailable': { en: 'Not available', kn: 'ಲಭ್ಯವಿಲ್ಲ' },
  'app.unavailable_note': { en: 'Tell the leader if you cannot work', kn: 'ಕೆಲಸ ಮಾಡಲು ಸಾಧ್ಯವಿಲ್ಲದಿದ್ದರೆ ನಾಯಕಿಗೆ ತಿಳಿಸಿ' },
  'app.mark_unavailable': { en: 'I cannot work for a few days', kn: 'ನಾನು ಕೆಲವು ದಿನ ಕೆಲಸ ಮಾಡಲಾರೆ' },
  'app.reason': { en: 'Reason', kn: 'ಕಾರಣ' },
  'app.send': { en: 'Send', kn: 'ಕಳುಹಿಸಿ' },
  'app.statement': { en: 'Statement', kn: 'ಹೇಳಿಕೆ' },
  'app.base': { en: 'Base earnings', kn: 'ಮೂಲ ಗಳಿಕೆ' },
  'app.bonus': { en: 'Approved bonus', kn: 'ಅನುಮೋದಿತ ಬೋನಸ್' },
  'app.adjustment': { en: 'Approved adjustment', kn: 'ಅನುಮೋದಿತ ಹೊಂದಾಣಿಕೆ' },
  'app.total': { en: 'Proposed total', kn: 'ಪ್ರಸ್ತಾವಿತ ಒಟ್ಟು' },
  'app.paid_to_you': { en: 'Paid to you', kn: 'ನಿಮಗೆ ಪಾವತಿಸಲಾಗಿದೆ' },
  'app.approved_pending': { en: 'Approved · payment pending', kn: 'ಅನುಮೋದಿತ · ಪಾವತಿ ಬಾಕಿ' },
  'app.calculated': { en: 'Calculated, not yet proposed', kn: 'ಲೆಕ್ಕಿಸಲಾಗಿದೆ, ಇನ್ನೂ ಪ್ರಸ್ತಾವಿಸಿಲ್ಲ' },
  'app.provisional': { en: 'Provisional until inspection', kn: 'ಪರೀಕ್ಷೆವರೆಗೆ ತಾತ್ಕಾಲಿಕ' },
};

type Ctx = { lang: Lang; setLang: (l: Lang) => void; t: (key: string) => string };
const LangContext = createContext<Ctx>({ lang: 'en', setLang: () => {}, t: (k) => k });

export function LangProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<Lang>(() => (localStorage.getItem('unnati.lang') as Lang) || 'en');
  useEffect(() => {
    localStorage.setItem('unnati.lang', lang);
    document.documentElement.lang = lang === 'kn' ? 'kn' : 'en';
  }, [lang]);
  const value = useMemo<Ctx>(
    () => ({
      lang,
      setLang: setLangState,
      t: (key: string) => {
        const entry = dict[key];
        if (!entry) return key;
        return lang === 'kn' ? entry.kn : entry.en;
      },
    }),
    [lang],
  );
  return <LangContext.Provider value={value}>{children}</LangContext.Provider>;
}

export function useLang() {
  return useContext(LangContext);
}

export function LangToggle({ compact = false }: { compact?: boolean }) {
  const { lang, setLang } = useLang();
  return (
    <div className="row gap-4" role="group" aria-label="Language">
      {(['en', 'kn'] as Lang[]).map((l) => (
        <button
          key={l}
          className={`btn btn-sm ${lang === l ? 'btn-primary' : 'btn-outline'}`}
          onClick={() => setLang(l)}
          style={compact ? { padding: '4px 9px', fontSize: 11.5 } : undefined}
        >
          {l === 'en' ? (
            'EN'
          ) : (
            <>
              <span className="lang-full">ಕನ್ನಡ</span>
              <span className="lang-short" aria-hidden="true">ಕ</span>
            </>
          )}
        </button>
      ))}
    </div>
  );
}
