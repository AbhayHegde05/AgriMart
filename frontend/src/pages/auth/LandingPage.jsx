import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Plus } from 'lucide-react'
import { useAuth } from '../../hooks/useAuth'
import HarvestHero, { Mark } from './HarvestHero'
import field from './field.png'
import harvest from './harvest.png'

const MANDI_RATES = [
  { crop: 'Tomato', district: 'Kolar', direct: 28, apmc: 34, unit: 'kg' },
  { crop: 'Onion', district: 'Hubli', direct: 31, apmc: 38, unit: 'kg' },
  { crop: 'Rice', district: 'Mandya', direct: 44, apmc: 52, unit: 'kg' },
  { crop: 'Potato', district: 'Hassan', direct: 22, apmc: 28, unit: 'kg' },
  { crop: 'Chilli', district: 'Byadgi', direct: 84, apmc: 98, unit: 'kg' },
]

const VOICE_SAMPLES = [
  {
    lang: 'English',
    spoken: '"List 30 kg of tomato, 25 rs per kg in Bangalore"',
    crop: 'Tomato',
    qty: '30 kg',
    price: '₹25/kg',
    district: 'Bangalore Urban',
  },
  {
    lang: 'Hindi',
    spoken: '"5 quintal pyaaz, 30 rs/kg in Mysore"',
    crop: 'Onion',
    qty: '500 kg',
    price: '₹30/kg',
    district: 'Mysore',
  },
  {
    lang: 'Kannada',
    spoken: '"200 ಕಿಲೋ ಟೊಮ್ಯಾಟೊ 28 ರೂಪಾಯಿ ಬೆಂಗಳೂರಿನಲ್ಲಿ"',
    crop: 'Tomato',
    qty: '200 kg',
    price: '₹28/kg',
    district: 'Bangalore Urban',
  },
]

const ESCROW_STEPS = [
  ['Payment held', 'The buyer funds the order before the produce leaves the farm.'],
  ['Farm dispatch', 'The farmer packs the lot and updates its dispatch status.'],
  ['Delivery check', 'The buyer checks the weight and grade against the order.'],
  ['Farmer payout', 'After confirmation, the farmer can track the payout in the wallet.'],
]

const FAQS = [
  ['Can I list a crop by voice?', 'Yes. Open KisanVani in the farmer portal and say the crop, quantity, price and district in Kannada, Hindi or English. Review the details before publishing.'],
  ['How can I compare prices?', 'Choose a crop in the sample table to compare the direct price with an illustrative mandi price. In the buyer marketplace you can compare individual lots by price, grade and district.'],
  ['Where can I track an order?', 'Buyers can open Active Orders to track delivery. Farmers can manage orders and dispatches from their dashboard.'],
  ['What if the delivery differs from my order?', 'Check the quantity and grade before confirming delivery. Report discrepancies for review through the order’s dispute process.'],
]

function VoiceSample() {
  const [index, select] = useState(0)
  const sample = VOICE_SAMPLES[index]
  return (
    <section id="kisanvani" className="voice-story editorial">
      <div className="spread">
        <h2>List by voice<br/>with KisanVani</h2>
        <p className="caption">Choose a language to see how a spoken offer becomes a crop listing.</p>
      </div>
      <div className="language-row" role="group" aria-label="Voice listing examples">
        {VOICE_SAMPLES.map(({ lang }, i) => (
          <button key={lang} aria-pressed={i === index} onClick={() => select(i)}>{lang}</button>
        ))}
      </div>
      <div aria-live="polite">
        <blockquote key={index} lang={['en','hi','kn'][index]}>{sample.spoken}</blockquote>
        <dl className="voice-listing">
          {Object.entries({ Crop: sample.crop, Quantity: sample.qty, Price: sample.price, District: sample.district }).map(([key, value]) => (
            <div key={key}><dt className="caption">{key}</dt><dd>{value}</dd></div>
          ))}
        </dl>
      </div>
      <Link className="seed-link solid" to="/register?role=farmer">List a crop</Link>
    </section>
  )
}

function Prices() {
  const [quantity, setQuantity] = useState(500)
  const [price, setPrice] = useState(28)
  const [selected, setSelected] = useState(null)
  const benchmark = selected?.apmc ?? Math.round(price * 1.24)
  const savings = Math.max(0, benchmark - price) * quantity
  return (
    <section id="calculator" className="editorial prices">
      <div className="spread">
        <h2>Compare farm<br/>and mandi prices</h2>
        <p className="caption">Sample prices in rupees per kilogram. Choose a crop to estimate savings on a lot.</p>
      </div>
      <div className="price-spread">
        <table>
          <thead><tr><th>Crop</th><th>District</th><th>Farm</th><th>APMC</th></tr></thead>
          <tbody>
            {MANDI_RATES.map(item => (
              <tr key={item.crop}>
                <th scope="row"><button aria-pressed={selected === item} onClick={() => {
                  setSelected(item)
                  setPrice(item.direct)
                }}>{item.crop}</button></th>
                <td>{item.district}</td><td>₹{item.direct}</td><td>₹{item.apmc}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="estimate">
          <label>Order quantity <span>{quantity.toLocaleString('en-IN')} kg</span>
            <input type="range" aria-label="Order quantity in kilograms" min="100" max="5000" step="100" value={quantity}
              onChange={e => setQuantity(Number(e.target.value))} />
          </label>
          <label>Farm price <span>₹{price}/kg</span>
            <input type="range" aria-label="Farm price in rupees per kilogram" min="15" max="100" value={price}
              onChange={e => { setPrice(Number(e.target.value)); setSelected(null) }} />
          </label>
          <output>₹{savings.toLocaleString('en-IN')}</output>
          <p>Estimated savings {selected ? 'on ' + selected.crop.toLowerCase() : ''} at a sample mandi rate of ₹{benchmark}/kg{selected ? '.' : ' (24% above the farm price, rounded).'}</p>
          <Link className="seed-link solid" to="/register?role=buyer">Join as a buyer</Link>
        </div>
      </div>
    </section>
  )
}

function Questions() {
  const [open, setOpen] = useState(0)
  return (
    <section className="editorial questions" id="questions">
      <h2>Questions</h2>
      <div>
        {FAQS.map(([q, a], i) => (
          <div key={q}>
            <button aria-expanded={i === open} aria-controls={'answer-' + i} onClick={() => setOpen(i === open ? -1 : i)}>
              {q}<Plus size={20} />
            </button>
            <p id={'answer-' + i} hidden={i !== open}>{a}</p>
          </div>
        ))}
      </div>
    </section>
  )
}

export default function LandingPage() {
  const { user, profile } = useAuth()
  const dashboard = { farmer: '/farmer/dashboard', buyer: '/buyer/market', admin: '/admin/metrics' }[profile?.role]
  return (
    <main className="agrimart-home" id="home">
      <HarvestHero dashboard={user && dashboard} />
      <section id="marketplace" className="farm-scene">
        <img src={field} alt="Farmer overlooking a tomato field at sunset" />
        <div className="spread">
          <h2>Sell straight<br/>from the farm</h2>
          <span className="caption">01 &nbsp; / &nbsp; For farmers</span>
        </div>
        <div className="chapter-copy">
          <p className="caption">Check leaf health with Crop Doctor, list your harvest by voice and manage orders through dispatch and payout.</p>
          <Link className="seed-link" to="/register?role=farmer">Sell crops</Link>
          <Link className="returning" to="/login">Farmer sign in</Link>
        </div>
      </section>
      <section id="buyers" className="buyer-scene">
        <div>
          <div>
            <span className="caption">02 &nbsp; / &nbsp; For buyers</span>
            <h2>Know who grows<br/>your produce</h2>
          </div>
          <div className="chapter-copy">
            <p className="caption">Find fresh lots by crop, district and grade. Compare prices, make an offer and follow delivery from the farm gate.</p>
            <Link className="seed-link solid" to="/register?role=buyer">Buy produce</Link>
            <Link className="returning" to="/login">Buyer sign in</Link>
          </div>
        </div>
        <figure><img src={harvest} alt="Freshly harvested potatoes in a farmer’s hands" loading="lazy" /></figure>
      </section>
      <VoiceSample />
      <Prices />
      <section className="escrow editorial" id="escrow">
        <div className="spread">
          <h2>How escrow works</h2>
          <span className="caption">From order to payout</span>
        </div>
        <ol>
          {ESCROW_STEPS.map(([title, desc], i) => (
            <li key={title}><span>0{i + 1}</span><h3>{title}</h3><p>{desc}</p></li>
          ))}
        </ol>
      </section>
      <Questions />
      <footer>
        <div className="spread">
          <a href="#home">Back to top ↑</a>
          <div><Link to="/login">Sign in</Link><Link to="/register">Create account</Link></div>
        </div>
        <div className="signature">AgriMart<Mark /></div>
      </footer>
    </main>
  )
}
