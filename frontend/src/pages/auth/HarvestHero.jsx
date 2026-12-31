import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowDown, X } from 'lucide-react'
import LanguageSwitcher from '../../components/ui/LanguageSwitcher'
import './harvest.css'

import { hasGrowth, maize } from '@landing-media'
import TomatoPlant from './TomatoPlant'
import field from './field.png'

const motion = '(prefers-reduced-motion: reduce)'

export function Mark() {
  return (
    <svg viewBox="0 0 44 27" fill="currentColor" aria-hidden="true">
      <path d="M22 19C20 8 27 1 39 1c0 11-6 17-17 18ZM19 18C8 18 4 12 4 5c9 0 16 4 15 13ZM1 26c10-8 32-8 42 0Z" />
    </svg>
  )
}

function TradeSequence() {
  return (
    <div className="trade-sequence">
      <div className="trade-tiles" aria-hidden="true">
        {Array.from({ length: 15 }, (_, n) => <i key={n} style={{ '--order': 14 - n }} />)}
      </div>
      <div className="trade-diagram">
        <p>Farmers set<br/>their price.</p>
        {maize ? (
          <div className="maize" aria-hidden="true">
            <img alt="" src={maize} />
            <img alt="" src={maize} />
          </div>
        ) : <Mark />}
        <p>Buyers make<br/>an offer.</p>
      </div>
    </div>
  )
}

const clamp = value => Math.max(0, Math.min(1, value))

export default function HarvestHero({ dashboard }) {
  const [reduced, setReduced] = useState(() => matchMedia(motion).matches)
  const [playback, setPlayback] = useState(0)
  const [menu, setMenu] = useState(false)
  const [pastHero, setPastHero] = useState(false)
  const nav = useRef(null)
  const toggle = useRef(null)
  const scene = useRef(null)

  useEffect(() => {
    const preference = matchMedia(motion)
    const change = () => setReduced(preference.matches)
    preference.addEventListener('change', change)
    return () => preference.removeEventListener('change', change)
  }, [])

  useEffect(() => {
    const stage = scene.current
    let frame
    function measure() {
      frame = null
      const rect = stage.getBoundingClientRect()
      const height = stage.firstElementChild.offsetHeight
      // Leave the first viewport of scrolling for growth and inspection.
      // Never trap the wheel, focus or anchor navigation in the hero.
      const hold = hasGrowth ? 1.25 : 0
      const t = reduced ? 0 : Math.max(0, -rect.top / height - hold)
      stage.toggleAttribute('data-focus', t >= 1.55)
      stage.toggleAttribute('data-covered', t > .12 && t < 3.25)
      stage.style.setProperty('--sweep', clamp(t / 1.5))
      stage.style.setProperty('--fill', clamp((t - 1.5) / .95))
      stage.style.setProperty('--leave', clamp((t - 2.6) / 1.05))
      stage.style.setProperty('--reveal', clamp((t - 2.6) / 1.7))
      nav.current.classList.toggle('over-grid', t >= 1.25 && t < 2.71)
      setPastHero(rect.bottom < height * .75)
    }
    function schedule() {
      if (frame == null) frame = requestAnimationFrame(measure)
    }
    measure()
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', schedule)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', schedule)
    }
  }, [reduced])

  useEffect(() => {
    if (!menu) return
    function dismiss(event) {
      if (event.key === 'Escape') {
        setMenu(false)
        toggle.current.focus()
      } else if (event.type !== 'keydown' && !nav.current.contains(event.target)) setMenu(false)
    }
    document.addEventListener('keydown', dismiss)
    document.addEventListener('pointerdown', dismiss)
    document.addEventListener('focusin', dismiss)
    return () => {
      document.removeEventListener('keydown', dismiss)
      document.removeEventListener('pointerdown', dismiss)
      document.removeEventListener('focusin', dismiss)
    }
  }, [menu])

  return (
    <>
      <header className={`farm-nav${pastHero ? ' on-paper' : ''}`} ref={nav}>
        <button className="menu-trigger" ref={toggle} aria-expanded={menu} aria-controls="market-nav" onClick={() => setMenu(!menu)}>
          {menu ? <X size={15}/> : <i aria-hidden="true"/>} {menu ? 'Close' : 'Menu'}
        </button>
        <a href="#home" className="farm-logo" onClick={() => setMenu(false)}><Mark />AgriMart</a>
        <Link to={dashboard || '/login'}>{dashboard ? 'Dashboard' : 'Sign in'}</Link>
        <nav id="market-nav" aria-label="Main" hidden={!menu} onClick={e => {
          if (e.target.closest('a')) setMenu(false)
        }}>
          <a href="#marketplace">For farmers</a>
          <a href="#buyers">For buyers</a>
          <a href="#kisanvani">KisanVani</a>
          <a href="#calculator">Prices & savings</a>
          <a href="#escrow">Escrow</a>
          <a href="#questions">FAQs</a>
          <Link to="/register">Create account</Link>
          {hasGrowth && !reduced && <button onClick={() => {
            window.scrollTo({ top: 0, behavior: 'instant' })
            setMenu(false)
            setPlayback(n => n + 1)
          }}>Replay growth</button>}
          <LanguageSwitcher />
        </nav>
      </header>
      <section className={`market-stage${hasGrowth ? ' with-plant' : ''}`} ref={scene} aria-label="AgriMart">
        <div className="market-sticky" style={{ backgroundImage: `url(${field})` }}>
          {hasGrowth && <TomatoPlant key={`${playback}-${reduced}`} reduced={reduced} replay={playback > 0} />}
          <div className="market-heading">
            <h1>AgriMart</h1>
            <p className="caption">Direct farm trade</p>
          </div>
          <div className="corner-note">
            <p>For farmers.<br />For buyers.</p>
            <span>List your harvest, compare prices and agree on a deal directly.</span>
            <Link className="seed-link" to="/register">Get started</Link>
          </div>
          <a href="#marketplace" className="market-down">Explore <ArrowDown size={14}/></a>
          <div className="market-question">
            <p>What if your harvest went straight to the buyer?</p>
            <a className="seed-link" href="#marketplace">Meet AgriMart</a>
          </div>
          {!reduced && <TradeSequence />}
        </div>
      </section>
    </>
  )
}
