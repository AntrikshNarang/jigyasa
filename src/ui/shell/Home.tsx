'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Atom, Sigma, Orbit, ArrowRight, ChevronDown, Clock3, Globe, Network, Play, RotateCcw } from 'lucide-react'
import { APP_ROUTES } from '../../learning/contracts/registry'
import { CONTENT_LANGUAGES, isContentLanguage, toUiLocale } from '../../learning/contracts/languages'
import { cn } from '../cn'
import { emptyGoal, MAX_GOAL, PLANNER_ROUTE, readGoal, STUDY_TIMES, writeGoal } from '../planner/storage'

// Curated example prompts matching our interactive courses & visual labs.
const examples = [
  'how income tax works in India',
  'how DNS, TLS & CDN speed up websites',
  'how load balancers handle server crashes',
  'equivalent fractions made visual',
  'speed, distance and time conversion',
  'compound interest & SIP growth',
  'balancing chemical equations',
  'how Git branches and merges work',
  'personal finance for beginners',
]
const EXAMPLE_KEY = 'jigyasa.example.v1'

/** Moves to the next example on every visit, so a refresh never repeats the last one. */
function nextExampleIndex() {
  try {
    const next = (Number(localStorage.getItem(EXAMPLE_KEY) ?? -1) + 1) % examples.length || 0
    localStorage.setItem(EXAMPLE_KEY, String(next))
    return next
  } catch {
    return Math.floor(Math.random() * examples.length)
  }
}

// A refresh of this page starts a new goal. Coming back from the planner keeps the submitted one.
let submitted = false
const isRefresh = () => {
  const [entry] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[]
  return !submitted && entry?.type === 'reload' && new URL(entry.name).pathname === APP_ROUTES.home
}

export function Goal() {
  const router = useRouter()
  const [message, setMessage] = useState('')
  const [goal, setGoal] = useState(emptyGoal)
  const [exampleIdx, setExampleIdx] = useState<number | null>(null)
  const [typedTopic, setTypedTopic] = useState('')
  const [focused, setFocused] = useState(false)
  const [reducedMotion, setReducedMotion] = useState(true)
  const [ready, setReady] = useState(false)
  const box = useRef<HTMLTextAreaElement>(null)
  useEffect(() => {
    const saved = readGoal() ?? emptyGoal
    // On a slow connection, learners can type before this runs. Their text always wins.
    const typed = box.current?.value
    setGoal(typed || isRefresh() ? { ...saved, goal: typed ?? '', experience: '' } : saved)
    const startIdx = nextExampleIndex()
    setExampleIdx(startIdx)
    setTypedTopic(examples[startIdx])
    setReducedMotion(Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches))
    setReady(true)
  }, [])

  // Smooth typewriter cycle through curated prompt examples while empty & unfocused (reduced-motion safe).
  const animatePlaceholder = ready && !reducedMotion && !focused && !goal.goal && exampleIdx !== null
  useEffect(() => {
    if (!animatePlaceholder || exampleIdx === null) return
    let idx = exampleIdx
    let text = examples[idx]
    let phase: 'hold' | 'deleting' | 'typing' = 'hold'
    let timer = 0

    const step = () => {
      if (phase === 'hold') {
        phase = 'deleting'
        timer = window.setTimeout(step, 2200)
        return
      }
      if (phase === 'deleting') {
        if (text.length > 0) {
          text = text.slice(0, -1)
          setTypedTopic(text)
          timer = window.setTimeout(step, 22)
        } else {
          idx = (idx + 1) % examples.length
          phase = 'typing'
          timer = window.setTimeout(step, 260)
        }
        return
      }
      const target = examples[idx]
      if (text.length < target.length) {
        text = target.slice(0, text.length + 1)
        setTypedTopic(text)
        timer = window.setTimeout(step, 42)
      } else {
        phase = 'hold'
        timer = window.setTimeout(step, 2400)
      }
    }

    timer = window.setTimeout(step, 2200)
    return () => window.clearTimeout(timer)
  }, [animatePlaceholder, exampleIdx])

  const staticExample = exampleIdx !== null ? examples[exampleIdx] : ''
  return <section id="goal">
    <div className="goal-heading">
      <div>
        <h1>What do you want to learn?</h1>
        <p>Describe a goal to get a short learning plan, or try a guided lesson.</p>
      </div>
      <div className="study-cards" aria-hidden="true">
        <span><Sigma /></span><span><Orbit /></span><span><Atom /></span>
      </div>
    </div>
    <form className="composer" onChange={() => setMessage('')} onSubmit={event => {
      event.preventDefault()
      if (!goal.goal.trim()) return setMessage('Enter a topic or skill.')
      if (!writeGoal(goal)) return setMessage('Unable to save on this device. Your draft is still here.')
      submitted = true
      router.push(PLANNER_ROUTE)
    }}>
      <div className="composer-field">
        <textarea ref={box} aria-label="Learning goal" autoComplete="off" required
          className={animatePlaceholder ? 'has-animated-placeholder' : undefined}
          placeholder={staticExample ? `Describe a skill or topic, like ${staticExample}…` : 'Describe a skill or topic…'} maxLength={MAX_GOAL}
          value={goal.goal}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onChange={e => setGoal({ ...goal, goal: e.target.value, experience: '' })} />
        {animatePlaceholder && (
          <div className="composer-ghost" aria-hidden="true">
            <span>Describe a skill or topic, like </span>
            <span className="composer-ghost-topic">{typedTopic}</span>
            <span className="composer-caret" />
            <span>…</span>
          </div>
        )}
      </div>
      <div className="options">
        <label><Globe aria-hidden="true" /><select aria-label="Preferred language"
          value={goal.courseLanguage ?? goal.locale}
          onChange={e => {
            const v = e.target.value
            const nextLang = isContentLanguage(v) ? v : 'en'
            setGoal({ ...goal, locale: toUiLocale(nextLang), courseLanguage: nextLang })
          }}>
          <option value="en">English</option>
          <option value="hi">Hindi</option>
          <option value="hinglish">Hinglish</option>
          {CONTENT_LANGUAGES.filter(l => !['en', 'hi', 'hinglish'].includes(l.code)).map(lang => (
            <option key={lang.code} value={lang.code} lang={lang.bcp47}>
              {lang.nativeLabel} ({lang.englishLabel})
            </option>
          ))}
        </select><ChevronDown aria-hidden="true" /></label>
        <label><Clock3 aria-hidden="true" /><select aria-label="Study time" value={goal.minutes}
          onChange={e => setGoal({ ...goal, minutes: Number(e.target.value) })}>
          {STUDY_TIMES.map(time => <option key={time} value={time}>{time} min</option>)}
        </select><ChevronDown aria-hidden="true" /></label>
        <button disabled={!ready}>Create learning plan <ArrowRight aria-hidden="true" /></button>
      </div>
      <div role="status" className="text-sm text-ink-muted empty:hidden mt-3">{message}</div>
    </form>
  </section>
}

const subjects = ['Physics', 'Maths', 'Computing'] as const

export function Lab() {
  const [subject, choose] = useState<typeof subjects[number]>('Physics')
  const [speed, setSpeed] = useState(5)
  const [running, setRunning] = useState(false)
  const [parts, setParts] = useState(4)
  return <section aria-label="Visual Lab" id="lab">
    <div className="lab-head"><h2>Visual Lab</h2>
    <div className="subjects">{subjects.map(name =>
      <button key={name} aria-pressed={subject === name} onClick={() => { setRunning(false); choose(name) }}>{name}</button>
    )}</div></div>
    <div className={cn('experiment', subject === 'Maths' && 'maths')}>
      {subject === 'Physics' && <>
        <div>
          <h3>How far will the car go in 3 seconds?</h3>
          <label>Speed <strong>{speed} m/s</strong>
            <input type="range" min="0" max="10" value={speed} onChange={e => { setRunning(false); setSpeed(+e.target.value) }} />
          </label>
          <button className="run" disabled={!speed} onClick={() => setRunning(!running)}>
            {running ? <RotateCcw size={16} aria-hidden="true" /> : <Play size={16} aria-hidden="true" />}
            {running ? 'Reset' : 'Run experiment'}
          </button>
          <Link href={APP_ROUTES.lesson('motion-speed')} className="run mt-1 inline-flex min-h-11 items-center">
            Open full Motion lesson <ArrowRight size={16} aria-hidden="true" />
          </Link>
        </div>
        <div className={cn('track', running && 'running')}>
          <div className="road" aria-hidden="true">
            {[0, 1, 2].map(second => <i key={second} className="trail"
              style={{ left: (second * speed / 30) * 100 + '%' }} />)}
            <div className="vehicle" onAnimationEnd={() => setRunning(false)} style={{ left: speed * 10 + '%' }}>
              <i /><i />
            </div>
            {[0, 10, 20, 30].map(m => <span key={m}>{m} m</span>)}
          </div>
          <output>{speed} m/s × 3 s = <b>{speed * 3} m</b></output>
        </div>
      </>}
      {subject === 'Maths' && <>
        <div><h3>How many pieces make half?</h3>
          <label>Equal pieces <strong>{parts}</strong>
            <input type="range" min="2" max="12" step="2" value={parts} onChange={e => setParts(+e.target.value)} />
          </label>
          <Link href={APP_ROUTES.lesson('fractions-visual')} className="run mt-1 inline-flex min-h-11 items-center">
            Open full Fractions lesson <ArrowRight size={16} aria-hidden="true" />
          </Link>
        </div>
        <div><div className="strip">{Array.from({ length: parts }, (_, i) =>
          <span key={i} className={i < parts / 2 ? 'bg-accent' : 'bg-white'} />)}</div>
          <output>1/2 = {parts / 2}/{parts}</output></div>
      </>}
      {subject === 'Computing' && <>
        <div>
          <h3>What if a server fails?</h3>
          <p className="text-on-canvas-muted">Send requests and predict where traffic goes after a health check.</p>
          <Link href={APP_ROUTES.lesson('lb-health')} className="run mt-3 inline-flex min-h-11 items-center">
            Open interactive simulator <ArrowRight size={16} aria-hidden="true" />
          </Link>
        </div>
        <Network size={86} className="mx-auto text-signal" aria-hidden="true" />
      </>}
    </div>
    <div className="mt-3 flex justify-end">
      <Link
        href={APP_ROUTES.lab}
        className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-ink hover:underline"
      >
        Explore all 9 visual labs &amp; Open Sandbox <ArrowRight size={16} aria-hidden="true" />
      </Link>
    </div>
  </section>
}
