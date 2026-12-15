import { usePrefs } from '../context/PrefsContext'

const link = 'font-extrabold text-[#0284d6] underline decoration-[#0284d6]/30 underline-offset-4 dark:text-sky-400'

/** Footer credit: rights reserved to Sanad Company, built by ShowDay Iraq (both linked). */
export default function CreditFooter() {
  const { t } = usePrefs()
  return (
    <div className="space-y-1 text-center text-xs font-semibold leading-6 text-2">
      <p>
        © 2026 · {t('rightsReservedTo')}{' '}
        <a href="https://www.sanadcompany.com" target="_blank" rel="noreferrer" className={link}><bdi dir="ltr">Sanad Company</bdi></a>
      </p>
      <p>
        {t('builtBy')}{' '}
        <a href="https://www.showdayiraq.com" target="_blank" rel="noreferrer" className={link}><bdi dir="ltr">ShowDay Iraq</bdi></a>
      </p>
    </div>
  )
}
