import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Plus } from 'lucide-react'
import { useAuth } from '../../hooks/useAuth'
import { translateDistrict, formatLocalizedNumber } from '../../lib/i18nData'
import HarvestHero, { Mark } from './HarvestHero'
import field from './field.png'
import harvest from './harvest.png'

const MANDI_RATES = [
  { cropKey: 'tomato', district: 'Kolar', direct: 28, apmc: 34 },
  { cropKey: 'onion', district: 'Hubli', direct: 31, apmc: 38 },
  { cropKey: 'rice', district: 'Mandya', direct: 44, apmc: 52 },
  { cropKey: 'potato', district: 'Hassan', direct: 22, apmc: 28 },
  { cropKey: 'chilli', district: 'Byadgi', direct: 84, apmc: 98 },
]

const VOICE_SAMPLE_KEYS = ['english', 'hindi', 'kannada']
const VOICE_SAMPLE_LANGS = ['en', 'hi', 'kn']
const ESCROW_STEP_KEYS = ['one', 'two', 'three', 'four']
const FAQ_KEYS = ['one', 'two', 'three', 'four']

function VoiceSample() {
  const { t } = useTranslation(['landing', 'common'])
  const [index, select] = useState(0)
  const sampleKey = VOICE_SAMPLE_KEYS[index]
  const sample = {
    spoken: t(`voice.samples.${sampleKey}.spoken`),
    crop: t(`voice.samples.${sampleKey}.crop`),
    quantity: t(`voice.samples.${sampleKey}.quantity`),
    price: t(`voice.samples.${sampleKey}.price`),
    district: t(`voice.samples.${sampleKey}.district`),
  }
  return (
    <section id="kisanvani" className="voice-story editorial">
      <div className="spread">
        <h2>{t('voice.title1')}<br/>{t('voice.title2')}</h2>
        <p className="caption">{t('voice.subtitle')}</p>
      </div>
      <div className="language-row" role="group" aria-label={t('voice.examplesAria')}>
        {VOICE_SAMPLE_KEYS.map((key, i) => (
          <button key={key} aria-pressed={i === index} onClick={() => select(i)}>
            {t(`voice.samples.${key}.label`)}
          </button>
        ))}
      </div>
      <div aria-live="polite">
        <blockquote key={index} lang={VOICE_SAMPLE_LANGS[index]}>{sample.spoken}</blockquote>
        <dl className="voice-listing">
          {Object.entries({ Crop: sample.crop, Quantity: sample.quantity, Price: sample.price, District: sample.district }).map(([key, value]) => (
            <div key={key}><dt className="caption">{t(`voice.${key.toLowerCase()}`)}</dt><dd>{value}</dd></div>
          ))}
        </dl>
      </div>
      <Link className="seed-link solid" to="/register?role=farmer">{t('voice.listCrop')}</Link>
    </section>
  )
}

function Prices() {
  const { t, i18n } = useTranslation(['landing', 'common', 'data'])
  const td = (key, opts) => t(`data:${key}`, opts)
  const [quantity, setQuantity] = useState(500)
  const [price, setPrice] = useState(28)
  const [selected, setSelected] = useState(null)
  const benchmark = selected?.apmc ?? Math.round(price * 1.24)
  const savings = Math.max(0, benchmark - price) * quantity
  const lang = i18n.language
  return (
    <section id="calculator" className="editorial prices">
      <div className="spread">
        <h2>{t('prices.title1')}<br/>{t('prices.title2')}</h2>
        <p className="caption">{t('prices.subtitle')}</p>
      </div>
      <div className="price-spread">
        <table>
          <thead><tr><th>{t('prices.crop')}</th><th>{t('prices.district')}</th><th>{t('prices.farm')}</th><th>{t('prices.apmc')}</th></tr></thead>
          <tbody>
            {MANDI_RATES.map(item => (
              <tr key={item.cropKey}>
                <th scope="row"><button aria-pressed={selected === item} onClick={() => {
                  setSelected(item)
                  setPrice(item.direct)
                }}>{t(`prices.crops.${item.cropKey}`)}</button></th>
                <td>{translateDistrict(td, item.district)}</td><td>₹{formatLocalizedNumber(item.direct, lang)}</td><td>₹{formatLocalizedNumber(item.apmc, lang)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="estimate">
          <label>{t('prices.orderQty')} <span>{formatLocalizedNumber(quantity, lang)} {t('common:units.kg')}</span>
            <input type="range" aria-label={t('prices.orderQtyAria')} min="100" max="5000" step="100" value={quantity}
              onChange={e => setQuantity(Number(e.target.value))} />
          </label>
          <label>{t('prices.farmPrice')} <span>₹{formatLocalizedNumber(price, lang)}/{t('common:units.kg')}</span>
            <input type="range" aria-label={t('prices.farmPriceAria')} min="15" max="100" value={price}
              onChange={e => { setPrice(Number(e.target.value)); setSelected(null) }} />
          </label>
          <output>₹{formatLocalizedNumber(savings, lang)}</output>
          <p>
            {selected
              ? t('prices.savingsOn', { crop: t(`prices.crops.${selected.cropKey}`), benchmark: formatLocalizedNumber(benchmark, lang) })
              : t('prices.savingsDefault', { benchmark: formatLocalizedNumber(benchmark, lang) })}
          </p>
          <Link className="seed-link solid" to="/register?role=buyer">{t('prices.joinBuyer')}</Link>
        </div>
      </div>
    </section>
  )
}

function Questions() {
  const { t } = useTranslation('landing')
  const [open, setOpen] = useState(0)
  return (
    <section className="editorial questions" id="questions">
      <h2>{t('faq.title')}</h2>
      <div>
        {FAQ_KEYS.map((key, i) => (
          <div key={key}>
            <button aria-expanded={i === open} aria-controls={'answer-' + key} onClick={() => setOpen(i === open ? -1 : i)}>
              {t(`faq.items.${key}.q`)}<Plus size={20} />
            </button>
            <p id={'answer-' + key} hidden={i !== open}>{t(`faq.items.${key}.a`)}</p>
          </div>
        ))}
      </div>
    </section>
  )
}

export default function LandingPage() {
  const { t } = useTranslation('landing')
  const { user, profile } = useAuth()
  const dashboard = { farmer: '/farmer/dashboard', buyer: '/buyer/market', admin: '/admin/metrics' }[profile?.role]
  return (
    <main className="agrimart-home" id="home">
      <HarvestHero dashboard={user && dashboard} />
      <section id="marketplace" className="farm-scene">
        <img src={field} alt={t('farmers.imageAlt')} />
        <div className="spread">
          <h2>{t('farmers.title1')}<br/>{t('farmers.title2')}</h2>
          <span className="caption">{t('farmers.chapter')}</span>
        </div>
        <div className="chapter-copy">
          <p className="caption">{t('farmers.copy')}</p>
          <Link className="seed-link" to="/register?role=farmer">{t('farmers.sellCrops')}</Link>
          <Link className="returning" to="/login">{t('farmers.signIn')}</Link>
        </div>
      </section>
      <section id="buyers" className="buyer-scene">
        <div>
          <div>
            <span className="caption">{t('buyers.chapter')}</span>
            <h2>{t('buyers.title1')}<br/>{t('buyers.title2')}</h2>
          </div>
          <div className="chapter-copy">
            <p className="caption">{t('buyers.copy')}</p>
            <Link className="seed-link solid" to="/register?role=buyer">{t('buyers.buyProduce')}</Link>
            <Link className="returning" to="/login">{t('buyers.signIn')}</Link>
          </div>
        </div>
        <figure><img src={harvest} alt={t('buyers.imageAlt')} loading="lazy" /></figure>
      </section>
      <VoiceSample />
      <Prices />
      <section className="escrow editorial" id="escrow">
        <div className="spread">
          <h2>{t('escrow.title')}</h2>
          <span className="caption">{t('escrow.caption')}</span>
        </div>
        <ol>
          {ESCROW_STEP_KEYS.map((key, i) => (
            <li key={key}><span>0{i + 1}</span><h3>{t(`escrow.steps.${key}.title`)}</h3><p>{t(`escrow.steps.${key}.desc`)}</p></li>
          ))}
        </ol>
      </section>
      <Questions />
      <footer>
        <div className="spread">
          <a href="#home">{t('footer.backToTop')}</a>
          <div><Link to="/login">{t('footer.signIn')}</Link><Link to="/register">{t('footer.createAccount')}</Link></div>
        </div>
        <div className="signature">{t('common:appName')}<Mark /></div>
      </footer>
    </main>
  )
}
