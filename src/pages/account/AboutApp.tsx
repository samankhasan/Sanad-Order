import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { CheckCircle2, Download, FileText, Globe, Lock, RefreshCw, Store } from 'lucide-react'
import { useToast } from '../../context/ToastContext'
import { availableUpdate, installSource, openUpdate } from '../../components/UpdateBanner'
import { Spinner } from '../../components/ui'
import { usePrefs } from '../../context/PrefsContext'
import { PageHeader } from '../../components/ui'
import { assetUrl } from '../../lib/format'
import { COMPANY_WEBSITE } from '../../lib/contact'

/** Account → About the app: name, version, website and the legal pages. */
export default function AboutApp() {
  const { t } = usePrefs()
  const toast = useToast()
  const [source, setSource] = useState<'play' | 'apk' | 'web' | null>(null)
  const [checking, setChecking] = useState(false)
  useEffect(() => { installSource().then(setSource, () => setSource('web')) }, [])
  async function check() {
    setChecking(true)
    try {
      const u = await availableUpdate()
      if (u) { toast(t('updateFound')); openUpdate(u) } else toast(t('upToDate'))
    } catch { toast(t('updateCheckFailed'), 'error') }
    setChecking(false)
  }
  const label = source === 'play' ? t('srcPlay') : source === 'apk' ? t('srcGithub') : t('srcWeb')
  const Icon = source === 'play' ? Store : source === 'apk' ? Download : Globe
  return (
    <div>
      <PageHeader back="/account" title={t('about')} />
      <div className="page-narrow px-g space-y-4 pb-6">
        <section className="card flex flex-col items-center gap-2 p-8 text-center">
          <img src={assetUrl('icons/icon-192.png')} alt="" className="size-20 rounded-[22px] shadow" />
          <p className="mt-1 text-xl font-black">Sanad Order</p>
          <p className="text-sm text-2">{t('version')} <bdi dir="ltr">{__APP_VERSION__}</bdi></p>
          <div className="mt-2 h-1.5 w-16 rounded-full sanad-stripe" />
          {source && <p className="mt-1 inline-flex items-center gap-1.5 rounded-full surface-2 px-3 py-1 text-xs font-bold"><Icon className="size-3.5" />{t('installedFrom')}: {label}</p>}
          <p className="mt-2 text-[11px] text-2" dir="ltr">Sanad Company © 2026</p>
        </section>
        {source && source !== 'web' && (
          <section className="card space-y-3 p-4">
            <button onClick={check} disabled={checking} className="btn btn-primary min-h-12 w-full">
              {checking ? <Spinner /> : <RefreshCw className="size-5" />}{t('checkUpdates')}
            </button>
            <p className="flex items-start gap-2 text-xs leading-5 text-2"><CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-600" />{source === 'play' ? t('updHintPlay') : t('updHintGithub')}</p>
          </section>
        )}
        <section className="card divide-y divide-[var(--border)] overflow-hidden">
          <a href={COMPANY_WEBSITE} target="_blank" rel="noreferrer" className="flex min-h-[60px] items-center gap-3 px-4 active:bg-[var(--surface-2)]">
            <Globe className="size-5 text-2" /><span className="flex-1 text-sm font-bold">{t('website')}</span><span className="text-sm font-semibold text-brand" dir="ltr">sanadcompany.com</span>
          </a>
          <Link to="/account/terms" className="flex min-h-[60px] items-center gap-3 px-4 active:bg-[var(--surface-2)]"><FileText className="size-5 text-2" /><span className="flex-1 text-sm font-bold">{t('termsTitle')}</span></Link>
          <Link to="/account/privacy" className="flex min-h-[60px] items-center gap-3 px-4 active:bg-[var(--surface-2)]"><Lock className="size-5 text-2" /><span className="flex-1 text-sm font-bold">{t('privacyTitle')}</span></Link>
        </section>
      </div>
    </div>
  )
}
