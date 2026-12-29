import Link from 'next/link'
import { ArrowRight, Bot, CheckCircle2, Lightbulb, RotateCcw, Square, Volume2 } from 'lucide-react'
import { APP_ROUTES } from '../../learning/contracts/registry'
import { GUIDED_SKILL_LESSONS } from '../../learning/guided-skills'
import { stage, type Journey, type Action } from './journey'

type Props = {
  journey: Journey
  act: (action: Action) => void
  onOpenMentor?: () => void
  speakingTask?: boolean
  onToggleSpeakTask?: (spokenText: string) => void
}

export function TaskPanel({ journey, act, onOpenMentor, speakingTask = false, onToggleSpeakTask }: Props) {
  const { state: s, views } = journey
  const { scene, locale, lesson, activeStepId } = s
  const text = (en: string, hi: string) => (locale === 'hi' ? hi : en)
  const index = lesson.steps.findIndex((step) => step.id === activeStepId)
  const step = lesson.steps[index]
  const next = lesson.steps[index + 1]
  const phase = stage(s)
  const attempts = s.attempts.filter((a) => a.stepId === step.id)
  const correct = attempts.at(-1)?.correct
  const misses = attempts.filter((a) => !a.correct).length
  const prediction = step.prediction
  const view = views[activeStepId]
  const ready = phase === 'verify' || (s.submitted && correct)
  const advance = (
    <button
      className="lp-primary"
      onClick={() => act(next ? { type: 'goToStep', stepId: next.id } : { type: 'summary' })}
    >
      {next
        ? text(
            'Continue to ' + (next.mode === 'draw' ? 'Draw' : 'Test'),
            next.mode === 'draw' ? 'Draw पर जाएँ' : 'Test पर जाएँ',
          )
        : text('See results', 'नतीजे देखें')}{' '}
      <ArrowRight size={18} />
    </button>
  )
  const title =
    phase === 'predict'
      ? prediction!.question[locale]
      : phase === 'feedback'
        ? correct
          ? text('You got it.', 'बिल्कुल सही।')
          : view?.replay
            ? text('Follow the route', 'रास्ता देखें')
            : text('Let’s trace that.', 'फिर से सोचें।')
        : phase === 'second'
          ? text('Look for a pattern', 'क्या हर बार सर्वर बदलता है?')
          : phase === 'offline'
            ? text('What if A fails?', 'अगर Server A बंद हो जाए?')
            : phase === 'verify'
              ? text('Both routes work', 'दोनों रास्ते सही हैं')
              : phase === 'check'
                ? text('Check the servers', 'सर्वर जाँचें')
                : phase === 'connect'
                  ? text('Connect the servers', 'सर्वर जोड़ें')
                  : step.title[locale]

  const bodyText =
    phase === 'feedback' && prediction
      ? correct || view?.replay
        ? prediction.explanation[locale]
        : step.hints[0].text[locale]
      : ['first', 'add', 'repair'].includes(phase)
        ? step.instruction[locale]
        : phase === 'second'
          ? (step.guidedPrompt?.[locale] ?? step.instruction[locale])
          : phase === 'offline'
            ? text(
                'Each server handled one request. Take Server A offline and pause before the next health check.',
                'दोनों सर्वरों को एक-एक रिक्वेस्ट मिली। Server A को ऑफ़लाइन करें और अगले health check से पहले रुकें।',
              )
            : phase === 'connect'
              ? (step.hints.find((h) => h.level === 'draw_direction')?.text[locale] ?? step.instruction[locale])
              : phase === 'check'
                ? text(
                    'The link is back. Check which servers can receive traffic.',
                    'कनेक्शन ठीक हो गया है। अब health check चलाएँ। कौन सा सर्वर रिक्वेस्ट ले सकता है?',
                  )
                : phase === 'verify'
                  ? text(
                      'All three checks passed. Try each failure to see how the other server takes over.',
                      'तीनों चेक पास हो गए। अब एक-एक करके दोनों रीप्ले देखें। एक सर्वर बंद हो तो रिक्वेस्ट कहाँ जाती है?',
                    )
                  : ''
  const readAloudText = [title, bodyText].filter(Boolean).join('. ').slice(0, 290)

  return (
    <article className="lp-task" lang={locale}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="lp-kicker" lang="en">
          {step.mode} · {index + 1} / {lesson.steps.length}
        </div>
        {onToggleSpeakTask && readAloudText && (
          <button
            type="button"
            className="lp-listen inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border border-border bg-page px-3 py-1.5 text-xs font-semibold text-ink transition-colors hover:bg-surface-muted"
            aria-label={
              speakingTask
                ? text('Stop reading lesson step', 'लेसन सुनना रोकें')
                : text('Listen to this lesson step', 'यह चरण सुनें')
            }
            onClick={() => onToggleSpeakTask(readAloudText)}
          >
            {speakingTask ? (
              <Square className="h-3 w-3 fill-current text-mentor" aria-hidden="true" />
            ) : (
              <Volume2 className="h-3.5 w-3.5 text-mentor" aria-hidden="true" />
            )}
            {speakingTask ? text('Stop', 'रोकें') : text('Listen', 'सुनें')}
          </button>
        )}
      </div>
      <h2 tabIndex={-1} id="task-title">
        {title}
      </h2>
      {phase === 'predict' && prediction && (
        <form
          onSubmit={(event) => {
            event.preventDefault()
            act({
              type: 'submitPrediction',
              attemptId: crypto.randomUUID(),
              submittedAt: new Date().toISOString(),
            })
          }}
        >
          <fieldset aria-labelledby="task-title">
            {prediction.options.map((opt) => (
              <label key={opt.id}>
                <input
                  type="radio"
                  name="choice"
                  checked={s.draftChoice === opt.id}
                  onChange={() => act({ type: 'selectChoice', choice: opt.id })}
                />
                {opt.label[locale]}
              </label>
            ))}
          </fieldset>
          <button className="lp-primary" disabled={!s.draftChoice}>
            {text('Check prediction', 'जवाब चेक करें')}
          </button>
        </form>
      )}
      {phase === 'feedback' && prediction && (
        <>
          {view?.replay && (
            <ol className="lp-guidance">
              <li>
                {text('Health check', 'health check')} · {scene.online.A ? 'Server B' : 'Server A'}{' '}
                {text('removed from rotation', 'को अब रिक्वेस्ट नहीं मिलेगी।')}
              </li>
              <li>
                {text(
                  `Request routed to Server ${scene.lastRoutedTo}`,
                  `रिक्वेस्ट Server ${scene.lastRoutedTo} को मिली।`,
                )}
              </li>
            </ol>
          )}
          <p className="lp-result">
            {text('Your choice', 'आपका जवाब')} ·{' '}
            {prediction.options.find((o) => o.id === s.draftChoice)?.label[locale]}
          </p>
          {correct || view?.replay ? (
            <p>{prediction.explanation[locale]}</p>
          ) : (
            <>
              <p>
                {s.draftChoice === 'none'
                  ? text(
                      'One failure doesn’t necessarily stop all traffic. Look for a second path.',
                      'एक सर्वर बंद हो तो भी दूसरा रिक्वेस्ट ले सकता है। दूसरा रास्ता देखें।',
                    )
                  : step.hints[0].text[locale]}
              </p>
              {misses >= 2 && (
                <>
                  <p>{step.hints[1]?.text[locale]}</p>
                  <button className="lp-primary" onClick={() => act({ type: 'replay' })}>
                    {text('Replay with guidance', 'रीप्ले देखें')}
                  </button>
                </>
              )}
            </>
          )}
          {!correct && (
            <button
              className={misses < 2 || view?.replay ? 'lp-primary' : 'lp-link'}
              onClick={() => act({ type: 'retryStep' })}
            >
              <RotateCcw size={16} />
              {text('Try again', 'फिर कोशिश करें')}
            </button>
          )}
        </>
      )}
      {['first', 'add', 'repair'].includes(phase) && <p>{step.instruction[locale]}</p>}
      {phase === 'second' && <p>{step.guidedPrompt?.[locale]}</p>}
      {phase === 'offline' && (
        <p>
          {text(
            'Each server handled one request. Take Server A offline and pause before the next health check.',
            'दोनों सर्वरों को एक-एक रिक्वेस्ट मिली। Server A को ऑफ़लाइन करें और अगले health check से पहले रुकें।',
          )}
        </p>
      )}
      {phase === 'connect' && <p>{step.hints.find((h) => h.level === 'draw_direction')?.text[locale]}</p>}
      {phase === 'check' && (
        <p>
          {text(
            'The link is back. Check which servers can receive traffic.',
            'कनेक्शन ठीक हो गया है। अब health check चलाएँ। कौन सा सर्वर रिक्वेस्ट ले सकता है?',
          )}
        </p>
      )}
      {phase === 'verify' && (
        <>
          <p>
            {text(
              'All three checks passed. Try each failure to see how the other server takes over.',
              'तीनों चेक पास हो गए। अब एक-एक करके दोनों रीप्ले देखें। एक सर्वर बंद हो तो रिक्वेस्ट कहाँ जाती है?',
            )}
          </p>
          <div className="lp-replays">
            {(['A', 'B'] as const).map((server) => (
              <button
                key={server}
                aria-pressed={!scene.online[server]}
                onClick={() => act({ type: 'failure', server })}
              >
                {text('Replay', 'रीप्ले')} · {server} {text('offline', 'बंद')}
              </button>
            ))}
          </div>
        </>
      )}
      {ready && advance}
      {phase === 'predict' &&
        (view?.hint ? (
          <p className="lp-note" tabIndex={-1} role="status">
            {step.hints[0].text[locale]}
          </p>
        ) : (
          <button className="lp-link" onClick={() => act({ type: 'requestHint' })}>
            <Lightbulb size={16} />
            {text('Show hint', 'हिंट देखें')}
          </button>
        ))}
      {onOpenMentor && (
        <button type="button" className="lp-link" data-testid="lesson-open-mentor-btn" onClick={onOpenMentor}>
          <Bot size={16} />
          {text('Ask AI Mentor about this diagram', 'इस डायग्राम के बारे में AI मेंटर से पूछें')}
        </button>
      )}
      <details>
        <summary>{text('How routing works', 'रिक्वेस्ट का रास्ता कैसे तय होता है?')}</summary>
        <p>{lesson.assumptions[locale]}</p>
      </details>
    </article>
  )
}

export function Results({ journey: { state: s }, act }: Props) {
  const steps = s.lesson.steps
  const first = steps
    .filter((step) => step.prediction)
    .map((step) => s.attempts.find((a) => a.stepId === step.id))
  const text = (en: string, hi: string) => (s.locale === 'hi' ? hi : en)
  return (
    <article className="lp-task lp-results" lang={s.locale}>
      <CheckCircle2 size={34} className="text-healthy" />
      <h2 tabIndex={-1} id="task-title">
        {text('Lesson complete', 'लेसन पूरा हुआ')}
      </h2>
      <p>
        {text(
          'You traced requests, built a backup route and restored service.',
          'आपने देखा कि रिक्वेस्ट कहाँ जाती है, बैकअप सर्वर जोड़ा और सर्विस फिर से चालू की।',
        )}
      </p>
      <p>
        {text('Correct on first try', 'पहली कोशिश में सही जवाब')}{' '}
        <b>
          {first.filter((a) => a?.correct).length}/{first.length}
        </b>
        {' · '}
        {text('Hints used', 'आपने कितने हिंट लिए')} <b>{s.hintsUsed}</b>
      </p>
      {steps.map((step) => (
        <button
          className="lp-review"
          key={step.id}
          onClick={() => act({ type: 'goToStep', stepId: step.id })}
        >
          <span>
            {step.title[s.locale]}
            <small>
              {first.some((a) => a?.stepId === step.id && !a.correct)
                ? text('Worth revisiting', 'फिर से देखें')
                : text('Completed', 'पूरा हुआ')}
            </small>
          </span>
          <ArrowRight size={17} />
        </button>
      ))}
      <div className="mt-4 border-t border-border pt-4">
        <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
          {text('Try another guided simulator', 'एक और इंटरैक्टिव लेसन आज़माएँ')}
        </p>
        {GUIDED_SKILL_LESSONS.map((other) => (
          <Link
            key={other.id}
            href={APP_ROUTES.lesson(other.id)}
            className="lp-review"
          >
            <span>
              {other.title[s.locale]}
              <small>{other.estimatedMinutes} min · {text('Interactive guided lesson', 'इंटरैक्टिव गाइडेड लेसन')}</small>
            </span>
            <ArrowRight size={17} />
          </Link>
        ))}
      </div>
      <Link
        href={APP_ROUTES.lab}
        data-testid="lesson-results-lab-link"
        className="lp-review mt-2"
      >
        <span>
          {text('Explore 9 Visual Labs & Open Sandbox', '9 विज़ुअल लैब और ओपन सैंडबॉक्स आज़माएँ')}
          <small>
            {text(
              'Add Server C, build your own flows, or try science & finance labs',
              'Server C जोड़ें, अपना फ़्लो बनाएँ, या गणित और विज्ञान की लैब देखें',
            )}
          </small>
        </span>
        <ArrowRight size={17} />
      </Link>
    </article>
  )
}
